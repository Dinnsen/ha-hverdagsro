"""Selskab 0.92.0: the TV is left alone, own volumes are kept, the night is lower, the first step waits for its time,
the party's own end, the speech's status, Stop that lets the music go on, speeches made in advance and the log."""

from __future__ import annotations

import asyncio
from datetime import datetime
from typing import Any
from unittest.mock import AsyncMock, patch

from freezegun.api import FrozenDateTimeFactory
from homeassistant.core import HomeAssistant, ServiceCall
from homeassistant.util import dt as dt_util
import pytest
from pytest_homeassistant_custom_component.common import MockConfigEntry
from pytest_homeassistant_custom_component.typing import WebSocketGenerator
import voluptuous as vol

from custom_components.hverdagsro import party as party_mod
from custom_components.hverdagsro.validation import validate_section

TV = {"source": "TV", "media_content_id": "x-sonos-htastream:RINCON_1:spdif", "volume_level": 0.7}


class _Family:
    def __init__(self) -> None:
        self.data: dict[str, Any] = {"party": {}, "settings": {}, "planner": {"plans": []}}

    def changed(self) -> None:
        return None


def _party(hass: HomeAssistant) -> tuple[party_mod.Party, list[tuple[str, str, dict[str, Any]]]]:
    p = party_mod.Party(hass, _Family())  # type: ignore[arg-type]
    calls: list[tuple[str, str, dict[str, Any]]] = []
    return p, calls


def _record(calls: list[tuple[str, str, dict[str, Any]]]) -> Any:
    async def call(_self: Any, domain: str, service: str, data: dict[str, Any], blocking: bool = True) -> None:
        calls.append((domain, service, data))

    return call


class _Music:
    def __init__(self, started: list[str]) -> None:
        self.started = started

    async def play(self, _account: str, player: str, uri: str, _mode: str) -> None:
        self.started.append(f"{player}:{uri}")


async def test_the_tv_is_left_alone(hass: HomeAssistant) -> None:
    """A speaker that plays from the TV gets no playlist and no volume, and is not paused by a step."""
    hass.states.async_set("media_player.stue", "playing", TV)
    hass.states.async_set("media_player.kokken", "paused", {"volume_level": 0.1})
    p, calls = _party(hass)
    started: list[str] = []
    party = {
        "music": ["media_player.stue", "media_player.kokken"],
        "scenes": {"Fest": {"uri": "spotify:playlist:fest", "account": "a", "vols": {"media_player.stue": 8}}},
    }
    with (
        patch.object(party_mod.Party, "_call", _record(calls)),
        patch("custom_components.hverdagsro.music.music", lambda _h: _Music(started)),
    ):
        await p.apply_scene(party, "Fest")
        assert started == ["media_player.kokken:spotify:playlist:fest"]
        assert not any(s == "join" for _d, s, _x in calls)
        assert not any(s == "volume_set" and "media_player.stue" in x["entity_id"] for _d, s, x in calls)
        calls.clear()
        await p._apply({"party": party}, {"id": "n", "pause": True}, None)
        pause = next(x for _d, s, x in calls if s == "media_pause")
        assert pause["entity_id"] == ["media_player.kokken"]
    kinds = [e["k"] for e in p.data["log"]]
    assert "tv" in kinds and "play" in kinds and "pause" in kinds


async def test_the_music_comes_back_after_a_pause(hass: HomeAssistant) -> None:
    """After a pause the same playlist goes on in every room, also when the first speaker went to the TV."""
    hass.states.async_set("media_player.stue", "playing", TV)
    hass.states.async_set("media_player.kokken", "paused", {"group_members": ["media_player.kokken"]})
    hass.states.async_set("media_player.bad", "paused", {"group_members": ["media_player.bad"]})
    p, calls = _party(hass)
    p.data["playing"] = {"uri": "spotify:playlist:fest", "leader": "media_player.stue"}
    party = {
        "music": ["media_player.stue", "media_player.kokken", "media_player.bad"],
        "scenes": {"Fest": {"uri": "spotify:playlist:fest", "account": "a"}},
    }
    with patch.object(party_mod.Party, "_call", _record(calls)):
        await p.apply_scene(party, "Fest")
    names = [s for _d, s, _x in calls]
    assert "join" in names and "media_play" in names
    play = next(x for _d, s, x in calls if s == "media_play")
    assert play["entity_id"] == ["media_player.kokken", "media_player.bad"]


async def test_own_volumes_are_kept_and_the_night_is_lower(hass: HomeAssistant) -> None:
    hass.states.async_set("media_player.kokken", "playing", {"volume_level": 0.1})
    p, calls = _party(hass)
    tz = dt_util.get_default_time_zone()
    p._now = lambda: datetime(2026, 12, 31, 22, 0, tzinfo=tz)
    p.data["playing"] = {"uri": "spotify:playlist:fest", "leader": "media_player.kokken"}
    cfg = {"uri": "spotify:playlist:fest", "account": "a", "vols": {"media_player.kokken": 10}}
    party = {"music": ["media_player.kokken"], "scenes": {"Fest": cfg, "Nytar": cfg}}

    def last_vol() -> float:
        return next(x["volume_level"] for _d, s, x in reversed(calls) if s == "volume_set")

    with patch.object(party_mod.Party, "_call", _record(calls)):
        await p.apply_scene(party, "Fest")
        assert last_vol() == 0.1
        # turned up by hand: the next scene keeps it
        hass.states.async_set("media_player.kokken", "playing", {"volume_level": 0.15})
        await p.apply_scene(party, "Nytar")
        assert last_vol() == 0.15
        # Dæmp om natten: half after 23:00, the turned-up 5 kept on top
        p.family.data["settings"]["party"] = {"night": {"on": True, "at": "23:00", "less": 50}}
        p._now = lambda: datetime(2027, 1, 1, 0, 30, tzinfo=tz)
        await p.apply_scene(party, "Fest")
        assert last_vol() == 0.1
    p._now = lambda: datetime(2027, 1, 1, 7, 0, tzinfo=tz)
    assert p._night() == 1.0
    p.family.data["settings"]["party"]["night"]["at"] = "01:00"
    p._now = lambda: datetime(2027, 1, 1, 2, 0, tzinfo=tz)
    assert p._night() == 0.5
    p._now = lambda: datetime(2026, 12, 31, 23, 0, tzinfo=tz)
    assert p._night() == 1.0


def _evening(day: str, end: dict[str, Any] | None = None) -> dict[str, Any]:
    party: dict[str, Any] = {
        "kind": "nytar",
        "start": "15:30",
        "auto": True,
        "steps": [
            {"id": "a", "t": "16:00", "title": "Velkomst", "scene": "Hygge", "say": True},
            {"id": "b", "t": "18:20", "title": "Forret", "scene": "Middag", "say": True},
        ],
        "scenes": {"Hygge": {"scene": "scene.hygge"}, "Middag": {"scene": "scene.middag"}},
        "ai": {"speakers": ["media_player.stue"]},
        "music": ["media_player.stue"],
        "lights": [],
    }
    if end:
        party["end"] = end
    return {
        "id": "nyt",
        "title": "Nytår",
        "days": [{"id": "d1", "name": "Nytår", "date": day}],
        "blocks": [{"id": "s1", "type": "party", "day": "d1", "party": party}],
    }


def _services(hass: HomeAssistant) -> list[ServiceCall]:
    calls: list[ServiceCall] = []

    async def record(call: ServiceCall) -> None:
        calls.append(call)

    hass.services.async_register("scene", "turn_on", record)
    for service in ("media_pause", "media_play", "media_stop", "volume_set", "join"):
        hass.services.async_register("media_player", service, record)
    return calls


async def test_the_first_step_waits_and_the_party_ends_at_its_time(
    hass: HomeAssistant, init_integration: MockConfigEntry, freezer: FrozenDateTimeFactory
) -> None:
    tz = dt_util.get_default_time_zone()
    freezer.move_to(datetime(2026, 12, 31, 15, 31, tzinfo=tz))
    calls = _services(hass)
    hass.states.async_set("media_player.stue", "idle")
    family = init_integration.runtime_data
    family.party.data["hold"] = True  # left on from an earlier party
    await family.async_save_section("planner", {"plans": [_evening("2026-12-31", {"mode": "time", "t": "18:30"})]})
    party = family.party
    with patch.object(party_mod.Party, "async_say", AsyncMock(return_value="")):
        await party._step()
        state = party.state()
        assert state["active"] and state["waiting"] and state["party"] is False and state["hold"] is False
        assert not any(c.domain == "scene" for c in calls)
        freezer.move_to(datetime(2026, 12, 31, 16, 0, 5, tzinfo=tz))
        await party._step()
        assert party.state()["waiting"] is None
        assert any(c.data.get("entity_id") == "scene.hygge" for c in calls)
        await party.async_set(hold=True, who="Far")
        freezer.move_to(datetime(2026, 12, 31, 18, 31, tzinfo=tz))
        await party._step()
    state = party.state()
    assert not state["active"] and state["hold"] is False and state["mode"] == "auto"
    log = state["log"]
    assert [e["k"] for e in log][:2] == ["start", "step"]
    assert {"k": "hold", "on": True, "who": "Far"}.items() <= next(e for e in log if e["k"] == "hold").items()
    assert log[-1]["k"] == "end" and log[-1]["why"] == "time"
    # Fortryd takes Styr selv back
    assert await party.async_resume() is True
    assert party.data["hold"] is True
    await party.async_end(sleep=False)
    # Start nu begins the first step at once
    await party.async_begin("nyt", "s1")
    assert party.state()["waiting"] is None
    await party.async_end(sleep=False)
    party.async_stop()


async def test_the_party_ends_when_the_music_is_off(
    hass: HomeAssistant, init_integration: MockConfigEntry, freezer: FrozenDateTimeFactory
) -> None:
    tz = dt_util.get_default_time_zone()
    freezer.move_to(datetime(2026, 12, 31, 18, 21, tzinfo=tz))
    _services(hass)
    hass.states.async_set("media_player.stue", "playing")
    family = init_integration.runtime_data
    await family.async_save_section("planner", {"plans": [_evening("2026-12-31", {"mode": "quiet"})]})
    party = family.party
    with patch.object(party_mod.Party, "async_say", AsyncMock(return_value="")):
        await party.async_begin("nyt", "s1")
        await party._step()
        assert party.state()["active"]
        hass.states.async_set("media_player.stue", "paused")
        await party._step()
        freezer.move_to(datetime(2026, 12, 31, 18, 35, tzinfo=tz))
        await party._step()
        assert party.state()["active"]
        freezer.move_to(datetime(2026, 12, 31, 18, 42, tzinfo=tz))
        await party._step()
    state = party.state()
    assert not state["active"] and state["log"][-1]["why"] == "quiet"
    party.async_stop()


def test_the_new_settings() -> None:
    plan = _evening("2026-12-31", {"mode": "time", "t": "02:00"})
    clean = validate_section("planner", {"plans": [plan]})["plans"][0]["blocks"][0]["party"]
    assert clean["end"] == {"mode": "time", "t": "02:00"}
    plan = _evening("2026-12-31", {"mode": "tail"})
    assert "end" not in validate_section("planner", {"plans": [plan]})["plans"][0]["blocks"][0]["party"]
    with pytest.raises(vol.Invalid):
        validate_section("planner", {"plans": [_evening("2026-12-31", {"mode": "never"})]})
    night = validate_section("settings", {"party": {"night": {"on": True, "at": "23:30", "less": 30}}})
    assert night["party"]["night"] == {"on": True, "at": "23:30", "less": 30}
    with pytest.raises(vol.Invalid):
        validate_section("settings", {"party": {"night": {"on": True, "less": 90}}})


async def test_the_speech_tells_how_it_goes(
    hass: HomeAssistant, init_integration: MockConfigEntry, freezer: FrozenDateTimeFactory
) -> None:
    tz = dt_util.get_default_time_zone()
    freezer.move_to(datetime(2026, 12, 31, 16, 30, tzinfo=tz))
    _services(hass)
    hass.states.async_set("media_player.stue", "playing", TV)
    family = init_integration.runtime_data
    await family.async_save_section("planner", {"plans": [_evening("2026-12-31")]})
    settings = dict(family.data["settings"])
    settings["party"] = {"ai": {"speakers": ["media_player.stue"], "vol": 40}}
    await family.async_save_section("settings", settings)
    party = family.party
    party.data["said"] = ["a"]
    with patch.object(party_mod.Party, "text_for", AsyncMock(return_value="Velkommen")):
        await party.async_begin("nyt", "s1")
        party.data["said"] = ["a", "b"]
        await party.async_say("velkomst")
        assert party.state()["speak"]["phase"] == "fail" and party.state()["speak"]["why"] == "tts"
        hass.states.async_set("tts.stemme", "idle")
        await party.async_say("velkomst")
        assert party.state()["speak"]["why"] == "tv"
        hass.states.async_set("media_player.stue", "paused")

        async def speak(_self: Any, *_args: Any, ready: Any = None) -> None:
            assert party.data["speak"]["phase"] == "prep"
            ready()

        with patch.object(party_mod.Party, "_speak", speak):
            await party.async_say("velkomst", who="Mor")
        sp = party.state()["speak"]
        assert sp["phase"] == "say" and sp["text"] == "Velkommen"
        say = [e for e in party.state()["log"] if e["k"] == "say"][-1]
        assert say["who"] == "Mor" and say["v"] == {"media_player.stue": 40}
    await party.async_end(sleep=False)
    party.async_stop()


async def test_the_speech_is_made_before_the_music_stops(hass: HomeAssistant) -> None:
    p, _calls = _party(hass)
    order: list[str] = []

    async def prepare(_self: Any, _media: str) -> bool:
        order.append("prepare")
        return True

    async def brk(_self: Any, *_args: Any) -> None:
        order.append("break")

    with (
        patch.object(party_mod.Party, "_media_id", lambda *_a: "media-source://tts/x"),
        patch.object(party_mod.Party, "_platform", lambda *_a: "sonos"),
        patch.object(party_mod.Party, "_prepare", prepare),
        patch.object(party_mod.Party, "_say_break", brk),
    ):
        assert (
            await p._speak("tts.x", "", "Hej", ["media_player.a"], 40, None, ready=lambda: order.append("ready"))
            is None
        )
        await hass.async_block_till_done()
        assert order == ["prepare", "ready", "break"]

    async def fails(_self: Any, _media: str) -> bool:
        return False

    with (
        patch.object(party_mod.Party, "_media_id", lambda *_a: "media-source://tts/x"),
        patch.object(party_mod.Party, "_prepare", fails),
    ):
        assert await p._speak("tts.x", "", "Hej", ["media_player.a"]) == "audio"


async def test_stop_lets_the_music_go_on(hass: HomeAssistant) -> None:
    """Stop during a speech on Sonos ends the voice; the music is put back (and started if it does not come back)."""
    hass.states.async_set("media_player.a", "playing", {"group_members": ["media_player.a"]})
    p, calls = _party(hass)
    p.data["active"] = True

    async def call(_self: Any, domain: str, service: str, data: dict[str, Any], blocking: bool = True) -> None:
        calls.append((domain, service, data))
        if service == "play_media":
            hass.states.async_set("media_player.a", "playing", {})
        if service == "restore":
            hass.states.async_set("media_player.a", "paused", {})

    with patch.object(party_mod.Party, "_call", call):
        p._hush = asyncio.Event()
        p._break = hass.async_create_task(p._say_break(["media_player.a"], "media-source://tts/x", 40, {}, "Hej"))
        await asyncio.sleep(0.6)
        await p.async_hush(who="Far")
        await asyncio.wait_for(p._break, 10)
    names = [s for _d, s, _x in calls]
    assert "media_stop" not in names
    assert names.index("restore") < names.index("media_play")
    assert [e["k"] for e in p.data["log"]] == ["hush"]


async def test_a_speech_made_in_advance(
    hass: HomeAssistant, init_integration: MockConfigEntry, freezer: FrozenDateTimeFactory
) -> None:
    tz = dt_util.get_default_time_zone()
    freezer.move_to(datetime(2026, 12, 31, 16, 5, tzinfo=tz))
    _services(hass)
    hass.states.async_set("media_player.stue", "paused")
    hass.states.async_set("tts.stemme", "idle")
    family = init_integration.runtime_data
    await family.async_save_section("planner", {"plans": [_evening("2026-12-31")]})
    party = family.party
    made = AsyncMock(return_value="Forretten er klar")
    with (
        patch.object(party_mod.Party, "text_for", made),
        patch.object(party_mod.Party, "_speak", AsyncMock(return_value=None)),
        patch.object(party_mod.Party, "_media_id", lambda *_a: None),
    ):
        await party.async_begin("nyt", "s1")
        if party._premaking:
            await party._premaking
        party.data["said"] = []
        party._ready.clear()
        await party.async_set(hold=True)
        if party._premaking:
            await party._premaking
        assert ("nyt", "s1", "a", "velkomst") in party._ready
        calls_before = made.await_count
        assert await party.async_say("velkomst") == "Forretten er klar"
        assert made.await_count == calls_before
    await party.async_end(sleep=False)
    party.async_stop()


async def test_prov_stemmen(
    hass: HomeAssistant, init_integration: MockConfigEntry, hass_ws_client: WebSocketGenerator
) -> None:
    hass.states.async_set("media_player.kokken", "idle")
    hass.states.async_set("tts.stemme", "idle")
    family = init_integration.runtime_data
    settings = dict(family.data["settings"])
    settings["party"] = {"ai": {"speakers": ["media_player.kokken"], "vol": 48}}
    await family.async_save_section("settings", settings)
    ws = await hass_ws_client(hass)
    with patch.object(party_mod.Party, "_speak", AsyncMock(return_value=None)) as speak:
        await ws.send_json({"id": 1, "type": "hverdagsro/party/voicetest"})
        msg = await ws.receive_json()
    assert msg["success"], msg
    assert msg["result"]["speakers"] == ["media_player.kokken"]
    assert speak.call_args.args[3:5] == (["media_player.kokken"], 48)
