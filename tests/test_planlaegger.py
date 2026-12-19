"""Planlæggeren (0.68.0): plans of days and blocks, ticking items, and charging stops on a drive."""

from __future__ import annotations

from typing import Any
from unittest.mock import patch

from homeassistant.core import HomeAssistant
import pytest
from pytest_homeassistant_custom_component.common import MockConfigEntry
from pytest_homeassistant_custom_component.typing import WebSocketGenerator
import voluptuous as vol

from custom_components.hverdagsro import trips
from custom_components.hverdagsro.validation import validate_section

PLAN: dict[str, Any] = {
    "id": "fest",
    "title": "Sommerfest",
    "days": [{"id": "lor", "name": "Lørdag", "date": "2027-06-12", "from": "14.00"}],
    "blocks": [
        {
            "id": "b1",
            "type": "todo",
            "items": [{"id": "i1", "text": "Låne borde", "who": ["mor"], "due": "2027-06-10"}],
        },
        {
            "id": "b2",
            "type": "shop",
            "day": "lor",
            "items": [
                {
                    "id": "i2",
                    "text": "Pølser",
                    "qty": 2,
                    "product": {"id": 42, "name": "Pølser 1 kg", "price": "39,95"},
                },
                {"id": "i3", "text": "Is", "price": 20},
            ],
        },
        {"id": "b3", "type": "bring", "day": "lor", "items": [{"id": "i4", "text": "Salat", "who": ["Naboen"]}]},
        {"id": "b4", "type": "time", "day": "lor", "items": [{"id": "i5", "text": "Grillen tændes", "time": "16:00"}]},
        {
            "id": "b5",
            "type": "pack",
            "lists": [{"id": "l1", "name": "Ida", "member": "ida"}],
            "items": [{"id": "i6", "text": "Badetøj", "list": "l1"}],
        },
        {"id": "b6", "type": "drive", "drive": {"to": "Stranden", "date": "2027-06-12", "arrive": "13:00"}},
    ],
}


def test_validation() -> None:
    out = validate_section("planner", {"plans": [PLAN], "products": {"Pølser": {"id": 42, "name": "Pølser 1 kg"}}})
    plan = out["plans"][0]
    assert plan["kind"] == "plan" and not plan["archived"]
    assert plan["days"][0]["from"] == "14:00" and plan["days"][0]["cal"] is None
    shop = plan["blocks"][1]["items"]
    assert shop[0]["product"] == {"id": "42", "name": "Pølser 1 kg", "price": 39.95, "image": None}
    assert shop[1]["price"] == 20 and shop[1]["qty"] == 1
    assert plan["blocks"][5]["drive"]["to"] == "Stranden" and plan["blocks"][5]["drive"]["route"] is None
    drive = validate_section(
        "planner",
        {
            "plans": [
                {
                    "id": "p2",
                    "blocks": [
                        {
                            "id": "d",
                            "type": "drive",
                            "drive": {
                                "to": "Målet",
                                "from": {"name": "Sommerhuset", "lat": 56.0, "lon": 9.0},
                                "via": [{"name": "Mormor", "lat": 56.2, "lon": 9.4}, {"name": "Uden punkt"}],
                                "dest": {"name": "Målet", "lat": 56.4, "lon": 9.8},
                                "round": False,
                                "soc": "64",
                                "route": {
                                    "to": "Målet",
                                    "km": 90,
                                    "minutes": 80,
                                    "line": [],
                                    "chargers": [],
                                    "nochg": True,
                                    "legs": [{"name": "Mormor", "km": 40, "minutes": 33}],
                                    "back": {
                                        "km": 85,
                                        "minutes": 75,
                                        "chargers": [{"name": "L", "km": 20, "kw": 150, "lat": 56.1, "lon": 9.2}],
                                    },
                                },
                            },
                        }
                    ],
                }
            ]
        },
    )["plans"][0]["blocks"][0]["drive"]
    assert drive["from"]["name"] == "Sommerhuset" and [v["name"] for v in drive["via"]] == ["Mormor"]
    assert drive["round"] is False and drive["soc"] == 64 and drive["dest"]["lat"] == 56.4
    assert drive["route"]["nochg"] and drive["route"]["legs"][0]["km"] == 40 and drive["route"]["back"]["km"] == 85
    assert out["products"] == {"pølser": {"id": "42", "name": "Pølser 1 kg", "price": None, "image": None}}
    # an unknown block, a picture that is not a web address, a duplicate id
    with pytest.raises(vol.Invalid):
        validate_section("planner", {"plans": [{"id": "x", "blocks": [{"id": "b", "type": "script"}]}]})
    bad = validate_section(
        "planner",
        {"plans": [], "products": {"is": {"id": 1, "name": "Is", "image": "javascript:alert(1)"}}},
    )
    assert bad["products"]["is"]["image"] is None
    with pytest.raises(vol.Invalid):
        validate_section("planner", {"plans": [PLAN, PLAN]})


def test_plan_stops() -> None:
    found = [
        {"name": "A", "operator": "X", "km": 90, "kw": 150},
        {"name": "B", "operator": "Y", "km": 150, "kw": 50},
        {"name": "C", "operator": "Z", "km": 160, "kw": 300},
        {"name": "D", "operator": "Z", "km": 330, "kw": 150},
    ]
    # 200 km in a 60 kWh car using 18 kWh/100 km from 90 %: 60 % used, no stop
    easy = trips.plan_stops(200, found, 60, 90, 18)
    assert easy["stops"] == [] and easy["arrive"] == 30 and easy["ok"]
    # 400 km from 80 %: the fastest in reach (C at 160 km rather than A) to 80 %, then a short top-up at D
    two = trips.plan_stops(400, found, 60, 80, 18)
    assert [s["name"] for s in two["stops"]] == ["C", "D"] and two["ok"]
    first, second = two["stops"]
    assert first["arrive"] == 32 and first["to"] == 80 and first["minutes"] >= 10
    assert second["arrive"] == 29 and second["to"] == 39
    assert two["arrive"] >= 12
    # no charger in reach: not ok
    none = trips.plan_stops(500, [{"name": "far", "km": 450, "kw": 150}], 60, 50, 20)
    assert not none["ok"]


def test_kw_and_fast() -> None:
    assert trips._kw({"socket:type2_combo:output": "150 kW"}) == 150
    assert trips._kw({"charging_station:output": "22000 W"}) == 22
    assert trips._fast({"socket:type2_combo": "2"}, 0)
    assert not trips._fast({"socket:type2": "2"}, 22)
    line = [(55.0, 9.0), (55.1, 9.0), (55.2, 9.0)]
    kms = trips.along(line)
    assert round(kms[-1]) == 22
    assert trips.thin(line, 2) == [[9.0, 55.0], [9.0, 55.2]]


async def test_check(
    hass: HomeAssistant,
    init_integration: MockConfigEntry,
    hass_ws_client: WebSocketGenerator,
    hass_read_only_access_token: str,
) -> None:
    family = init_integration.runtime_data
    parent = await hass_ws_client(hass)
    await parent.send_json({"id": 1, "type": "hverdagsro/save", "section": "planner", "value": {"plans": [PLAN]}})
    msg = await parent.receive_json()
    assert msg["success"]
    child = await hass_ws_client(hass, hass_read_only_access_token)
    await child.send_json({"id": 2, "type": "hverdagsro/planner/check", "plan": "fest", "item": "i6", "done": True})
    msg = await child.receive_json()
    assert msg["success"]
    assert family.data["planner"]["plans"][0]["blocks"][4]["items"][0]["done"] is True
    await child.send_json({"id": 3, "type": "hverdagsro/planner/check", "plan": "fest", "item": "nope", "done": True})
    msg = await child.receive_json()
    assert not msg["success"]
    # a child can't save plans
    await child.send_json({"id": 4, "type": "hverdagsro/save", "section": "planner", "value": {"plans": []}})
    msg = await child.receive_json()
    assert msg["error"]["code"] == "not_allowed"


async def test_route(
    hass: HomeAssistant, init_integration: MockConfigEntry, hass_ws_client: WebSocketGenerator
) -> None:
    client = await hass_ws_client(hass)
    found = {"to": "Stranden", "km": 12.0, "minutes": 15, "line": [[9.0, 55.0]], "chargers": []}
    with patch.object(trips, "find_route", return_value=found):
        await client.send_json({"id": 1, "type": "hverdagsro/planner/route", "to": "Stranden"})
        msg = await client.receive_json()
    assert msg["success"] and msg["result"]["km"] == 12.0
    with patch.object(trips, "find_route", side_effect=trips.TripError("Stedet blev ikke fundet")):
        await client.send_json({"id": 2, "type": "hverdagsro/planner/route", "to": "Ingensteds"})
        msg = await client.receive_json()
    assert msg["error"]["code"] == "no_route"


async def test_add_plan_action(hass: HomeAssistant, init_integration: MockConfigEntry) -> None:
    family = init_integration.runtime_data
    await hass.services.async_call("hverdagsro", "add_plan", {"plan": PLAN}, blocking=True)
    await hass.services.async_call("hverdagsro", "add_plan", {"plan": PLAN}, blocking=True)
    plans = family.data["planner"]["plans"]
    assert len(plans) == 2 and plans[0]["id"] == "fest" and plans[1]["id"] != "fest"
    assert plans[1]["blocks"][1]["items"][0]["product"]["price"] == 39.95
