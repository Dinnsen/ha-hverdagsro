"""Beskedcentralen (0.93.0): kinds, who and when, iPhone payloads, buttons, clearing, escalation and learning."""

from __future__ import annotations

from datetime import datetime, timedelta
from typing import Any

from freezegun.api import FrozenDateTimeFactory
from homeassistant.core import HomeAssistant, ServiceCall
from homeassistant.helpers import device_registry as dr, entity_registry as er
import pytest
from pytest_homeassistant_custom_component.common import MockConfigEntry, MockUser, async_fire_time_changed

from custom_components.hverdagsro import msgkinds as K
from custom_components.hverdagsro.msgicon import NAME_RE, draw, icon_path

# ---------------------------------------------------------------------------------------------- the texts

CAR = "Mercedes EQB 350"
LONG: dict[str, dict[str, Any]] = {
    "pickup": {"items": [{"verb": "bringer", "kid": "Emmalie", "at": " kl. 07:45"}]},
    "waste": {"names": ["Pap/papir/glas/metal", "Plast/mad/drikkekartoner", "Rest/mad"]},
    "appliance_run": {"program": "Eco 50°", "end": "2027-01-02T14:20:00+01:00"},
    "appliance_done": {"name": "Opvaskemaskine"},
    "morning": {"lines": ["Regn, 4–9°, frost, glat", "Kl. 9.00 Tandlæge med Elvin"]},
    "night": {
        "open": ["Terrassedør soveværelse", "Vindue voksenbadeværelse", "Dobbeltdør køkken", "Vindue Elmer"],
        "alarm_off": True,
        "lights": 7,
    },
    "openings": {
        "open": [
            ["Terrassedør soveværelse", 95],
            ["Vindue voksenbadeværelse", 40],
            ["Vindue Elmer", 31],
            ["Hoveddør", 31],
        ]
    },
    "filter": {"days": 9},
    "garage_left": {"names": ["Garage Mercedes"], "named": True, "car": CAR, "at": "2027-01-02T08:12:00+01:00"},
    "last_left": {"who": "Christian Dinnsen"},
    "alarm_armed": {"who": "Christian Dinnsen", "mode": "armed_night", "at": "2027-01-02T22:41:00+01:00"},
    "alarm_night": {"room": "spisestue"},
    "alarm_triggered": {"sensor": "Terrassedør soveværelse og Hoveddør", "at": "2027-01-02T03:12:00+01:00"},
    "door_away": {"sensor": "Terrassedør soveværelse"},
    "camera": {"camera": "Baghave (CCTV2)", "text": "En person går langs husets bagside mod terrassen og kigger ind."},
}


@pytest.mark.parametrize("english", [False, True])
def test_every_kind_keeps_its_texts_short(english: bool) -> None:
    """A title is about 30 characters and a line one sentence of about 90, with long names too (before cutting)."""
    t = K.Texts(english=english)
    for key, spec in K.KINDS.items():
        facts = LONG.get(key, {})
        if spec.get("title"):
            title = spec["title"](t, facts)
            assert len(title) <= K.TITLE_MAX, (key, title)
        if spec.get("body"):
            for line in str(spec["body"](t, facts)).split("\n"):
                assert len(line) <= K.BODY_MAX, (key, line)
        for action in spec.get("actions") or []:
            assert len(t(action["t"])) <= 20, (key, action)
        assert spec["level"] in K.LEVELS
        assert spec["icon"].startswith("mdi:")


def test_lists_and_cutting() -> None:
    t = K.Texts()
    assert t.listing(["A"]) == "A"
    assert t.listing(["A", "B"]) == "A og B"
    assert t.listing(["A", "B", "C", "D", "E"]) == "A, B, C og 2 til"
    assert K.Texts(english=True).listing(["A", "B", "C", "D"]) == "A, B, C and 1 more"
    assert K.short("En meget lang tekst om ingenting", 14) == "En meget lang…"
    assert K.Texts.since(95) == "1 t 35 min"


def test_state_icons() -> None:
    assert icon_path("bin", "#2e9e55") == "/api/hverdagsro/msgicon/bin-2E9E55.png"
    assert icon_path("battery", "#123456", 68) == "/api/hverdagsro/msgicon/battery-68-123456.png"
    assert NAME_RE.match("garage-F08A3A.png") and not NAME_RE.match("../x.png")
    assert draw("bin", None, "2E9E55")[:8] == b"\x89PNG\r\n\x1a\n"


# ---------------------------------------------------------------------------------------------- the engine


async def _setup(hass: HomeAssistant, init: MockConfigEntry, ios: bool = True) -> list[ServiceCall]:
    """Anna's phone is an iPhone in the Home Assistant app (mobile_app_annas_iphone)."""
    calls: list[ServiceCall] = []

    async def record(call: ServiceCall) -> None:
        calls.append(call)

    service = "annas_iphone"
    if ios:
        entry = MockConfigEntry(
            domain="mobile_app",
            data={"device_name": "Annas iPhone", "os_name": "iOS", "device_id": "anna-dev", "webhook_id": "w1"},
        )
        entry.add_to_hass(hass)
        device = dr.async_get(hass).async_get_or_create(
            config_entry_id=entry.entry_id, identifiers={("mobile_app", "anna-dev")}
        )
        er.async_get(hass).async_get_or_create(
            "sensor",
            "mobile_app",
            "anna-dev_battery_state",
            device_id=device.id,
            suggested_object_id="annas_iphone_battery_state",
        )
        service = "mobile_app_annas_iphone"
    hass.services.async_register("notify", service, record)
    family = init.runtime_data
    members = [{**m, "notify": f"notify.{service}"} if m["id"] == "anna" else m for m in family.members]
    await family.async_save_section("family", members)
    await hass.async_block_till_done()
    return calls


def _sent(calls: list[ServiceCall]) -> list[ServiceCall]:
    return [c for c in calls if c.data.get("message") != "clear_notification"]


def _cleared(calls: list[ServiceCall]) -> list[str]:
    return [c.data["data"]["tag"] for c in calls if c.data.get("message") == "clear_notification"]


async def test_an_iphone_gets_its_icon_level_buttons_and_the_matter_is_cleared(
    hass: HomeAssistant, init_integration: MockConfigEntry
) -> None:
    calls = await _setup(hass, init_integration)
    family = init_integration.runtime_data
    hass.states.async_set("cover.garage", "open", {"friendly_name": "Garagen", "device_class": "garage"})
    hass.states.async_set("person.anna", "not_home")
    closed: list[ServiceCall] = []

    async def close(call: ServiceCall) -> None:
        closed.append(call)
        hass.states.async_set("cover.garage", "closed", {"friendly_name": "Garagen"})

    hass.services.async_register("cover", "close_cover", close)
    result = await hass.services.async_call(
        "hverdagsro",
        "send",
        {"kind": "garage_left", "data": {"covers": ["cover.garage"], "car": "Model 3"}},
        blocking=True,
        return_response=True,
    )
    await hass.async_block_till_done()
    assert result["status"] == "sent" and result["tag"] == "garage"
    (call,) = _sent(calls)
    assert call.data["title"] == "Garagen står åben"
    assert call.data["message"].startswith("Model 3 kørte kl.")
    data = call.data["data"]
    assert "group" not in data
    assert data["notification_icon"] == "mdi:garage-open-variant" and data["notification_icon_color"] == "#F08A3A"
    assert data["icon_url"] == "/api/hverdagsro/msgicon/garage-F08A3A.png"
    assert data["push"] == {"interruption-level": "time-sensitive"}
    assert data["tag"] == "garage"
    assert [a["title"] for a in data["actions"]] == ["Luk", "Lad stå"]

    # Luk: the garage closes, and the message is cleared on the phone
    msg_id = family.notifier.data["open"]["garage"]["id"]
    hass.bus.async_fire("mobile_app_notification_action", {"action": data["actions"][0]["action"]})
    await hass.async_block_till_done()
    assert [c.data["entity_id"] for c in closed] == [["cover.garage"]]
    assert _cleared(calls) == ["garage"]
    assert "garage" not in family.notifier.data["open"]
    assert data["actions"][0]["action"] == f"HV_{msg_id}_0"
    log = [e["st"] for e in family.notifier.data["log"]]
    assert "sendt" in log and "trykket" in log


async def test_a_closed_garage_clears_only_what_was_sent(
    hass: HomeAssistant, init_integration: MockConfigEntry
) -> None:
    calls = await _setup(hass, init_integration)
    hass.states.async_set("cover.garage", "open", {"friendly_name": "Garagen"})
    hass.states.async_set("person.anna", "not_home")
    await hass.services.async_call(
        "hverdagsro", "send", {"kind": "garage_left", "data": {"covers": "cover.garage"}}, blocking=True
    )
    await hass.async_block_till_done()
    hass.states.async_set("cover.garage", "closed")
    await hass.async_block_till_done()
    assert _cleared(calls) == ["garage"]
    # closing again with nothing open sends no clear
    hass.states.async_set("cover.garage", "open")
    hass.states.async_set("cover.garage", "closed")
    await hass.async_block_till_done()
    assert _cleared(calls) == ["garage"]


async def test_the_one_who_armed_it_is_not_told(
    hass: HomeAssistant, init_integration: MockConfigEntry, hass_admin_user: MockUser
) -> None:
    calls = await _setup(hass, init_integration)
    await hass.services.async_call(
        "hverdagsro",
        "send",
        {"kind": "alarm_armed", "data": {"user": hass_admin_user.id, "mode": "armed_away"}},
        blocking=True,
    )
    await hass.async_block_till_done()
    assert _sent(calls) == []
    await hass.services.async_call(
        "hverdagsro", "send", {"kind": "alarm_armed", "data": {"mode": "armed_night"}}, blocking=True
    )
    await hass.async_block_till_done()
    (call,) = _sent(calls)
    assert call.data["message"].startswith("Den blev slået til (nat) kl.")
    assert call.data["data"]["push"] == {"interruption-level": "passive"}


async def test_the_camera_only_tells_when_the_alarm_is_on_away(
    hass: HomeAssistant, init_integration: MockConfigEntry
) -> None:
    calls = await _setup(hass, init_integration)
    family = init_integration.runtime_data
    await family.async_save_section("settings", {**family.data["settings"], "alarm": "alarm_control_panel.home"})
    hass.states.async_set("alarm_control_panel.home", "armed_night")
    hass.states.async_set("camera.back", "idle", {"friendly_name": "Baghave"})
    data = {"kind": "camera", "camera": "camera.back", "data": {"text": "En person ved terrassen."}}
    await hass.services.async_call("hverdagsro", "send", data, blocking=True)
    await hass.async_block_till_done()
    assert _sent(calls) == []
    assert family.notifier.data["log"][-1]["st"] == "kun-log"
    hass.states.async_set("alarm_control_panel.home", "armed_away")
    await hass.services.async_call("hverdagsro", "send", data, blocking=True)
    await hass.async_block_till_done()
    (call,) = _sent(calls)
    assert call.data["title"] == "Baghave: person"
    assert call.data["data"]["entity_id"] == "camera.back"
    # ten minutes' rest per camera
    await hass.services.async_call("hverdagsro", "send", data, blocking=True)
    await hass.async_block_till_done()
    assert len(_sent(calls)) == 1


async def test_a_delay_lets_the_house_sort_itself_out(
    hass: HomeAssistant, init_integration: MockConfigEntry, freezer: FrozenDateTimeFactory
) -> None:
    """Alarmen står på nat: only if it is still on night after ten minutes (the morning routine turns it off)."""
    calls = await _setup(hass, init_integration)
    hass.states.async_set("alarm_control_panel.g4s", "armed_night")
    send = {"kind": "alarm_night", "delay": 10, "data": {"panel": "alarm_control_panel.g4s"}}
    await hass.services.async_call("hverdagsro", "send", send, blocking=True)
    hass.states.async_set("alarm_control_panel.g4s", "disarmed")
    freezer.tick(timedelta(minutes=11))
    async_fire_time_changed(hass)
    await hass.async_block_till_done()
    assert _sent(calls) == []
    # still on night after ten minutes: now it comes, with Face ID on the button
    hass.states.async_set("alarm_control_panel.g4s", "armed_night")
    await hass.services.async_call("hverdagsro", "send", send, blocking=True)
    freezer.tick(timedelta(minutes=11))
    async_fire_time_changed(hass)
    await hass.async_block_till_done()
    (call,) = _sent(calls)
    assert call.data["title"] == "Alarmen står på nat"
    assert call.data["data"]["actions"][0]["authenticationRequired"] is True


async def test_the_daily_limit_collects_the_rest_in_the_evening(
    hass: HomeAssistant, init_integration: MockConfigEntry, freezer: FrozenDateTimeFactory
) -> None:
    calls = await _setup(hass, init_integration, ios=False)
    family = init_integration.runtime_data
    for i in range(5):
        family.notifier.post("mission", to="parents", title="Missioner", message=f"Ida har klaret {i}")
    await hass.async_block_till_done()
    assert len(_sent(calls)) == 3
    calls.clear()
    freezer.tick(timedelta(hours=3))  # 20:00
    async_fire_time_changed(hass)
    await hass.async_block_till_done()
    (digest,) = _sent(calls)
    assert digest.data["title"] == "I dag"
    assert digest.data["message"].split("\n") == ["Missioner: Ida har klaret 3", "Missioner: Ida har klaret 4"]


async def test_the_waste_waits_for_someone_to_come_home(
    hass: HomeAssistant, init_integration: MockConfigEntry, freezer: FrozenDateTimeFactory
) -> None:
    calls = await _setup(hass, init_integration)
    family = init_integration.runtime_data
    hass.states.async_set("sensor.rest", "2026-10-27")
    waste = [{"entity": "sensor.rest", "name": "Restaffald", "color": "#2F7D4F"}]
    await family.async_save_section("settings", {**family.data["settings"], "waste": waste})
    hass.states.async_set("person.anna", "not_home")
    freezer.tick(timedelta(hours=2, minutes=1))  # 19:01
    async_fire_time_changed(hass)
    await hass.async_block_till_done()
    assert _sent(calls) == []
    hass.states.async_set("person.anna", "home")
    await hass.async_block_till_done()
    (call,) = _sent(calls)
    assert call.data["message"] == "Restaffald tømmes i morgen. Stil den ud."
    assert call.data["data"]["icon_url"] == "/api/hverdagsro/msgicon/bin-2F7D4F.png"
    # Stillet ud on the kitchen screen: cleared on the phone
    house = family.notifier.state()["house"]
    assert [m["kind"] for m in house] == ["waste"] and house[0]["actions"] == [{"i": 0, "t": "Stillet ud"}]
    assert await family.notifier.async_act(house[0]["id"], 0) is True
    await hass.async_block_till_done()
    assert _cleared(calls) == ["skrald"]


async def test_the_evening_message_only_when_there_is_something_to_do(
    hass: HomeAssistant, init_integration: MockConfigEntry, freezer: FrozenDateTimeFactory
) -> None:
    calls = await _setup(hass, init_integration)
    family = init_integration.runtime_data
    settings = {
        **family.data["settings"],
        "alarm": "alarm_control_panel.home",
        "msg": {"night": {"script": "script.nat"}},
    }
    await family.async_save_section("settings", settings)
    hass.states.async_set("alarm_control_panel.home", "armed_night")
    assert family.notifier.night_check() == {"status": "nothing"}
    hass.states.async_set("alarm_control_panel.home", "disarmed")
    hass.states.async_set("binary_sensor.terrace", "on", {"friendly_name": "Terrassedør", "device_class": "door"})
    freezer.tick(timedelta(hours=4))  # 21:00, before Hverdagsro has learned your bedtime
    async_fire_time_changed(hass)
    await hass.async_block_till_done()
    (call,) = _sent(calls)
    assert call.data["title"] == "Huset til natten"
    assert call.data["message"] == "Åbent: Terrassedør. Alarmen er fra."
    assert [a["title"] for a in call.data["data"]["actions"]] == ["Kør Nat-rutine", "Om 1 time", "Nej"]
    # arming the alarm ends it
    hass.states.async_set("alarm_control_panel.home", "armed_night")
    await hass.async_block_till_done()
    assert _cleared(calls) == ["nat"]


async def test_escalation_to_the_other_parent(
    hass: HomeAssistant, init_integration: MockConfigEntry, freezer: FrozenDateTimeFactory
) -> None:
    calls = await _setup(hass, init_integration)
    family = init_integration.runtime_data

    async def record(call: ServiceCall) -> None:
        calls.append(call)

    hass.services.async_register("notify", "mads_phone", record)
    mads = {
        **family.member("anna"),
        "id": "mads",
        "name": "Mads",
        "person": "person.mads",
        "notify": "notify.mads_phone",
    }
    await family.async_save_section("family", [*family.members, mads])
    hass.states.async_set("person.anna", "not_home")
    hass.states.async_set("person.mads", "home")
    hass.states.async_set("cover.garage", "open")
    await hass.services.async_call(
        "hverdagsro", "send", {"kind": "garage_left", "data": {"covers": "cover.garage"}}, blocking=True
    )
    await hass.async_block_till_done()
    assert [c.service for c in _sent(calls)] == ["mobile_app_annas_iphone"]
    freezer.tick(timedelta(minutes=11))
    async_fire_time_changed(hass)
    await hass.async_block_till_done()
    assert [c.service for c in _sent(calls)] == ["mobile_app_annas_iphone", "mads_phone"]
    assert family.notifier.data["log"][-1]["st"] == "eskaleret"


async def test_learning_bed_and_morning(
    hass: HomeAssistant, init_integration: MockConfigEntry, freezer: FrozenDateTimeFactory
) -> None:
    calls = await _setup(hass, init_integration)
    family = init_integration.runtime_data
    battery = "sensor.annas_iphone_battery_state"
    hass.states.async_set(battery, "Not Charging")
    await hass.async_block_till_done()
    family.notifier.retrack()  # the phone's charger is followed from now
    day = datetime.fromisoformat("2026-10-26T23:10:00+01:00")
    for _ in range(3):
        freezer.move_to(day)
        hass.states.async_set(battery, "Charging")
        await hass.async_block_till_done()
        freezer.move_to(day + timedelta(hours=7, minutes=20))  # 06:30
        hass.states.async_set(battery, "Not Charging")
        await hass.async_block_till_done()
        day += timedelta(days=1)
    assert family.notifier.learned("anna", "sleep") == 23 * 60 + 10
    assert family.notifier.learned("anna", "wake") == 6 * 60 + 30
    mornings = [c for c in _sent(calls) if c.data["title"] == "God morgen"]
    assert len(mornings) == 3
    assert family.notifier.state()["night_at"] == "22:50"
