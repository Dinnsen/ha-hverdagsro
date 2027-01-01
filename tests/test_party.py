"""Selskab (0.86.0): a party block in Planlægger, carried out by Home Assistant."""

from __future__ import annotations

import asyncio
from datetime import date, datetime, timedelta
from typing import Any
from unittest.mock import MagicMock, patch

from freezegun.api import FrozenDateTimeFactory
from homeassistant.core import HomeAssistant, ServiceCall, ServiceResponse, SupportsResponse
from homeassistant.util import dt as dt_util
import pytest
from pytest_homeassistant_custom_component.common import MockConfigEntry, async_fire_time_changed
from pytest_homeassistant_custom_component.typing import WebSocketGenerator
import voluptuous as vol

from custom_components.hverdagsro import party as party_mod, planfiles
from custom_components.hverdagsro.validation import validate_section


def _plan(day: str, auto: bool = True) -> dict[str, Any]:
    return {
        "id": "nyt",
        "title": "Nytårsaften",
        "days": [{"id": "d1", "name": "Nytårsaften", "date": day}],
        "blocks": [
            {
                "id": "s1",
                "type": "party",
                "day": "d1",
                "party": {
                    "kind": "nytar",
                    "start": "17:30",
                    "auto": auto,
                    "steps": [
                        {"id": "a", "t": "17:30", "title": "Velkomst", "scene": "Hygge", "say": True},
                        {"id": "b", "t": "18:30", "title": "Forret", "scene": "Middag", "courses": ["Forret"]},
                        {"id": "c", "t": "23:59", "title": "Nedtælling", "scene": "Nytar", "say": True},
                        {"id": "d", "t": "00:30", "title": "Godnat", "scene": "Hygge", "check": True},
                    ],
                    "scenes": {
                        "Hygge": {"scene": "scene.hygge", "vol": 25},
                        "Middag": {"scene": "scene.middag"},
                        "Nytar": {"scene": "scene.fest", "vol": 45},
                    },
                    "menu": [{"id": "m1", "course": "Forret", "name": "Suppe", "desc": "Varm", "art": 6}],
                    "ai": {"tone": "sjov", "len": "kort", "speakers": ["media_player.stue"]},
                    "music": ["media_player.stue"],
                    "lights": ["light.lampe"],
                },
            }
        ],
    }


def test_validation() -> None:
    clean = validate_section("planner", {"plans": [_plan("2026-12-31")]})
    p = clean["plans"][0]["blocks"][0]["party"]
    assert p["steps"][2]["t"] == "23:59" and p["steps"][0]["say"] is True
    assert p["scenes"]["Hygge"]["vol"] == 25
    assert p["ai"]["tone"] == "sjov" and p["ai"]["len"] == "kort"
    assert p["menu"][0]["art"] == 6
    bad = _plan("2026-12-31")
    bad["blocks"][0]["party"]["steps"][0]["t"] = ""
    with pytest.raises(vol.Invalid):
        validate_section("planner", {"plans": [bad]})
    bad = _plan("2026-12-31")
    bad["blocks"][0]["party"]["scenes"]["Hygge"]["uri"] = "https://example.com"
    with pytest.raises(vol.Invalid):
        validate_section("planner", {"plans": [bad]})


def test_step_times_after_midnight() -> None:
    steps = _plan("2026-12-31")["blocks"][0]["party"]["steps"]
    times = party_mod.step_times(date(2026, 12, 31), "17:30", steps)
    assert [s["id"] for _w, s in times] == ["a", "b", "c", "d"]
    assert times[-1][0].date() == date(2027, 1, 1)


def test_words() -> None:
    plan = _plan("2026-12-31")
    block = plan["blocks"][0]
    menu = block["party"]["menu"]
    assert party_mod.kind_for(block["party"]["steps"][1], menu) == "ret"
    assert party_mod.kind_for(block["party"]["steps"][2], menu) == "nedtaelling"
    text = party_mod.template_text("ret", party_mod.facts(plan, block, menu[0]))
    assert "suppe" in text
    ask = party_mod.prompt("velkomst", "rim", "lang", party_mod.facts(plan, block, None), menu, 2)
    assert "rim" in ask and "nr. 3" in ask
    dishes = party_mod.parse_menu('Her: ```json\n[{"course":"forret","name":"Suppe","desc":"Varm"},{"x":1}]\n```')
    assert dishes == [{"course": "Forret", "name": "Suppe", "desc": "Varm"}]
    assert party_mod.parse_menu("ingen menu") == []


def test_pictures_are_kept() -> None:
    plan = _plan("2026-12-31")
    plan["blocks"][0]["party"]["menu"][0]["img"] = "a" * 24
    plan["blocks"][0]["party"]["wifi"] = "b" * 24
    assert planfiles.used_images([plan]) == {"a" * 24, "b" * 24}


async def test_the_evening(
    hass: HomeAssistant,
    init_integration: MockConfigEntry,
    freezer: FrozenDateTimeFactory,
) -> None:
    tz = dt_util.get_default_time_zone()
    freezer.move_to(datetime(2026, 12, 31, 17, 0, tzinfo=tz))
    calls: list[ServiceCall] = []

    async def record(call: ServiceCall) -> None:
        calls.append(call)

    async def generate(call: ServiceCall) -> ServiceResponse:
        calls.append(call)
        return {"data": "Velkommen, kære venner!"}

    for service in ("turn_on", "create"):
        hass.services.async_register("scene", service, record)
    for service in ("media_pause", "media_play", "media_stop", "volume_set", "play_media", "join"):
        hass.services.async_register("media_player", service, record)
    hass.services.async_register("light", "turn_on", record)
    hass.services.async_register("light", "turn_off", record)
    hass.services.async_register("ai_task", "generate_data", generate, supports_response=SupportsResponse.ONLY)
    hass.states.async_set("media_player.stue", "idle")
    hass.states.async_set("light.lampe", "on", {"supported_color_modes": ["hs"]})
    hass.states.async_set("ai_task.test", "unknown")
    hass.states.async_set("tts.test", "unknown")

    family = init_integration.runtime_data
    await family.async_save_section("planner", {"plans": [_plan("2026-12-31")]})
    spoken: list[str] = []

    async def speak(
        _self: Any, _engine: str, _voice: str, text: str, _speakers: list[str], *_rest: Any, ready: Any = None
    ) -> None:
        spoken.append(text)
        if ready:
            ready()

    with patch.object(party_mod.Party, "_speak", speak):
        # Before the start nothing happens.
        async_fire_time_changed(hass, dt_util.utcnow() + timedelta(seconds=20))
        await hass.async_block_till_done()
        assert not family.party.state()["active"]

        # At the start: the first step's scene, its volume and the AI's welcome.
        freezer.move_to(datetime(2026, 12, 31, 17, 31, tzinfo=tz))
        async_fire_time_changed(hass, dt_util.utcnow())
        await hass.async_block_till_done()
        state = family.party.state()
        assert state["active"] and state["step"] == "a" and state["scene"] == "Hygge"
        assert any(c.domain == "scene" and c.data.get("entity_id") == "scene.hygge" for c in calls)
        assert any(c.service == "volume_set" and c.data["volume_level"] == 0.25 for c in calls)
        gen = next(c for c in calls if c.domain == "ai_task")
        assert "sjov" in gen.data["instructions"]
        assert spoken == ["Velkommen, kære venner!"]
        assert family.panel_state(None)["party"]["speak"]["text"] == "Velkommen, kære venner!"

        # A step chosen by hand, then a scene for it, then party mode and the party light.
        await family.party.async_set(step="c")
        assert family.party.state()["step"] == "c"
        assert any(c.data.get("entity_id") == "scene.fest" for c in calls)
        await family.party.async_set(scene="Middag", mode="on", light="takt")
        state = family.party.state()
        assert state["scene"] == "Middag" and state["party"] is True and state["light"] == "takt"
        await hass.async_block_till_done()
        assert any(c.domain == "scene" and c.service == "create" for c in calls)

        # Godnat pauses the music, and Fortryd takes the party back.
        await family.party.async_end(sleep=True)
        assert family.party.state()["active"] is False
        assert any(c.service == "media_pause" for c in calls)
        assert await family.party.async_resume() is True
        assert family.party.state()["active"] is True

        # The plan's Hør den speaks without a running party.
        assert await family.party.async_say("tak", plan_id="nyt", block_id="s1") == "Velkommen, kære venner!"
        await family.party.async_end(sleep=False)
        family.party.async_stop()


async def test_the_commands(
    hass: HomeAssistant, init_integration: MockConfigEntry, hass_ws_client: WebSocketGenerator
) -> None:
    async def record(_call: ServiceCall) -> None:
        return None

    for domain, service in (("scene", "turn_on"), ("media_player", "media_play"), ("media_player", "media_pause")):
        hass.services.async_register(domain, service, record)
    hass.states.async_set("media_player.stue", "idle")
    family = init_integration.runtime_data
    await family.async_save_section("planner", {"plans": [_plan(dt_util.now().date().isoformat(), auto=False)]})
    ws = await hass_ws_client(hass)
    await ws.send_json({"id": 1, "type": "hverdagsro/party/start", "plan": "nyt", "block": "s1"})
    msg = await ws.receive_json()
    assert msg["success"], msg
    assert msg["result"]["active"] is True
    await ws.send_json({"id": 2, "type": "hverdagsro/party/set", "step": "b", "mode": "off"})
    msg = await ws.receive_json()
    assert msg["result"]["step"] == "b" and msg["result"]["party"] is False
    await ws.send_json({"id": 3, "type": "hverdagsro/party/set", "light": "disco"})
    assert not (await ws.receive_json())["success"]
    await ws.send_json({"id": 4, "type": "hverdagsro/party/stop", "sleep": True})
    assert (await ws.receive_json())["result"]["active"] is False
    await ws.send_json({"id": 5, "type": "hverdagsro/party/resume"})
    assert (await ws.receive_json())["result"]["ok"] is True
    await ws.send_json({"id": 6, "type": "hverdagsro/party/start", "plan": "nope", "block": "s1"})
    assert not (await ws.receive_json())["success"]
    family.party.async_stop()


async def test_a_template_never_starts(
    hass: HomeAssistant, init_integration: MockConfigEntry, freezer: FrozenDateTimeFactory
) -> None:
    tz = dt_util.get_default_time_zone()
    freezer.move_to(datetime(2026, 12, 31, 18, 0, tzinfo=tz))
    plan = {**_plan("2026-12-31"), "kind": "template"}
    family = init_integration.runtime_data
    await family.async_save_section("planner", {"plans": [plan]})
    async_fire_time_changed(hass, dt_util.utcnow() + timedelta(seconds=20))
    await hass.async_block_till_done()
    assert not family.party.state()["active"]
    family.party.async_stop()


async def test_menu_from_a_page(
    hass: HomeAssistant, init_integration: MockConfigEntry, hass_ws_client: WebSocketGenerator
) -> None:
    family = init_integration.runtime_data
    await family.async_save_section("planner", {"plans": [_plan("2026-12-31", auto=False)]})
    asked: list[ServiceCall] = []

    async def generate(call: ServiceCall) -> ServiceResponse:
        asked.append(call)
        return {"data": '[{"course":"Hovedret","name":"Oksemørbrad","desc":"Med kartoffelpuré"}]'}

    hass.services.async_register("ai_task", "generate_data", generate, supports_response=SupportsResponse.ONLY)
    hass.states.async_set("ai_task.test", "unknown")

    async def page(_hass: HomeAssistant, _url: str) -> tuple[str, str]:
        return "<html><script>x()</script><p>Oksemørbrad &amp; kartoffelpuré</p></html>", "example.com"

    ws = await hass_ws_client(hass)
    with patch.object(planfiles, "fetch_page", page):
        await ws.send_json({"id": 1, "type": "hverdagsro/party/menu", "plan": "nyt", "url": "https://example.com/menu"})
        msg = await ws.receive_json()
    assert msg["success"], msg
    assert msg["result"]["dishes"][0]["name"] == "Oksemørbrad"
    assert "Oksemørbrad & kartoffelpuré" in asked[0].data["instructions"]
    assert "x()" not in asked[0].data["instructions"]
    family.party.async_stop()


def test_central_settings() -> None:
    """0.87.0: Planlægger > Selskab keeps only what has been set; a party uses it over its own block."""
    clean = validate_section(
        "settings",
        {
            "party": {
                "scenes": {"Fest": {"scene": "scene.fest", "vol": 40}, "Ukendt": {"vol": 1}},
                "lights": ["light.a"],
                "ai": {"tone": "formel"},
                "wifi": "/local/images/wifi.png",
                "white_off": False,
            }
        },
    )
    s = clean["party"]
    assert set(s["scenes"]) == {"Fest"} and s["ai"]["tone"] == "formel" and s["ai"]["len"] == "mellem"
    assert s["wifi"] == "/local/images/wifi.png" and s["white_off"] is False and "music" not in s
    assert validate_section("settings", {})["party"] == {}
    for bad in ("/local/../secrets.yaml", "/config/x.png", "https://x/y.png", "/local/a.yaml"):
        with pytest.raises(vol.Invalid):
            validate_section("settings", {"party": {"wifi": bad}})
    # a block's own wifi may be a www picture too
    plan = _plan("2026-12-31")
    plan["blocks"][0]["party"]["wifi"] = "/local/qr.png"
    assert validate_section("planner", {"plans": [plan]})["plans"][0]["blocks"][0]["party"]["wifi"] == "/local/qr.png"

    party = _plan("2026-12-31")["blocks"][0]["party"]
    m = party_mod.merged(party, s)
    assert m["lights"] == ["light.a"] and m["music"] == ["media_player.stue"]  # music was not set: the block's own
    assert m["scenes"]["Fest"]["vol"] == 40 and m["scenes"]["Hygge"]["vol"] == 25
    assert m["ai"]["tone"] == "formel" and m["wifi"] == "/local/images/wifi.png" and m["white_off"] is False
    assert party_mod.merged(party, None)["white_off"] is True and party_mod.merged(party, {})["lights"] == [
        "light.lampe"
    ]
    # the central wifi picture is kept and may be shown
    assert planfiles.used_images([], {"wifi": "c" * 24}) == {"c" * 24}


def test_wifi_pictures(tmp_path: Any) -> None:
    (tmp_path / "images").mkdir()
    (tmp_path / "images" / "WiFi_QR_Code.png").write_bytes(b"x")
    (tmp_path / "images" / "kat.png").write_bytes(b"x")
    (tmp_path / "qr.txt").write_text("x")
    (tmp_path / "community" / "card").mkdir(parents=True)
    (tmp_path / "community" / "card" / "wifi.svg").write_bytes(b"x")
    (tmp_path / "images" / "wind-alert-C_MGeQrA.svg").write_bytes(b"x")
    (tmp_path / ".skjult").mkdir()
    (tmp_path / ".skjult" / "wifi.png").write_bytes(b"x")
    deep = tmp_path / "a" / "b" / "c" / "d"
    deep.mkdir(parents=True)
    (deep / "wifi.png").write_bytes(b"x")
    assert party_mod.wifi_pictures(str(tmp_path)) == ["/local/images/WiFi_QR_Code.png"]
    assert party_mod.wifi_pictures(str(tmp_path / "nope")) == []


async def test_the_party_uses_the_settings(
    hass: HomeAssistant, init_integration: MockConfigEntry, hass_ws_client: WebSocketGenerator
) -> None:
    played: list[dict[str, Any]] = []

    async def record(call: ServiceCall) -> None:
        played.append({"service": call.service, **call.data})

    for domain, service in (("scene", "turn_on"), ("media_player", "media_play"), ("media_player", "volume_set")):
        hass.services.async_register(domain, service, record)
    hass.states.async_set("media_player.stue", "idle")
    hass.states.async_set("media_player.kokken", "idle")
    family = init_integration.runtime_data
    await family.async_save_section("planner", {"plans": [_plan(dt_util.now().date().isoformat(), auto=False)]})
    settings = dict(family.data["settings"])
    lys = {"scene": "scene.lys", "vol": 30}
    hass.services.async_register("scene", "apply", record)
    hass.states.async_set("light.stue", "off", {"supported_color_modes": ["color_temp"]})
    settings["party"] = {"music": ["media_player.kokken"], "scenes": {"Hygge": lys, "Middag": lys, "Nytar": lys}}
    await family.async_save_section("settings", settings)
    await family.party.async_begin("nyt", "s1")
    await hass.async_block_till_done()
    assert {"service": "turn_on", "entity_id": "scene.lys"} in played
    # a built scene goes on the lamps instead of the Home Assistant scene
    played.clear()
    built = {"look": {"light.stue": {"on": True, "bri": 40, "c": "2200"}}, "vol": 30}
    settings["party"] = {"music": ["media_player.kokken"], "scenes": {"Hygge": built, "Middag": built, "Nytar": built}}
    await family.async_save_section("settings", settings)
    await family.party.async_end(sleep=False)
    # 0.91.11: party mode left on from the Party button is reset when a party begins
    family.party.data["mode"] = "on"
    await family.party.async_begin("nyt", "s1")
    await hass.async_block_till_done()
    assert family.party.data["mode"] == "auto"
    # 0.91.15: Styr selv keeps the step now, also when its time has passed
    await family.party.async_set(hold=True)
    assert family.party.data["hold"] and family.party.data["manual"] == family.party.state()["step"]
    await family.party.async_set(hold=False)
    applied = [c for c in played if c["service"] == "apply"]
    assert applied and applied[0]["entities"]["light.stue"] == {
        "state": "on",
        "brightness": 102,
        "color_temp_kelvin": 2200,
    }
    assert not any(c["service"] == "turn_on" for c in played)
    assert any(c["service"] == "volume_set" and c["entity_id"] == ["media_player.kokken"] for c in played)
    # 0.91.12: a volume per speaker goes before the scene's one volume
    played.clear()
    built = {**built, "vols": {"media_player.kokken": 7}}
    settings["party"] = {"music": ["media_player.kokken"], "scenes": {"Hygge": built, "Middag": built, "Nytar": built}}
    await family.async_save_section("settings", settings)
    await family.party.async_end(sleep=False)
    await family.party.async_begin("nyt", "s1")
    await hass.async_block_till_done()
    sets = [c for c in played if c["service"] == "volume_set"]
    assert sets and all(c["volume_level"] == 0.07 for c in sets)
    ws = await hass_ws_client(hass)
    await ws.send_json({"id": 1, "type": "hverdagsro/party/wifi"})
    msg = await ws.receive_json()
    assert msg["success"] and isinstance(msg["result"]["files"], list)
    family.party.async_stop()


def test_built_scene() -> None:
    """0.88.0: a scene built of the lamps: validated, and turned into scene.apply's entities as each lamp can show it."""
    clean = validate_section(
        "settings",
        {
            "party": {
                "scenes": {
                    "Fest": {"look": {"light.a": {"on": True, "bri": 80, "c": "pink"}, "light.b": {"on": False}}}
                }
            }
        },
    )
    look = clean["party"]["scenes"]["Fest"]["look"]
    assert look["light.a"] == {"on": True, "bri": 80, "c": "pink"} and look["light.b"]["on"] is False
    vols = validate_section("settings", {"party": {"scenes": {"Fest": {"vols": {"media_player.a": 8}}}}})
    assert vols["party"]["scenes"]["Fest"]["vols"] == {"media_player.a": 8}
    for badv in ({"light.a": 8}, {"media_player.a": 101}):
        with pytest.raises(vol.Invalid):
            validate_section("settings", {"party": {"scenes": {"Fest": {"vols": badv}}}})
    for bad in ({"switch.x": {}}, {"light.a": {"c": "lilla2"}}, {"light.a": {"bri": 0}}):
        with pytest.raises(vol.Invalid):
            validate_section("settings", {"party": {"scenes": {"Fest": {"look": bad}}}})


async def test_look_entities(hass: HomeAssistant) -> None:
    hass.states.async_set("light.farve", "off", {"supported_color_modes": ["xy", "color_temp"]})
    hass.states.async_set("light.hvid", "on", {"supported_color_modes": ["color_temp"]})
    hass.states.async_set("light.daempes", "on", {"supported_color_modes": ["brightness"]})
    hass.states.async_set("light.taend", "on", {"supported_color_modes": ["onoff"]})
    hass.states.async_set("light.vaek", "unavailable", {})
    look = {
        "light.farve": {"on": True, "bri": 100, "c": "pink"},
        "light.hvid": {"on": True, "bri": 50, "c": "guld"},
        "light.daempes": {"on": True, "bri": 20, "c": "bla"},
        "light.taend": {"on": True, "bri": 20, "c": "2700"},
        "light.vaek": {"on": True, "bri": 20, "c": "2700"},
        "light.sluk": {"on": False},
    }
    hass.states.async_set("light.sluk", "on", {"supported_color_modes": ["brightness"]})
    e = party_mod.look_entities(hass, look)
    assert e["light.farve"] == {"state": "on", "brightness": 255, "rgb_color": [255, 60, 200]}
    assert e["light.hvid"] == {"state": "on", "brightness": 128, "color_temp_kelvin": 2200}
    assert e["light.daempes"] == {"state": "on", "brightness": 51}
    assert e["light.taend"] == {"state": "on"} and e["light.sluk"] == {"state": "off"} and "light.vaek" not in e


async def test_wheel_colours(hass: HomeAssistant) -> None:
    """0.88.3: a lamp in a built scene can have any colour (hs) or white (kelvin) from the colour wheel."""
    from custom_components.hverdagsro.validation import party_look

    hass.states.async_set(
        "light.farve",
        "on",
        {"supported_color_modes": ["xy", "color_temp"], "min_color_temp_kelvin": 2200, "max_color_temp_kelvin": 6500},
    )
    hass.states.async_set(
        "light.hvid",
        "on",
        {"supported_color_modes": ["color_temp"], "min_color_temp_kelvin": 2700, "max_color_temp_kelvin": 4000},
    )
    look = party_look(
        {
            "light.farve": {"on": True, "bri": 80, "c": "pink", "hs": [400, 120]},
            "light.hvid": {"on": True, "bri": 50, "c": "2700", "hs": [200, 80], "k": 2000},
        }
    )
    assert look["light.farve"]["hs"] == [360.0, 100.0] and look["light.hvid"]["k"] == 2000
    e = party_mod.look_entities(hass, look)
    assert e["light.farve"] == {"state": "on", "brightness": 204, "hs_color": [360.0, 100.0]}
    # a white lamp cannot show a colour: it gets the white, inside what it can do
    assert e["light.hvid"] == {"state": "on", "brightness": 128, "color_temp_kelvin": 2700}
    with pytest.raises(vol.Invalid):
        party_look({"light.farve": {"on": True, "k": 900}})


async def test_the_preview(
    hass: HomeAssistant, init_integration: MockConfigEntry, hass_ws_client: WebSocketGenerator
) -> None:
    """0.89.0: Forhåndsvisning runs the party now, step by step, and puts the lamps back when it ends."""
    calls: list[ServiceCall] = []

    async def record(call: ServiceCall) -> None:
        calls.append(call)

    for service in ("turn_on", "create", "apply"):
        hass.services.async_register("scene", service, record)
    for service in ("media_pause", "media_play", "volume_set", "play_media"):
        hass.services.async_register("media_player", service, record)
    hass.states.async_set("media_player.stue", "idle")
    hass.states.async_set("light.lampe", "on", {"supported_color_modes": ["hs"]})
    family = init_integration.runtime_data
    tomorrow = (dt_util.now().date() + timedelta(days=1)).isoformat()
    await family.async_save_section("planner", {"plans": [_plan(tomorrow)]})
    ws = await hass_ws_client(hass)
    await ws.send_json(
        {"id": 1, "type": "hverdagsro/party/preview", "plan": "nyt", "block": "s1", "step": "b", "ai": False}
    )
    msg = await ws.receive_json()
    assert msg["success"], msg
    state = msg["result"]
    assert state["active"] and state["step"] == "b"
    assert state["preview"] == {"music": True, "ai": False, "light": True}
    # it is not counted as the party's start, and the lamps were saved first
    assert family.party.data["started"] == {}
    assert any(
        c.service == "create"
        and c.data["scene_id"] == party_mod.PREVIEW_SNAP
        and "light.lampe" in c.data["snapshot_entities"]
        for c in calls
    )
    assert any(c.data.get("entity_id") == "scene.middag" for c in calls)
    # back to an earlier step: the step chosen by hand always counts in a preview
    await ws.send_json({"id": 2, "type": "hverdagsro/party/preview", "plan": "nyt", "block": "s1", "step": "a"})
    assert (await ws.receive_json())["result"]["step"] == "a"
    assert any(c.data.get("entity_id") == "scene.hygge" for c in calls)
    # a real party cannot start a preview over it... and the end puts the lamps back and pauses the music
    hass.states.async_set(f"scene.{party_mod.PREVIEW_SNAP}", "scening")
    calls.clear()
    await ws.send_json({"id": 3, "type": "hverdagsro/party/stop"})
    msg = await ws.receive_json()
    assert msg["result"]["active"] is False and msg["result"]["preview"] is None and msg["result"]["ended"] is None
    assert any(c.data.get("entity_id") == f"scene.{party_mod.PREVIEW_SNAP}" for c in calls)
    assert any(c.service == "media_pause" for c in calls)
    # 0.91.2: a preview without light leaves the lamps alone
    calls.clear()
    await ws.send_json(
        {"id": 5, "type": "hverdagsro/party/preview", "plan": "nyt", "block": "s1", "step": "b", "light": False}
    )
    msg = await ws.receive_json()
    assert msg["success"], msg
    assert msg["result"]["preview"]["light"] is False
    assert not any(c.data.get("entity_id") in ("scene.middag", "scene.hygge") for c in calls)
    await ws.send_json({"id": 6, "type": "hverdagsro/party/set", "scene": "Hygge"})
    assert (await ws.receive_json())["success"]
    assert not any(c.data.get("entity_id") == "scene.hygge" for c in calls)
    await ws.send_json({"id": 7, "type": "hverdagsro/party/stop"})
    await ws.receive_json()
    await family.party.async_begin("nyt", "s1")
    await ws.send_json({"id": 8, "type": "hverdagsro/party/preview", "plan": "nyt", "block": "s1"})
    assert not (await ws.receive_json())["success"]
    await family.party.async_end(sleep=False)
    family.party.async_stop()


async def test_the_music_goes_on(hass: HomeAssistant, init_integration: MockConfigEntry) -> None:
    """0.89.0: a step with the same playlist (also after a pause) lets the music go on; it does not start it again."""
    calls: list[ServiceCall] = []

    async def record(call: ServiceCall) -> None:
        calls.append(call)

    for service in ("media_pause", "media_play", "volume_set", "join"):
        hass.services.async_register("media_player", service, record)
    hass.services.async_register("scene", "turn_on", record)
    hass.states.async_set("media_player.stue", "idle")
    started: list[str] = []

    class FakeMusic:
        async def play(self, _account: str, _player: str, uri: str, _mode: str) -> None:
            started.append(uri)
            hass.states.async_set("media_player.stue", "playing")

    family = init_integration.runtime_data
    party = family.party
    fest = {"uri": "spotify:playlist:fest", "account": "acc", "vol": 40}
    block = {
        "party": {
            "music": ["media_player.stue"],
            "scenes": {
                "Fest": fest,
                "Nytar": {**fest, "vol": 60},
                "Hygge": {"uri": "spotify:playlist:hygge", "account": "acc"},
            },
        }
    }
    a = {"id": "a", "scene": "Fest"}
    pause = {"id": "b", "scene": "Fest", "pause": True}
    c = {"id": "c", "scene": "Fest"}
    d = {"id": "d", "scene": "Nytar"}
    e = {"id": "e", "scene": "Hygge"}
    with patch("custom_components.hverdagsro.music.music", lambda _hass: FakeMusic()):
        await party._apply(block, a, None)
        assert started == ["spotify:playlist:fest"]
        await party._apply(block, pause, a)
        hass.states.async_set("media_player.stue", "paused")
        calls.clear()
        await party._apply(block, c, pause)
        assert started == ["spotify:playlist:fest"]
        assert any(x.service == "media_play" for x in calls)
        hass.states.async_set("media_player.stue", "playing")
        # another scene with the same playlist: only the volume changes
        await party._apply(block, d, c)
        assert started == ["spotify:playlist:fest"]
        assert any(x.service == "volume_set" and x.data["volume_level"] == 0.6 for x in calls)
        # another playlist starts
        await party._apply(block, e, d)
        assert started == ["spotify:playlist:fest", "spotify:playlist:hygge"]


def test_courses() -> None:
    """0.88.1: Appetizer, Mellemret and Kaffe og kage, and a party's own courses."""
    plan = _plan("2026-12-31")
    party = plan["blocks"][0]["party"]
    party["steps"][1]["courses"] = ["Mellemret", "  Ost  ", "Kaffe og kage"]
    party["menu"][0]["course"] = "Ost"
    party["courses"] = ["Ost", "Forret", "Ost"]
    p = validate_section("planner", {"plans": [plan]})["plans"][0]["blocks"][0]["party"]
    assert p["steps"][1]["courses"] == ["Mellemret", "Ost", "Kaffe og kage"] and p["menu"][0]["course"] == "Ost"
    assert p["courses"] == ["Ost", "Ost"] or p["courses"] == ["Ost"]
    party["steps"][1]["courses"] = [""]
    with pytest.raises(vol.Invalid):
        validate_section("planner", {"plans": [plan]})
    assert party_mod.parse_menu('[{"course": "kaffe og kage", "name": "Lagkage"}]')[0]["course"] == "Kaffe og kage"


async def test_party_mode_without_a_party(
    hass: HomeAssistant, init_integration: MockConfigEntry, hass_ws_client: WebSocketGenerator
) -> None:
    """0.91.1: Party on Musik switches the desk on and off without a party; nothing else can be set then."""
    ws = await hass_ws_client(hass)
    await ws.send_json({"id": 1, "type": "hverdagsro/party/set", "mode": "on"})
    msg = await ws.receive_json()
    assert msg["success"], msg
    assert msg["result"]["party"] is True and msg["result"]["active"] is False
    # 0.91.2: Party on starts with the party light off; a light can be chosen without a party
    assert msg["result"]["light"] == "fra"
    await ws.send_json({"id": 2, "type": "hverdagsro/party/set", "light": "puls"})
    msg = await ws.receive_json()
    assert msg["success"], msg
    assert msg["result"]["light"] == "puls"
    await ws.send_json({"id": 3, "type": "hverdagsro/party/set", "mode": "auto"})
    assert (await ws.receive_json())["result"]["party"] is False
    await ws.send_json({"id": 4, "type": "hverdagsro/party/set", "mode": "on", "scene": "Fest"})
    assert not (await ws.receive_json())["success"]


async def test_a_spoken_message(
    hass: HomeAssistant, init_integration: MockConfigEntry, hass_ws_client: WebSocketGenerator
) -> None:
    """0.91.9: the + sheet's "sig ..." says a message on the chosen speakers that answer, with the parties' voice."""
    from unittest.mock import AsyncMock

    hass.states.async_set("media_player.kokken", "idle")
    hass.states.async_set("media_player.borte", "unavailable")
    ws = await hass_ws_client(hass)
    with patch.object(party_mod.Party, "_speak", new=AsyncMock()) as speak:
        await ws.send_json(
            {"id": 1, "type": "hverdagsro/say", "text": "Far kommer snart", "speakers": ["media_player.kokken"]}
        )
        msg = await ws.receive_json()
        assert not msg["success"]  # no text-to-speech engine yet
        hass.states.async_set("tts.stemme", "idle")
        await ws.send_json(
            {
                "id": 2,
                "type": "hverdagsro/say",
                "text": " Far kommer snart ",
                "speakers": ["media_player.kokken", "media_player.borte"],
            }
        )
        msg = await ws.receive_json()
        assert msg["success"], msg
        assert msg["result"]["speakers"] == ["media_player.kokken"]
        # 0.91.14: the voice's own volume goes with it (45 % unless set); 0.91.15: and per speaker (none set)
        assert speak.call_args.args == ("tts.stemme", "", "Far kommer snart", ["media_player.kokken"], 45, None)
        await ws.send_json({"id": 3, "type": "hverdagsro/say", "text": "Hej", "speakers": ["media_player.borte"]})
        assert not (await ws.receive_json())["success"]


async def test_a_message_on_sonos_pauses_the_music(hass: HomeAssistant) -> None:
    """0.91.16: on Sonos the music pauses, the voice plays at its volume, and the music comes back."""
    hass.states.async_set("media_player.a", "playing", {"group_members": ["media_player.a", "media_player.b"]})
    hass.states.async_set("media_player.b", "playing", {"group_members": ["media_player.a", "media_player.b"]})
    p = party_mod.Party(hass, MagicMock())
    calls: list[tuple[str, str, dict[str, Any]]] = []

    async def call(_self: Any, domain: str, service: str, data: dict[str, Any], blocking: bool = True) -> None:
        calls.append((domain, service, data))
        if service == "play_media":
            hass.states.async_set("media_player.a", "playing", {"group_members": ["media_player.a", "media_player.b"]})

            async def done() -> None:
                await asyncio.sleep(0.6)
                hass.states.async_set("media_player.a", "paused", {})

            hass.async_create_task(done())

    with patch.object(party_mod.Party, "_call", call):
        await p._say_break(["media_player.a", "media_player.b"], "media-source://tts/x", 45, {"media_player.b": 60})
    names = [f"{d}.{s}" for d, s, _ in calls]
    assert names[0] == "sonos.snapshot" and "sonos.restore" in names
    # 0.92.0: the music did not come back after the restore (here it stays paused), so it is started again
    assert names[-1] == "media_player.media_play" and names.index("sonos.restore") < len(names) - 1
    assert "media_player.media_pause" in names
    vols = {c[2]["entity_id"]: c[2]["volume_level"] for c in calls if c[1] == "volume_set"}
    assert vols == {"media_player.a": 0.45, "media_player.b": 0.6}
    play = next(c[2] for c in calls if c[1] == "play_media")
    assert play["entity_id"] == ["media_player.a"] and "announce" not in play
