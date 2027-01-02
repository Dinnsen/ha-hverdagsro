"""Beskedcentralen (0.93.0), part two: buttons, the morning, swapping a pick-up, the live ones, the websocket and the icons."""

from __future__ import annotations

from datetime import timedelta
from typing import Any
from unittest.mock import AsyncMock, patch

from freezegun.api import FrozenDateTimeFactory
from homeassistant.core import Context, HomeAssistant, ServiceCall, ServiceResponse, SupportsResponse
from homeassistant.helpers import area_registry as ar, device_registry as dr, entity_registry as er
from pytest_homeassistant_custom_component.common import MockConfigEntry, MockUser, async_fire_time_changed
from pytest_homeassistant_custom_component.typing import ClientSessionGenerator, WebSocketGenerator


async def _phones(hass: HomeAssistant, init: MockConfigEntry, mads: bool = False) -> list[ServiceCall]:
    calls: list[ServiceCall] = []

    async def record(call: ServiceCall) -> None:
        calls.append(call)

    hass.services.async_register("notify", "anna_phone", record)
    family = init.runtime_data
    members = [{**m, "notify": "notify.anna_phone"} if m["id"] == "anna" else m for m in family.members]
    if mads:
        hass.services.async_register("notify", "mads_phone", record)
        members.append(
            {**members[0], "id": "mads", "name": "Mads", "person": "person.mads", "notify": "notify.mads_phone"}
        )
        hass.states.async_set("person.mads", "home")
    await family.async_save_section("family", members)
    await hass.async_block_till_done()
    return calls


def _sent(calls: list[ServiceCall], service: str | None = None) -> list[ServiceCall]:
    return [
        c for c in calls if c.data.get("message") != "clear_notification" and (service is None or c.service == service)
    ]


def _recorder(hass: HomeAssistant, domain: str, service: str, got: list[ServiceCall]) -> None:
    async def handle(call: ServiceCall) -> None:
        got.append(call)

    hass.services.async_register(domain, service, handle)


async def _press(hass: HomeAssistant, call: ServiceCall, index: int) -> None:
    hass.bus.async_fire("mobile_app_notification_action", {"action": call.data["data"]["actions"][index]["action"]})
    await hass.async_block_till_done()


async def test_the_buttons_do_their_work(
    hass: HomeAssistant, init_integration: MockConfigEntry, freezer: FrozenDateTimeFactory
) -> None:
    calls = await _phones(hass, init_integration)
    family = init_integration.runtime_data
    got: list[ServiceCall] = []
    _recorder(hass, "alarm_control_panel", "alarm_disarm", got)
    _recorder(hass, "light", "turn_on", got)
    _recorder(hass, "script", "turn_on", got)
    _recorder(hass, "input_boolean", "turn_on", got)
    hass.states.async_set("alarm_control_panel.g4s", "armed_night")
    actions = [
        {"title": "Slå fra", "do": "alarm", "mode": "disarm", "auth": True},
        {"title": "Lys", "do": "lights"},
        {"title": "Nat", "do": "script", "entity": "script.nat", "data": {"hvem": "anna"}},
    ]
    send = {"kind": "custom", "title": "Prøve", "message": "En", "tag": "a", "actions": actions}
    send["data"] = {"panel": "alarm_control_panel.g4s", "code": "1234", "lights": ["light.entre"]}
    await hass.services.async_call("hverdagsro", "send", send, blocking=True)
    await hass.async_block_till_done()
    (call,) = _sent(calls)
    assert call.data["data"]["actions"][0]["authenticationRequired"] is True
    await _press(hass, call, 0)
    assert got[-1].domain == "alarm_control_panel" and got[-1].data == {
        "entity_id": "alarm_control_panel.g4s",
        "code": "1234",
    }

    calls.clear()
    await hass.services.async_call("hverdagsro", "send", {**send, "tag": "b"}, blocking=True)
    await hass.async_block_till_done()
    (call,) = _sent(calls)
    await _press(hass, call, 1)
    assert got[-1].domain == "light" and got[-1].data["entity_id"] == ["light.entre"]
    await _press(hass, call, 2)
    assert got[-1].domain == "script" and got[-1].data["variables"] == {"hvem": "anna"}

    # snooze: away now, back in 15 minutes
    calls.clear()
    more = [
        {"title": "Senere", "do": "snooze", "minutes": 15},
        {"title": "Skiftet", "do": "done", "days": 2},
        {
            "title": "Til",
            "do": "service",
            "service": "input_boolean.turn_on",
            "target": {"entity_id": "input_boolean.x"},
        },
    ]
    await hass.services.async_call(
        "hverdagsro",
        "send",
        {"kind": "custom", "title": "T", "message": "M", "tag": "c", "actions": more},
        blocking=True,
    )
    await hass.async_block_till_done()
    (call,) = _sent(calls)
    await _press(hass, call, 0)
    assert "c" in family.notifier.data["pending"]
    freezer.tick(timedelta(minutes=16))
    async_fire_time_changed(hass)
    await hass.async_block_till_done()
    again = _sent(calls)[-1]
    assert again.data["title"] == "T"
    await _press(hass, again, 2)
    assert got[-1].domain == "input_boolean"
    # done: not again for two days
    await hass.services.async_call(
        "hverdagsro",
        "send",
        {"kind": "custom", "title": "T", "message": "M", "tag": "d", "actions": more},
        blocking=True,
    )
    await hass.async_block_till_done()
    await _press(hass, _sent(calls)[-1], 1)
    result = await hass.services.async_call(
        "hverdagsro",
        "send",
        {"kind": "custom", "title": "T", "message": "M", "tag": "d"},
        blocking=True,
        return_response=True,
    )
    assert result == {"status": "rested"}
    # hverdagsro.clear
    await hass.services.async_call(
        "hverdagsro", "send", {"kind": "custom", "title": "T", "message": "M", "tag": "e"}, blocking=True
    )
    await hass.services.async_call("hverdagsro", "clear", {"tag": "e"}, blocking=True)
    await hass.async_block_till_done()
    assert [c.data["data"]["tag"] for c in calls if c.data.get("message") == "clear_notification"][-1] == "e"


async def test_the_morning_tells_only_what_is_different(hass: HomeAssistant, init_integration: MockConfigEntry) -> None:
    calls = await _phones(hass, init_integration)
    family = init_integration.runtime_data
    today = "2026-10-26"

    async def forecasts(call: ServiceCall) -> ServiceResponse:
        if call.data["type"] == "daily":
            return {
                "weather.home": {
                    "forecast": [{"condition": "cloudy", "temperature": 9, "templow": -1, "wind_speed": 50}]
                }
            }
        return {
            "weather.home": {"forecast": [{"datetime": f"{today}T13:00:00+00:00", "precipitation_probability": 80}]}
        }

    async def events(call: ServiceCall) -> ServiceResponse:
        return {
            "calendar.anna": {
                "events": [
                    {"start": f"{today}T18:30:00+01:00", "summary": "Tandlæge med Ida"},
                    {"start": today, "summary": "Hele dagen"},
                ]
            }
        }

    hass.services.async_register("weather", "get_forecasts", forecasts, supports_response=SupportsResponse.ONLY)
    hass.services.async_register("calendar", "get_events", events, supports_response=SupportsResponse.ONLY)
    hass.states.async_set("sensor.rest", today)
    hass.states.async_set("sensor.bil", "34", {"friendly_name": "Bilen", "unit_of_measurement": "%"})
    msg = {"cars": [{"entity": "sensor.bil", "name": "Bilen", "min": 50}]}
    settings = {
        **family.data["settings"],
        "weather": "weather.home",
        "waste": [{"entity": "sensor.rest", "name": "Restaffald"}],
        "msg": msg,
    }
    await family.async_save_section("settings", settings)
    members = [{**m, "calendar": "calendar.anna"} if m["id"] == "anna" else m for m in family.members]
    await family.async_save_section("family", members)
    await hass.services.async_call("hverdagsro", "send", {"kind": "morning"}, blocking=True)
    await hass.async_block_till_done()
    (call,) = _sent(calls)
    assert call.data["title"] == "God morgen"
    lines = call.data["message"].split("\n")
    assert lines[0].startswith("Skyet, -1–9°, regn fra kl. 14.00")
    assert lines[1:] == [
        "Kl. 18.30 Tandlæge med Ida",
        "Restaffald tømmes i dag",
        "Bilen 34 %",
    ]
    assert call.data["data"]["notification_icon"] == "mdi:weather-cloudy"
    # once a day
    result = await family.notifier.async_morning(family.member("anna"))
    assert result == {"status": "sent_today"}


async def test_swapping_a_pick_up(
    hass: HomeAssistant, init_integration: MockConfigEntry, freezer: FrozenDateTimeFactory, hass_admin_user: MockUser
) -> None:
    calls = await _phones(hass, init_integration, mads=True)
    family = init_integration.runtime_data
    await family.async_save_section("routines", {"pickups": {"ida": {"2": {"hent": {"who": "anna", "at": "15:00"}}}}})
    freezer.tick(timedelta(hours=14, minutes=1))  # Tuesday 07:01
    async_fire_time_changed(hass)
    await hass.async_block_till_done()
    (call,) = _sent(calls, "anna_phone")
    assert call.data["message"] == "Du henter Ida kl. 15:00"
    hass.bus.async_fire(
        "mobile_app_notification_action",
        {"action": call.data["data"]["actions"][0]["action"]},
        context=_ctx(hass_admin_user.id),
    )
    await hass.async_block_till_done()
    (ask,) = _sent(calls, "mads_phone")
    assert (
        ask.data["title"] == "Kan du tage den?" and ask.data["message"] == "Anna spørger, om du henter Ida kl. 15:00."
    )
    msg_id = ask.data["data"]["actions"][0]["action"].split("_")[1]
    assert await family.notifier.async_act(msg_id, 0, family.member("mads")) is True
    await hass.async_block_till_done()
    assert family.data["routines"]["weeks"]["2026-W44"]["ida"]["2"]["hent"]["who"] == "mads"
    assert _sent(calls, "anna_phone")[-1].data["message"] == "Mads henter Ida kl. 15:00."


def _ctx(user_id: str) -> Context:
    return Context(user_id=user_id)


async def test_open_doors_live_and_the_names_the_source_leaves_out(
    hass: HomeAssistant, init_integration: MockConfigEntry, freezer: FrozenDateTimeFactory
) -> None:
    calls = await _phones(hass, init_integration)
    family = init_integration.runtime_data
    hass.states.async_set("binary_sensor.terrace", "on", {"friendly_name": "Terrassedør", "device_class": "door"})
    result = await hass.services.async_call(
        "hverdagsro", "send", {"kind": "openings"}, blocking=True, return_response=True
    )
    await hass.async_block_till_done()
    assert result["status"] == "sent"
    (call,) = _sent(calls)
    assert call.data["data"]["live_update"] is True and call.data["data"]["chronometer"] is True
    freezer.tick(timedelta(minutes=6))
    async_fire_time_changed(hass)
    await hass.async_block_till_done()
    assert _sent(calls)[-1].data["message"] == "Terrassedør (6 min)."
    assert _sent(calls)[-1].data["data"]["push"] == {"interruption-level": "passive"}
    hass.states.async_set("binary_sensor.terrace", "off")
    await hass.async_block_till_done()
    assert "aabent" not in family.notifier.data["open"]
    # nothing open: nothing sent
    result = await hass.services.async_call(
        "hverdagsro", "send", {"kind": "openings"}, blocking=True, return_response=True
    )
    assert result == {"status": "solved"}

    # names from the entities, the room from the area
    area = ar.async_get(hass).async_create("Spisestue")
    er.async_get(hass).async_get_or_create("binary_sensor", "test", "motion", suggested_object_id="motion")
    er.async_get(hass).async_update_entity("binary_sensor.motion", area_id=area.id)
    hass.states.async_set("alarm_control_panel.g4s", "armed_night")
    hass.states.async_set("binary_sensor.front", "on", {"friendly_name": "Hoveddør"})
    hass.states.async_set("sensor.filter", "9")
    calls.clear()
    sends = [
        {"kind": "alarm_night", "data": {"entity": "binary_sensor.motion", "panel": "alarm_control_panel.g4s"}},
        {"kind": "door_away", "data": {"entity": "binary_sensor.front"}},
        {"kind": "alarm_triggered", "data": {"sensors": ["binary_sensor.front"], "phone": "112"}},
        {"kind": "filter", "data": {"sensor": "sensor.filter", "order": "https://example.com"}},
        {"kind": "last_left", "data": {"who": "Ida", "script": "script.gaa", "vacuum_vars": {"v": True}}},
    ]
    for send in sends:
        await hass.services.async_call("hverdagsro", "send", send, blocking=True)
    await hass.async_block_till_done()
    texts = [(c.data["title"], c.data["message"]) for c in _sent(calls)]
    assert ("Alarmen står på nat", "Der er bevægelse i spisestue, og alarmen står stadig på nat.") in texts
    assert ("Hoveddør åbnet", "Ingen er hjemme, og alarmen er fra.") in texts
    assert any(t == "Alarmen går!" and m.startswith("Hoveddør kl.") for t, m in texts)
    assert ("Filterskift", "Filteret skal skiftes om 9 dage.") in texts
    assert ("Huset er tomt", "Ida gik sidst, og alarmen er fra.") in texts
    critical = next(c for c in _sent(calls) if c.data["title"] == "Alarmen går!")
    assert critical.data["data"]["push"]["sound"]["critical"] == 1
    assert [a["title"] for a in critical.data["data"]["actions"]] == ["Se kamera", "Sluk alarmen", "Ring"]
    gone = next(c for c in _sent(calls) if c.data["title"] == "Huset er tomt")
    assert [a["title"] for a in gone.data["data"]["actions"]] == ["Kør Gå", "Gå + støvsug", "Nej"]


async def test_an_appliance_runs_live_and_says_when_it_is_done(
    hass: HomeAssistant, init_integration: MockConfigEntry
) -> None:
    calls = await _phones(hass, init_integration)
    family = init_integration.runtime_data
    hc = MockConfigEntry(domain="home_connect")
    hc.add_to_hass(hass)
    device = dr.async_get(hass).async_get_or_create(config_entry_id=hc.entry_id, identifiers={("home_connect", "dish")})
    registry = er.async_get(hass)
    for key, object_id in (
        ("operation_state", "opvask_operation_state"),
        ("program_finish_time", "opvask_finish_time"),
    ):
        registry.async_get_or_create(
            "sensor",
            "home_connect",
            f"dish-{key}",
            device_id=device.id,
            config_entry=hc,
            suggested_object_id=object_id,
            translation_key=key,
        )
    hass.states.async_set("sensor.opvask_operation_state", "ready")
    hass.states.async_set("sensor.opvask_finish_time", "2026-10-26T18:20:00+00:00")
    appliances = [{"id": "opvask", "entity": "sensor.opvask_operation_state", "name": "Opvasker", "kind": "dish"}]
    await family.async_save_section("appliances", appliances)
    await hass.async_block_till_done()
    hass.states.async_set("sensor.opvask_operation_state", "run")
    await hass.async_block_till_done()
    (run,) = _sent(calls)
    assert run.data["title"] == "Opvasker" and run.data["message"] == "Færdig kl. 19.20"
    assert run.data["data"]["live_update"] is True and run.data["data"]["notification_icon"] == "mdi:dishwasher"
    hass.states.async_set("sensor.opvask_operation_state", "finished")
    await hass.async_block_till_done()
    assert _sent(calls)[-1].data["title"] == "Opvasker er færdig"
    hass.states.async_set("sensor.opvask_operation_state", "ready")
    await hass.async_block_till_done()
    assert [c.data["data"]["tag"] for c in calls if c.data.get("message") == "clear_notification"] == [
        "appl-opvask",
        "appl-opvask-done",
    ]


async def test_nobody_answers_so_the_speakers_say_it(
    hass: HomeAssistant, init_integration: MockConfigEntry, freezer: FrozenDateTimeFactory
) -> None:
    await _phones(hass, init_integration)
    family = init_integration.runtime_data
    await family.async_save_section("settings", {**family.data["settings"], "msg": {"speakers": ["media_player.stue"]}})
    hass.states.async_set("cover.garage", "open")
    with patch.object(family.party, "async_announce", AsyncMock()) as announce:
        await hass.services.async_call(
            "hverdagsro", "send", {"kind": "garage_left", "data": {"covers": "cover.garage"}}, blocking=True
        )
        freezer.tick(timedelta(minutes=11))
        async_fire_time_changed(hass)
        await hass.async_block_till_done()
    announce.assert_awaited_once()
    assert announce.await_args.args[1] == ["media_player.stue"]
    assert family.notifier.data["log"][-1]["st"] == "sagt i højttalerne"


async def test_the_websocket_and_the_icons(
    hass: HomeAssistant,
    init_integration: MockConfigEntry,
    hass_ws_client: WebSocketGenerator,
    hass_client_no_auth: ClientSessionGenerator,
) -> None:
    calls = await _phones(hass, init_integration)
    family = init_integration.runtime_data
    ws = await hass_ws_client(hass)

    async def ask(n: int, **msg: Any) -> dict[str, Any]:
        await ws.send_json({"id": n, **msg})
        while True:
            answer: dict[str, Any] = await ws.receive_json()
            if answer.get("id") == n and answer.get("type") == "result":
                return answer

    result = await ask(1, type="hverdagsro/msgs/test", member="anna")
    assert result["success"] and result["result"]["status"] == "sent"
    assert _sent(calls)[-1].data["title"] == "Prøvebesked"
    result = await ask(2, type="hverdagsro/msgs/try", kind="night")
    assert result["result"] == {"status": "nothing"}
    result = await ask(3, type="hverdagsro/msgs/try", kind="morning")
    assert result["result"]["status"] == "sent"
    hass.states.async_set("cover.garage", "open")
    family.notifier.post("custom", title="Køkken", message="Tømt?", tag="k", actions=[{"t": "Ja", "do": "dismiss"}])
    msg_id = family.notifier.data["open"]["k"]["id"]
    result = await ask(4, type="hverdagsro/msgs/act", msg=msg_id, i=0)
    assert result["result"] == {"done": True} and "k" not in family.notifier.data["open"]
    result = await ask(5, type="hverdagsro/msgs/clearlog")
    assert result["success"] and family.notifier.data["log"] == []

    client = await hass_client_no_auth()
    resp = await client.get("/api/hverdagsro/msgicon/bin-2E9E55.png")
    assert resp.status == 200 and resp.headers["Content-Type"] == "image/png"
    assert (await resp.read())[:4] == b"\x89PNG"
    resp = await client.get("/api/hverdagsro/msgicon/battery-68-2E9E55.png")
    assert resp.status == 200
    resp = await client.get("/api/hverdagsro/msgicon/evil.png")
    assert resp.status == 404


async def test_only_machines_with_a_program_get_a_card(
    hass: HomeAssistant, init_integration: MockConfigEntry, freezer: FrozenDateTimeFactory
) -> None:
    calls = await _phones(hass, init_integration)
    family = init_integration.runtime_data
    hc = MockConfigEntry(domain="home_connect")
    hc.add_to_hass(hass)
    registry = er.async_get(hass)
    machines = {"vask": "washer", "plade": "hob", "kaffe": "coffee", "ovn": "oven"}
    for key in machines:
        device = dr.async_get(hass).async_get_or_create(
            config_entry_id=hc.entry_id, identifiers={("home_connect", key)}
        )
        for sensor in ("operation_state", "program_progress"):
            registry.async_get_or_create(
                "sensor",
                "home_connect",
                f"{key}-{sensor}",
                device_id=device.id,
                config_entry=hc,
                suggested_object_id=f"{key}_{sensor}",
                translation_key=sensor,
            )
        hass.states.async_set(f"sensor.{key}_operation_state", "ready")
    appliances = [
        {"id": k, "entity": f"sensor.{k}_operation_state", "name": k.title(), "kind": v} for k, v in machines.items()
    ]
    await family.async_save_section("appliances", appliances)
    await hass.async_block_till_done()
    hass.states.async_set("sensor.vask_program_progress", "5")
    for key in machines:
        hass.states.async_set(f"sensor.{key}_operation_state", "run")
    await hass.async_block_till_done()
    # the hob, the coffee machine and an oven without a timer get nothing
    (run,) = _sent(calls)
    assert run.data["title"] == "Vask"
    assert run.data["data"]["progress"] == 5 and "when" not in run.data["data"]
    # progress follows silently
    hass.states.async_set("sensor.vask_program_progress", "40")
    freezer.tick(timedelta(minutes=6))
    async_fire_time_changed(hass)
    await hass.async_block_till_done()
    assert _sent(calls)[-1].data["data"]["progress"] == 40
    assert _sent(calls)[-1].data["data"]["push"] == {"interruption-level": "passive"}
    # stopped mid-program: the card goes
    hass.states.async_set("sensor.vask_operation_state", "inactive")
    await hass.async_block_till_done()
    assert "appl-vask" not in family.notifier.data["open"]
    for key in ("plade", "kaffe", "ovn"):
        hass.states.async_set(f"sensor.{key}_operation_state", "finished")
    await hass.async_block_till_done()
    assert all("færdig" not in (c.data.get("title") or "") for c in _sent(calls))
