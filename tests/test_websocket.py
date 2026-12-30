"""Tests for the panel's websocket commands."""

from __future__ import annotations

import logging
from typing import Any

from homeassistant.core import HomeAssistant
from homeassistant.setup import async_setup_component
from pytest_homeassistant_custom_component.common import MockConfigEntry, MockUser
from pytest_homeassistant_custom_component.typing import WebSocketGenerator

from custom_components.hverdagsro.const import DOMAIN

from .conftest import CHILD, PARENT, TODAY

CLIENT_ID = "https://example.com/app"


async def _ws(client: Any, msg_id: int, **msg: Any) -> dict[str, Any]:
    await client.send_json({"id": msg_id, **msg})
    while True:
        result: dict[str, Any] = await client.receive_json()
        if result.get("id") == msg_id and result.get("type") == "result":
            return result


async def _tablet_token(hass: HomeAssistant) -> str:
    """A user that isn't a family member and isn't an administrator: the kitchen tablet."""
    user = MockUser(name="Tablet").add_to_hass(hass)
    refresh = await hass.auth.async_create_refresh_token(user, CLIENT_ID)
    return hass.auth.async_create_access_token(refresh)


async def test_state_for_a_parent(
    hass: HomeAssistant, init_integration: MockConfigEntry, hass_ws_client: WebSocketGenerator
) -> None:
    client = await hass_ws_client(hass)
    msg = await _ws(client, 1, type="hverdagsro/state")
    assert msg["success"]
    state = msg["result"]
    assert state["me"] == "anna"
    assert state["can_manage"] is True
    assert state["is_admin"] is True
    assert state["today"] == TODAY
    assert [member["id"] for member in state["family"]] == ["anna", "ida", "oskar"]
    assert state["points"] == {"ida": 100, "oskar": 20}
    assert state["done_today"] == {}


async def test_state_for_a_child(
    hass: HomeAssistant,
    init_integration: MockConfigEntry,
    hass_ws_client: WebSocketGenerator,
    hass_read_only_access_token: str,
) -> None:
    client = await hass_ws_client(hass, hass_read_only_access_token)
    state = (await _ws(client, 1, type="hverdagsro/state"))["result"]
    assert state["me"] == "ida"
    assert state["can_manage"] is False
    assert state["is_admin"] is False


async def test_subscribe(
    hass: HomeAssistant, init_integration: MockConfigEntry, hass_ws_client: WebSocketGenerator
) -> None:
    client = await hass_ws_client(hass)
    await client.send_json({"id": 1, "type": "hverdagsro/subscribe"})
    assert (await client.receive_json())["success"]
    first = await client.receive_json()
    assert first["event"]["points"]["ida"] == 100

    await client.send_json({"id": 2, "type": "hverdagsro/points", "member": "ida", "delta": 5, "reason": "Nice"})
    seen_event = seen_result = False
    for _ in range(6):
        msg = await client.receive_json()
        if msg.get("id") == 1 and msg.get("type") == "event":
            assert msg["event"]["points"]["ida"] == 105
            seen_event = True
        if msg.get("id") == 2 and msg.get("type") == "result":
            assert msg["result"] == {"points": 105}
            seen_result = True
        if seen_event and seen_result:
            break
    assert seen_event and seen_result


async def test_save_sections(
    hass: HomeAssistant, init_integration: MockConfigEntry, hass_ws_client: WebSocketGenerator
) -> None:
    client = await hass_ws_client(hass)
    msg = await _ws(client, 1, type="hverdagsro/save", section="modules", value={"music": False})
    assert msg["success"]
    assert msg["result"]["value"]["music"] is False
    assert msg["result"]["value"]["missions"] is True

    msg = await _ws(
        client, 2, type="hverdagsro/save", section="settings", value={"weather": "weather.home", "language": "en"}
    )
    assert msg["result"]["value"]["weather"] == "weather.home"
    assert msg["result"]["value"]["calendars"] == []

    msg = await _ws(client, 3, type="hverdagsro/save", section="settings", value={"weather": "not an entity"})
    assert not msg["success"]
    assert msg["error"]["code"] == "invalid_format"

    msg = await _ws(client, 4, type="hverdagsro/save", section="nope", value={})
    assert not msg["success"]

    house = {"name": "Home", "rooms": [{"id": "r1", "name": "Stue", "pts": [[0, 0], [60, 0], [60, 60]]}]}
    msg = await _ws(client, 5, type="hverdagsro/save", section="house", value=house)
    assert msg["result"]["value"]["rooms"][0]["name"] == "Stue"
    assert msg["result"]["value"]["walls"] == []

    msg = await _ws(client, 6, type="hverdagsro/save", section="house", value={"rooms": "nope"})
    assert msg["error"]["code"] == "invalid_format"

    # 0.34.0: the picture of the house, saved like any section and in the panel's state
    pic = {"day": "/local/hus.webp", "size": [600, 400], "rooms": {"r1": {"poly": [[0, 0], [60, 0], [60, 60]]}}}
    msg = await _ws(client, 7, type="hverdagsro/save", section="husbillede", value=pic)
    assert msg["result"]["value"]["rooms"]["r1"]["poly"][1] == [60.0, 0.0]
    assert msg["result"]["value"]["lights"] == []
    msg = await _ws(client, 8, type="hverdagsro/state")
    assert msg["result"]["husbillede"]["day"] == "/local/hus.webp"
    msg = await _ws(client, 9, type="hverdagsro/save", section="husbillede", value={"day": "javascript:x"})
    assert msg["error"]["code"] == "invalid_format"

    # 0.35.0: the front of the house
    msg = await _ws(client, 10, type="hverdagsro/save", section="husfront", value={"night": "/local/front.webp"})
    assert msg["result"]["value"]["cars"] == []
    msg = await _ws(client, 11, type="hverdagsro/state")
    assert msg["result"]["husfront"]["night"] == "/local/front.webp"


async def test_saving_the_family_reloads(
    hass: HomeAssistant, init_integration: MockConfigEntry, hass_ws_client: WebSocketGenerator
) -> None:
    client = await hass_ws_client(hass)
    msg = await _ws(client, 1, type="hverdagsro/save", section="family", value=[PARENT, CHILD])
    assert msg["success"]
    await hass.async_block_till_done()
    family = init_integration.runtime_data
    assert [member["id"] for member in family.members] == ["anna", "ida"]
    assert family.data["points"] == {"ida": 100}
    assert hass.states.get("sensor.ida_points") is not None

    # Only a new colour: no restart.
    family = init_integration.runtime_data
    msg = await _ws(client, 3, type="hverdagsro/save", section="family", value=[PARENT, {**CHILD, "color": "#112233"}])
    await hass.async_block_till_done()
    assert init_integration.runtime_data is family

    duplicate = await _ws(client, 4, type="hverdagsro/save", section="family", value=[PARENT, PARENT])
    assert duplicate["error"]["code"] == "invalid_format"


async def test_a_child_cannot_change_settings(
    hass: HomeAssistant,
    init_integration: MockConfigEntry,
    hass_ws_client: WebSocketGenerator,
    hass_read_only_access_token: str,
) -> None:
    client = await hass_ws_client(hass, hass_read_only_access_token)
    msg = await _ws(client, 1, type="hverdagsro/save", section="modules", value={"music": False})
    assert msg["error"]["code"] == "not_allowed"
    msg = await _ws(client, 2, type="hverdagsro/setup_done")
    assert msg["error"]["code"] == "not_allowed"
    msg = await _ws(client, 3, type="hverdagsro/points", member="ida", delta=500)
    assert msg["error"]["code"] == "not_allowed"
    msg = await _ws(client, 4, type="hverdagsro/reward/decide", request="x", approve=True)
    assert msg["error"]["code"] == "not_allowed"


async def test_missions(
    hass: HomeAssistant,
    init_integration: MockConfigEntry,
    hass_ws_client: WebSocketGenerator,
    hass_read_only_access_token: str,
) -> None:
    client = await hass_ws_client(hass, hass_read_only_access_token)
    msg = await _ws(client, 1, type="hverdagsro/mission", mission="bed", member="ida", done=True)
    assert msg["result"] == {"done": True, "points": 110}
    # Twice is still once.
    msg = await _ws(client, 2, type="hverdagsro/mission", mission="bed", member="ida", done=True)
    assert msg["result"] == {"done": True, "points": 110}
    family = init_integration.runtime_data
    assert family.data["completions"][TODAY]["bed:ida"]["by"] == "ida"
    msg = await _ws(client, 3, type="hverdagsro/mission", mission="bed", member="ida", done=False)
    assert msg["result"] == {"done": False, "points": 100}

    # Ida can't tick off her brother's missions.
    msg = await _ws(client, 4, type="hverdagsro/mission", mission="teeth", member="oskar", done=True)
    assert msg["error"]["code"] == "not_allowed"

    # Yesterday, by a parent.
    admin = await hass_ws_client(hass)
    msg = await _ws(admin, 5, type="hverdagsro/mission", mission="teeth", member="oskar", done=True, date="2026-10-25")
    assert msg["result"]["points"] == 25
    assert "teeth:oskar" in family.data["completions"]["2026-10-25"]

    msg = await _ws(admin, 6, type="hverdagsro/mission", mission="nope", member="oskar", done=True)
    assert msg["error"]["code"] == "mission_not_found"
    msg = await _ws(admin, 7, type="hverdagsro/mission", mission="teeth", member="nobody", done=True)
    assert msg["error"]["code"] == "member_not_found"


async def test_a_shared_tablet_acts_for_the_children(
    hass: HomeAssistant, init_integration: MockConfigEntry, hass_ws_client: WebSocketGenerator
) -> None:
    client = await hass_ws_client(hass, await _tablet_token(hass))
    state = (await _ws(client, 1, type="hverdagsro/state"))["result"]
    assert state["me"] is None
    assert state["can_manage"] is False

    msg = await _ws(client, 2, type="hverdagsro/mission", mission="toys", member="oskar", done=True)
    assert msg["success"]
    msg = await _ws(client, 3, type="hverdagsro/theme", member="oskar", skin="skov", mode="dark")
    assert msg["success"]
    # But not for the parents.
    msg = await _ws(client, 4, type="hverdagsro/theme", member="anna", skin="skov", mode="dark")
    assert msg["error"]["code"] == "not_allowed"


async def test_shop(
    hass: HomeAssistant,
    init_integration: MockConfigEntry,
    hass_ws_client: WebSocketGenerator,
    hass_read_only_access_token: str,
) -> None:
    child = await hass_ws_client(hass, hass_read_only_access_token)
    msg = await _ws(child, 1, type="hverdagsro/reward/request", member="ida", reward="film")
    request = msg["result"]
    assert request["status"] == "pending"
    msg = await _ws(child, 2, type="hverdagsro/reward/request", member="ida", reward="film")
    assert msg["error"]["code"] == "already_requested"
    msg = await _ws(child, 3, type="hverdagsro/reward/request", member="ida", reward="lego")
    assert msg["error"]["code"] == "not_enough_points"
    msg = await _ws(child, 4, type="hverdagsro/reward/request", member="ida", reward="nope")
    assert msg["error"]["code"] == "reward_not_found"

    parent = await hass_ws_client(hass)
    msg = await _ws(parent, 5, type="hverdagsro/reward/decide", request=request["id"], approve=True)
    assert msg["success"]
    family = init_integration.runtime_data
    assert family.points("ida") == 60
    msg = await _ws(parent, 6, type="hverdagsro/reward/decide", request=request["id"], approve=True)
    assert msg["error"]["code"] == "request_not_found"

    # Oskar can't buy Ida's LEGO, and a parent's purchase is approved at once.
    msg = await _ws(parent, 7, type="hverdagsro/reward/request", member="oskar", reward="lego")
    assert msg["error"]["code"] == "reward_not_found"
    await _ws(parent, 8, type="hverdagsro/points", member="oskar", delta=30)
    msg = await _ws(parent, 9, type="hverdagsro/reward/request", member="oskar", reward="film")
    assert msg["success"]
    assert family.points("oskar") == 10
    assert family.requests[-1]["status"] == "approved"

    # Declined: no points are taken.
    request = (await _ws(child, 10, type="hverdagsro/reward/request", member="ida", reward="film"))["result"]
    await _ws(parent, 11, type="hverdagsro/reward/decide", request=request["id"], approve=False)
    assert family.points("ida") == 60
    assert family.requests[-1]["status"] == "declined"


async def test_theme_and_setup_done(
    hass: HomeAssistant,
    init_integration: MockConfigEntry,
    hass_ws_client: WebSocketGenerator,
    hass_read_only_access_token: str,
) -> None:
    child = await hass_ws_client(hass, hass_read_only_access_token)
    msg = await _ws(child, 1, type="hverdagsro/theme", member="ida", skin="rosa", mode="light")
    assert msg["success"]
    await hass.async_block_till_done()
    family = hass.config_entries.async_get_entry(init_integration.entry_id).runtime_data
    assert family.member("ida")["skin"] == "rosa"
    msg = await _ws(child, 2, type="hverdagsro/theme", member="oskar", skin="rosa", mode="light")
    assert msg["error"]["code"] == "not_allowed"
    msg = await _ws(child, 3, type="hverdagsro/theme", member="ida", skin="nope", mode="light")
    assert not msg["success"]

    parent = await hass_ws_client(hass)
    msg = await _ws(parent, 4, type="hverdagsro/setup_done")
    assert msg["success"]
    assert family.data["setup_done"] is True


async def test_not_loaded(
    hass: HomeAssistant, now: Any, hass_ws_client: WebSocketGenerator, hass_access_token: str
) -> None:
    # The clock is set (by `now`) before the access token is made, or the token would be from the future.
    assert await async_setup_component(hass, DOMAIN, {})
    client = await hass_ws_client(hass, hass_access_token)
    msg = await _ws(client, 1, type="hverdagsro/state")
    assert msg["error"]["code"] == "not_loaded"


async def test_prefs_pin_and_board(
    hass: HomeAssistant,
    init_integration: MockConfigEntry,
    hass_ws_client: WebSocketGenerator,
    hass_read_only_access_token: str,
) -> None:
    family = init_integration.runtime_data
    parent = await hass_ws_client(hass)

    # A PIN is kept when the panel saves the family without it, and never sent to the panel.
    members = [{**m, "pin": "1234"} if m["id"] == "ida" else m for m in family.members]
    await family.async_save_section("family", members)
    await hass.async_block_till_done()
    family = hass.config_entries.async_get_entry(init_integration.entry_id).runtime_data
    state = (await _ws(parent, 1, type="hverdagsro/state"))["result"]
    ida = next(m for m in state["family"] if m["id"] == "ida")
    assert "pin" not in ida
    assert ida["has_pin"] is True
    sent = [{**{k: v for k, v in m.items() if k != "pin"}, "has_pin": True} for m in family.members]
    await family.async_save_section("family", sent)
    assert family.member("ida")["pin"] == "1234"
    assert "has_pin" not in family.member("ida")

    assert (await _ws(parent, 2, type="hverdagsro/pin", member="ida", pin="0000"))["result"] == {"ok": False}
    assert (await _ws(parent, 3, type="hverdagsro/pin", member="ida", pin="1234"))["result"] == {"ok": True}
    assert (await _ws(parent, 4, type="hverdagsro/pin", member="oskar", pin="9"))["result"] == {"ok": True}
    for i in range(5):
        await _ws(parent, 10 + i, type="hverdagsro/pin", member="ida", pin="0000")
    msg = await _ws(parent, 20, type="hverdagsro/pin", member="ida", pin="1234")
    assert msg["error"]["code"] == "too_many_tries"

    # Ida's own + menu; she can't turn her messages off herself.
    child = await hass_ws_client(hass, hass_read_only_access_token)
    msg = await _ws(child, 30, type="hverdagsro/prefs", member="ida", prefs={"quick_hide": ["nat"], "secret": 1})
    assert msg["success"]
    assert family.member("ida")["quick_hide"] == ["nat"]
    assert "secret" not in family.member("ida")
    msg = await _ws(child, 31, type="hverdagsro/prefs", member="ida", prefs={"msg_off": ["points"]})
    assert msg["error"]["code"] == "not_allowed"
    msg = await _ws(parent, 32, type="hverdagsro/prefs", member="ida", prefs={"msg_off": ["points"]})
    assert family.member("ida")["msg_off"] == ["points"]

    # The routine board: the whole morning done gives 5 points, once.
    await family.async_save_section(
        "routines", {"boards": {"ida": {"morgen": ["op", "taend"], "eftermiddag": [], "aften": []}}}
    )
    msg = await _ws(child, 40, type="hverdagsro/board", member="ida", slot="morgen", index=0, done=True)
    assert msg["result"]["done"] == ["morgen:0"]
    msg = await _ws(child, 41, type="hverdagsro/board", member="ida", slot="morgen", index=1, done=True)
    assert "morgen:bonus" in msg["result"]["done"]
    assert family.points("ida") == 105
    await _ws(child, 42, type="hverdagsro/board", member="ida", slot="morgen", index=1, done=False)
    await _ws(child, 43, type="hverdagsro/board", member="ida", slot="morgen", index=1, done=True)
    assert family.points("ida") == 105
    msg = await _ws(child, 44, type="hverdagsro/board", member="oskar", slot="morgen", index=0, done=True)
    assert msg["error"]["code"] == "not_allowed"


async def test_room_game(
    hass: HomeAssistant,
    init_integration: MockConfigEntry,
    hass_ws_client: WebSocketGenerator,
    hass_read_only_access_token: str,
) -> None:
    """Mit værelse: coins for routines, missions and homework; unlocking things costs coins."""
    family = init_integration.runtime_data
    child = await hass_ws_client(hass, hass_read_only_access_token)
    await family.async_save_section("routines", {"boards": {"ida": {"morgen": ["op", "taend"]}}})
    await _ws(child, 1, type="hverdagsro/board", member="ida", slot="morgen", index=0, done=True)
    assert family.game("ida")["coins"] == 3
    await _ws(child, 2, type="hverdagsro/board", member="ida", slot="morgen", index=1, done=True)
    assert family.game("ida")["coins"] == 16  # two cards and the whole routine
    await _ws(child, 3, type="hverdagsro/board", member="ida", slot="morgen", index=1, done=False)
    assert family.game("ida")["coins"] == 13
    await _ws(child, 4, type="hverdagsro/mission", mission="teeth", member="ida", done=True)
    await _ws(child, 5, type="hverdagsro/mission", mission="lektie:44:matematik", member="ida", done=True)
    assert family.game("ida") == {"coins": 31, "xp": 31, "owned": []}
    # The coin of the day, once a day.
    msg = await _ws(child, 6, type="hverdagsro/game", member="ida", action="daily")
    assert msg["result"]["coins"] == 36
    msg = await _ws(child, 7, type="hverdagsro/game", member="ida", action="daily")
    assert msg["result"]["coins"] == 36
    # Unlocking: not without the coins, once only, and the experience stays.
    msg = await _ws(child, 8, type="hverdagsro/game", member="ida", action="unlock", items=["arcade"], cost=99)
    assert msg["error"]["code"] == "not_enough_coins"
    msg = await _ws(child, 9, type="hverdagsro/game", member="ida", action="unlock", items=["arcade", "tv"], cost=30)
    assert msg["result"] == {"coins": 6, "xp": 36, "owned": ["arcade", "tv"], "daily": TODAY}
    msg = await _ws(child, 10, type="hverdagsro/game", member="ida", action="unlock", items=["arcade"], cost=30)
    assert msg["result"]["coins"] == 6
    msg = await _ws(child, 11, type="hverdagsro/game", member="oskar", action="daily")
    assert msg["error"]["code"] == "not_allowed"
    state = (await _ws(child, 12, type="hverdagsro/state"))["result"]
    assert state["game"]["ida"]["owned"] == ["arcade", "tv"]
    assert state["gamecfg"] == {"mult": 100, "prices": {}, "locked": []}


async def test_game_for_grown_ups(
    hass: HomeAssistant,
    init_integration: MockConfigEntry,
    hass_ws_client: WebSocketGenerator,
    hass_read_only_access_token: str,
) -> None:
    """A grown-up unlocks and locks things, sets prices and gives coins; a child cannot."""
    family = init_integration.runtime_data
    parent = await hass_ws_client(hass)
    child = await hass_ws_client(hass, hass_read_only_access_token)
    family.game("ida")["coins"] = 100
    # Only a grown-up.
    msg = await _ws(child, 1, type="hverdagsro/game_admin", action="grant", member="ida", items=["pool"])
    assert msg["error"]["code"] == "not_allowed"
    msg = await _ws(child, 2, type="hverdagsro/game_admin", action="config", config={"mult": 1})
    assert msg["error"]["code"] == "not_allowed"
    # Prices and locks.
    cfg = {"mult": 150, "prices": {"place:hospital": 10}, "locked": ["pool"]}
    msg = await _ws(parent, 3, type="hverdagsro/game_admin", action="config", config=cfg)
    assert msg["result"] == cfg
    msg = await _ws(child, 4, type="hverdagsro/game", member="ida", action="unlock", items=["pool"], cost=10)
    assert msg["error"]["code"] == "locked_item"
    # Unlock for the child without coins, give coins and experience, take a thing away again.
    msg = await _ws(parent, 5, type="hverdagsro/game_admin", action="grant", member="ida", items=["pool", "arcade"])
    assert msg["result"]["owned"] == ["pool", "arcade"] and msg["result"]["coins"] == 100
    msg = await _ws(parent, 6, type="hverdagsro/game_admin", action="coins", member="ida", amount=-30)
    assert msg["result"]["coins"] == 70
    msg = await _ws(parent, 7, type="hverdagsro/game_admin", action="xp", member="ida", amount=40)
    assert msg["result"]["xp"] == 40
    msg = await _ws(parent, 8, type="hverdagsro/game_admin", action="revoke", member="ida", items=["arcade"])
    assert msg["result"]["owned"] == ["pool"]
    state = (await _ws(child, 9, type="hverdagsro/state"))["result"]
    assert state["gamecfg"] == cfg


async def test_quick_and_pins(
    hass: HomeAssistant, init_integration: MockConfigEntry, hass_ws_client: WebSocketGenerator
) -> None:
    client = await hass_ws_client(hass)
    quick = [
        {
            "id": "nat",
            "label": "Nat",
            "entity": "script.nat",
            "icon": "moon",
            "cond": {"kind": "time", "from": 20, "to": 4},
            "who": ["anna"],
            "then": "armed_home",
        }
    ]
    msg = await _ws(client, 1, type="hverdagsro/save", section="quick", value=quick)
    assert msg["result"]["value"][0]["cond"]["entity"] is None
    msg = await _ws(client, 2, type="hverdagsro/save", section="quick", value=[{**quick[0], "then": "explode"}])
    assert msg["error"]["code"] == "invalid_format"
    msg = await _ws(client, 3, type="hverdagsro/save", section="pins", value={"ida": {"text": "Far henter dig kl. 13"}})
    assert msg["result"]["value"]["ida"]["until"] is None
    state = (await _ws(client, 4, type="hverdagsro/state"))["result"]
    assert state["pins"]["ida"]["text"] == "Far henter dig kl. 13"
    assert state["osky"] == {"accounts": {}, "lists": []}


async def test_play_together(
    hass: HomeAssistant,
    init_integration: MockConfigEntry,
    hass_ws_client: WebSocketGenerator,
    hass_read_only_access_token: str,
) -> None:
    """Mit værelse live: where each child is goes to everyone who plays, and is never stored."""
    parent = await hass_ws_client(hass)
    child = await hass_ws_client(hass, hass_read_only_access_token)
    await parent.send_json({"id": 1, "type": "hverdagsro/play_subscribe"})
    assert (await parent.receive_json())["success"]
    first = await parent.receive_json()
    assert first["event"] == {"players": []}

    msg = await _ws(
        child,
        2,
        type="hverdagsro/play",
        member="ida",
        space="room:ida",
        x=300,
        y=580,
        me={"skin": "#fff", "hair": "lang", "cl": 5, "bad": ["x"], "no": True},
        mood="x:laughter",
        dance="2",
    )
    assert msg["success"]
    event = await parent.receive_json()
    assert event["event"]["player"] == {
        "member": "ida",
        "space": "room:ida",
        "x": 300,
        "y": 580,
        "me": {"skin": "#fff", "hair": "lang", "cl": 5},
        "mood": "x:laughter",
        "dance": "2",
    }
    # A wave, then she stops playing.
    await _ws(child, 3, type="hverdagsro/play", member="ida", space="park-plads", emote="wave", to="oskar")
    event = await parent.receive_json()
    assert event["event"]["player"]["emote"] == "wave" and event["event"]["player"]["me"] == {
        "skin": "#fff",
        "hair": "lang",
        "cl": 5,
    }
    await _ws(child, 4, type="hverdagsro/play", member="ida", space="")
    assert (await parent.receive_json())["event"]["player"] == {"member": "ida", "space": ""}
    # Only for herself.
    msg = await _ws(child, 5, type="hverdagsro/play", member="oskar", space="x")
    assert msg["error"]["code"] == "not_allowed"
    # A new subscriber sees who is playing; old ones go after a minute.
    await _ws(child, 6, type="hverdagsro/play", member="ida", space="have")
    await parent.receive_json()
    hass.data["hverdagsro_play"]["ida"]["_at"] -= 120
    await parent.send_json({"id": 7, "type": "hverdagsro/play_subscribe"})
    assert (await parent.receive_json())["success"]
    assert (await parent.receive_json())["event"] == {"players": []}


async def test_plans_for_appliances(
    hass: HomeAssistant,
    init_integration: MockConfigEntry,
    hass_ws_client: WebSocketGenerator,
    hass_read_only_access_token: str,
) -> None:
    """0.32.0: a parent and a shared tablet plan and cancel a start; a child may not; plans are in the state."""
    family = init_integration.runtime_data
    await family.async_save_section("appliances", [{"id": "opvask", "entity": "sensor.opvask", "kind": "dish"}])
    plan = {"appliance": "opvask", "start": "2026-10-26T23:00:00+01:00", "end": "2026-10-27T02:40:00+01:00"}
    admin = await hass_ws_client(hass)
    msg = await _ws(admin, 1, type="hverdagsro/appliance/plan", mode="hc", program="eco_50", label="Eco 50", **plan)
    assert msg["success"]
    assert msg["result"]["plan"]["by"] == "anna"
    state = (await _ws(admin, 2, type="hverdagsro/state"))["result"]
    assert state["plans"]["opvask"]["start"] == "2026-10-26T22:00:00+00:00"
    assert state["plans"]["opvask"]["label"] == "Eco 50"

    child = await hass_ws_client(hass, hass_read_only_access_token)
    msg = await _ws(child, 1, type="hverdagsro/appliance/plan", mode="plug", **plan)
    assert msg["error"]["code"] == "not_allowed"
    msg = await _ws(child, 2, type="hverdagsro/appliance/plan_cancel", appliance="opvask")
    assert msg["error"]["code"] == "not_allowed"

    tablet = await hass_ws_client(hass, await _tablet_token(hass))
    msg = await _ws(tablet, 1, type="hverdagsro/appliance/plan_cancel", appliance="opvask")
    assert msg["success"]
    assert family.plans == {}
    msg = await _ws(tablet, 2, type="hverdagsro/appliance/plan", mode="remind", **plan)
    assert msg["success"]
    assert family.plans["opvask"]["by"] is None

    # Nonsense is refused: an unknown appliance, the end before the start, too far ahead.
    msg = await _ws(admin, 3, type="hverdagsro/appliance/plan", mode="hc", **{**plan, "appliance": "ovn"})
    assert msg["error"]["code"] == "appliance_not_found"
    msg = await _ws(admin, 4, type="hverdagsro/appliance/plan", mode="hc", **{**plan, "end": plan["start"]})
    assert msg["error"]["code"] == "invalid_plan"
    far = {**plan, "start": "2026-10-28T23:00:00+01:00", "end": "2026-10-29T01:00:00+01:00"}
    msg = await _ws(admin, 5, type="hverdagsro/appliance/plan", mode="hc", **far)
    assert msg["error"]["code"] == "invalid_plan"
    msg = await _ws(admin, 6, type="hverdagsro/appliance/plan", mode="later", **plan)
    assert msg["error"]["code"] == "invalid_format"


async def test_build_progress(
    hass: HomeAssistant, init_integration: MockConfigEntry, hass_ws_client: WebSocketGenerator
) -> None:
    """0.58: a computer building the 3D rooms tells how far it is, and every open Hverdagsro follows it."""
    client = await hass_ws_client(hass)
    await client.send_json({"id": 1, "type": "hverdagsro/build_subscribe"})
    assert (await client.receive_json())["success"]
    assert (await client.receive_json())["event"] == {"progress": None}

    async def send(msg_id: int, progress: Any, expect: int = 1) -> tuple[dict[str, Any], list[dict[str, Any]]]:
        await client.send_json({"id": msg_id, "type": "hverdagsro/build_progress", "progress": progress})
        events: list[dict[str, Any]] = []
        result: dict[str, Any] = {}
        while not result or len(events) < expect:
            got = await client.receive_json()
            if got.get("id") == msg_id:
                result = got
            else:
                events.append(got["event"])
        return result, events

    result, events = await send(
        2, {"ids": ["stue", "kokken"], "done": ["stue"], "now": "kokken", "phase": "room", "pct": 0.5}
    )
    assert result["success"]
    progress = events[0]["progress"]
    assert progress["now"] == "kokken" and progress["done"] == ["stue"] and progress["at"] > 0 and "by" in progress
    result, events = await send(3, {"ids": ["x"], "phase": "melting"}, expect=0)
    assert not result["success"] and not events
    result, events = await send(4, None)
    assert result["success"] and events == [{"progress": None}]


async def test_client_log(
    hass: HomeAssistant, init_integration: MockConfigEntry, hass_ws_client: WebSocketGenerator, caplog: Any
) -> None:
    """Fejlsøgning af berøring: a gesture goes to the log only while settings.debug_touch is on."""
    client = await hass_ws_client(hass)
    msg = await _ws(client, 1, type="hverdagsro/client_log", data='{"on":"div.pn-row"}')
    assert msg["success"]
    assert "Hverdagsro touch" not in caplog.text
    family = hass.config_entries.async_get_entry(init_integration.entry_id).runtime_data
    settings = {**family.data["settings"], "debug_touch": True}
    assert (await _ws(client, 2, type="hverdagsro/save", section="settings", value=settings))["success"]
    msg = await _ws(client, 3, type="hverdagsro/client_log", data='{"on":"div.pn-row"}')
    assert msg["success"]
    assert 'Hverdagsro touch: {"on":"div.pn-row"}' in caplog.text


async def test_client_log_broken_picture(
    hass: HomeAssistant, init_integration: MockConfigEntry, hass_ws_client: WebSocketGenerator, caplog: Any
) -> None:
    """0.90.2: a screen that hid a broken picture says so in the log, also without debug_touch."""
    client = await hass_ws_client(hass)
    data = 'pic {"broken":[{"src":"/local/x.png","at":[0,0,20,20],"in":"kk-ui"}],"corner":["img.x"]}'
    msg = await _ws(client, 1, type="hverdagsro/client_log", data=data)
    assert msg["success"]
    assert 'Hverdagsro hid a broken picture on a screen: {"broken"' in caplog.text
    assert "Hverdagsro touch" not in caplog.text


async def test_client_log_screen_corner(
    hass: HomeAssistant, init_integration: MockConfigEntry, hass_ws_client: WebSocketGenerator, caplog: Any
) -> None:
    """0.90.3: a screen without broken pictures tells what lies in its corner at info level only."""
    caplog.set_level(logging.INFO, logger="custom_components.hverdagsro")
    client = await hass_ws_client(hass)
    msg = await _ws(client, 1, type="hverdagsro/client_log", data='pic {"broken":[],"corner":["div.kk-ui"]}')
    assert msg["success"]
    assert 'Hverdagsro screen corner: {"broken":[]' in caplog.text
    assert "broken picture" not in caplog.text
