"""Roomba to single rooms (0.64.0, 0.64.1): the robot's room numbers, the start command and the stored links."""

from __future__ import annotations

from types import SimpleNamespace
from typing import Any

from homeassistant.core import HomeAssistant, ServiceCall
from homeassistant.helpers import entity_registry as er
import pytest
from pytest_homeassistant_custom_component.common import MockConfigEntry
from pytest_homeassistant_custom_component.typing import WebSocketGenerator
import voluptuous as vol

from custom_components.hverdagsro.roomba import _regions_in
from custom_components.hverdagsro.validation import validate_section

SCHEDULE = (
    "{'command': 'start', 'ordered': 1, 'pmap_id': 'MAP1', 'regions': [{'region_id': '2', 'type': 'rid'}, "
    "{'region_id': '26', 'type': 'rid'}], 'user_pmapv_id': 'OLD'}"
)


def test_regions_in() -> None:
    assert _regions_in(SCHEDULE) == ["2", "26"]
    assert _regions_in({"command": "start", "regions": [{"region_id": "4", "type": "rid"}]}) == ["4"]
    assert _regions_in({"command": "dock", "params": None}) == []
    assert _regions_in(None) == []
    assert _regions_in({"regions": [{"region_id": "3", "type": "zid"}, {"region_id": "9", "type": "rid"}]}) == [
        "z3",
        "9",
    ]
    assert _regions_in("{'regions': [__import__('os')]}") == []


def test_settings_links() -> None:
    out = validate_section("settings", {"roomba": {"vacuum.robot": {"kokken": ["4"], "area:stue": ["2", "26"]}}})
    assert out["roomba"] == {"vacuum.robot": {"kokken": ["4"], "area:stue": ["2", "26"]}}
    with pytest.raises(vol.Invalid):
        validate_section("settings", {"roomba": {"vacuum.robot": {"kokken": ["4; rm"]}}})


async def _robot(hass: HomeAssistant, reported: dict[str, Any]) -> str:
    """A config entry of the roomba integration whose runtime data holds a robot with this state."""
    entry = MockConfigEntry(domain="roomba", entry_id="robot_entry")
    entry.add_to_hass(hass)
    entry.runtime_data = SimpleNamespace(roomba=SimpleNamespace(master_state={"state": {"reported": reported}}))
    ent = er.async_get(hass).async_get_or_create(
        "vacuum", "roomba", "blid1", config_entry=entry, suggested_object_id="robot"
    )
    hass.states.async_set(ent.entity_id, "docked")
    return ent.entity_id


async def test_info_and_clean(
    hass: HomeAssistant, init_integration: MockConfigEntry, hass_ws_client: WebSocketGenerator
) -> None:
    entity_id = await _robot(
        hass,
        {
            "pmaps": [{"MAP1": "NEW"}],
            "cleanSchedule2": [{"cmdStr": SCHEDULE}],
            "lastCommand": {"command": "start", "regions": [{"region_id": "4", "type": "rid"}], "pmap_id": "MAP1"},
        },
    )
    sent: list[ServiceCall] = []

    async def send(call: ServiceCall) -> None:
        sent.append(call)

    hass.services.async_register("vacuum", "send_command", send)
    client = await hass_ws_client(hass)
    await client.send_json({"id": 1, "type": "hverdagsro/roomba/info"})
    msg = await client.receive_json()
    assert msg["success"]
    robot = next(r for r in msg["result"]["robots"] if r["entity_id"] == entity_id)
    assert robot["rooms"] is True
    # the version the app's schedule names, not the robot's newer one (a start with that is refused)
    assert robot["pmaps"] == [{"id": "MAP1", "v": "OLD"}]
    assert sorted(r["id"] for r in robot["regions"]) == ["2", "26", "4"]

    await client.send_json({"id": 2, "type": "hverdagsro/roomba/clean", "entity_id": entity_id, "regions": ["4", "2"]})
    msg = await client.receive_json()
    assert msg["success"]
    assert len(sent) == 1
    data = sent[0].data
    assert data["command"] == "start"
    assert data["params"]["pmap_id"] == "MAP1"
    assert data["params"]["user_pmapv_id"] == "OLD"
    assert [r["region_id"] for r in data["params"]["regions"]] == ["4", "2"]


async def test_learns_the_app(
    hass: HomeAssistant, init_integration: MockConfigEntry, hass_ws_client: WebSocketGenerator
) -> None:
    """A room started in the app: its number, its passes, its zone and the app's map version are kept."""
    entity_id = await _robot(
        hass,
        {
            "pmaps": [{"MAP1": "ROBOT"}],
            "noAutoPasses": True,
            "twoPass": False,
            "lastCommand": {
                "command": "start",
                "initiator": "rmtApp",
                "pmap_id": "MAP1",
                "user_pmapv_id": "APP",
                "regions": [
                    {"region_id": "29", "type": "rid", "params": {"noAutoPasses": True, "twoPass": True}},
                    {"region_id": "3", "type": "zid"},
                ],
            },
        },
    )
    family = init_integration.runtime_data
    family.roomba._listen()
    sent: list[ServiceCall] = []

    async def send(call: ServiceCall) -> None:
        sent.append(call)

    hass.services.async_register("vacuum", "send_command", send)
    client = await hass_ws_client(hass)
    await client.send_json({"id": 1, "type": "hverdagsro/roomba/info"})
    msg = await client.receive_json()
    robot = next(r for r in msg["result"]["robots"] if r["entity_id"] == entity_id)
    assert robot["pmaps"] == [{"id": "MAP1", "v": "APP"}]
    ids = {r["id"]: r for r in robot["regions"]}
    assert ids["z3"]["zone"] is True and ids["29"]["zone"] is False

    await client.send_json(
        {"id": 2, "type": "hverdagsro/roomba/clean", "entity_id": entity_id, "regions": ["29", "z3", "7"]}
    )
    msg = await client.receive_json()
    assert msg["success"]
    regions = sent[0].data["params"]["regions"]
    assert regions[0] == {"region_id": "29", "type": "rid", "params": {"noAutoPasses": True, "twoPass": True}}
    assert regions[1]["region_id"] == "3" and regions[1]["type"] == "zid"
    assert regions[2]["params"] == {"noAutoPasses": True, "twoPass": False}
    assert sent[0].data["params"]["user_pmapv_id"] == "APP"


async def test_clean_needs_a_grown_up(
    hass: HomeAssistant,
    init_integration: MockConfigEntry,
    hass_ws_client: WebSocketGenerator,
    hass_read_only_access_token: str,
) -> None:
    entity_id = await _robot(hass, {"pmaps": [{"MAP1": "NEW"}]})
    client = await hass_ws_client(hass, hass_read_only_access_token)
    await client.send_json({"id": 1, "type": "hverdagsro/roomba/clean", "entity_id": entity_id, "regions": ["4"]})
    msg = await client.receive_json()
    assert not msg["success"]


async def test_wish_list_guess(hass: HomeAssistant, init_integration: MockConfigEntry) -> None:
    """A list not yet chosen in settings belongs to the member whose name is in its title."""
    family = init_integration.runtime_data
    family.osky.lists = {"L1": {"id": "L1", "title": "Idas ønsker", "owner": "Anna", "via": ["anna"]}}
    members = family.data["family"]
    assert family.osky.target("L1", {}, members) == "ida"
    assert family.osky.target("L1", {"osky_to": {"L1": "skjul"}}, members) == "skjul"
    family.osky.lists["L2"] = {"id": "L2", "title": "Jul", "owner": "Anna", "via": ["anna"]}
    assert family.osky.target("L2", {}, members) == "anna"


async def test_queue(
    hass: HomeAssistant, init_integration: MockConfigEntry, hass_ws_client: WebSocketGenerator
) -> None:
    """Rooms for after the trip (0.67.0): started with roomba_plus.clean_room when the robot is home again."""
    calls: list[ServiceCall] = []

    async def clean(call: ServiceCall) -> None:
        calls.append(call)

    hass.services.async_register("roomba_plus", "clean_room", clean)
    hass.states.async_set("vacuum.plus", "cleaning")
    client = await hass_ws_client(hass)
    await client.send_json(
        {"id": 1, "type": "hverdagsro/roomba/queue", "entity_id": "vacuum.plus", "rooms": ["Køkken", "Stue"]}
    )
    msg = await client.receive_json()
    assert msg["success"] and msg["result"]["queue"] == {"vacuum.plus": ["Køkken", "Stue"]}
    await hass.async_block_till_done()
    assert not calls
    hass.states.async_set("vacuum.plus", "returning")
    hass.states.async_set("vacuum.plus", "docked")
    await hass.async_block_till_done()
    assert len(calls) == 1 and calls[0].data["room_name"] == ["Køkken", "Stue"]
    await client.send_json({"id": 2, "type": "hverdagsro/roomba/queue"})
    msg = await client.receive_json()
    assert msg["result"]["queue"] == {}
