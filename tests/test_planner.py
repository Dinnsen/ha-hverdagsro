"""Tests for the planned starts of appliances (Kør billigst, 0.32.0): plug, reminder, Home Connect and expiry."""

from __future__ import annotations

from datetime import timedelta

from freezegun.api import FrozenDateTimeFactory
from homeassistant.core import HomeAssistant, ServiceCall
from homeassistant.helpers import device_registry as dr, entity_registry as er
from homeassistant.util import dt as dt_util
from pytest_homeassistant_custom_component.common import MockConfigEntry, MockUser, async_fire_time_changed

APPLIANCES = [
    {"id": "vask", "entity": "switch.vaskemaskine_stik", "name": "Vaskemaskine", "kind": "washer", "start": "plug"},
    {"id": "tumbler", "entity": "sensor.tumbler", "name": "Tørretumbler", "kind": "dryer", "start": "remind"},
    {"id": "opvask", "entity": "sensor.opvask_operation_state", "name": "Opvasker", "kind": "dish"},
]


async def _setup(hass: HomeAssistant, init_integration: MockConfigEntry) -> tuple[list[ServiceCall], list[ServiceCall]]:
    switched: list[ServiceCall] = []
    phones: list[ServiceCall] = []

    async def switch(call: ServiceCall) -> None:
        switched.append(call)

    async def phone(call: ServiceCall) -> None:
        phones.append(call)

    hass.services.async_register("switch", "turn_on", switch)
    hass.services.async_register("notify", "anna_phone", phone)
    family = init_integration.runtime_data
    await family.async_save_section("appliances", APPLIANCES)
    members = [{**m, "notify": "notify.anna_phone"} if m["id"] == "anna" else m for m in family.members]
    await family.async_save_section("family", members)
    await hass.async_block_till_done()
    return switched, phones


async def test_plug_and_reminder_at_the_start_then_expiry(
    hass: HomeAssistant,
    init_integration: MockConfigEntry,
    freezer: FrozenDateTimeFactory,
    hass_admin_user: MockUser,
) -> None:
    switched, phones = await _setup(hass, init_integration)
    family = init_integration.runtime_data
    now = dt_util.utcnow()
    await family.async_plan(hass_admin_user, "vask", now + timedelta(minutes=2), now + timedelta(hours=2), mode="plug")
    await family.async_plan(
        hass_admin_user,
        "tumbler",
        now + timedelta(minutes=2),
        now + timedelta(hours=3),
        program="laundry_care_dryer_program_cotton",
        mode="remind",
    )
    assert family.plans["tumbler"]["by"] == "anna"

    # Before the start nothing happens.
    freezer.tick(timedelta(minutes=1))
    async_fire_time_changed(hass)
    await hass.async_block_till_done()
    assert switched == [] and phones == []

    # At the start: the plug is switched on, Anna gets "Start Tørretumbler nu (Cotton)", once.
    for _ in range(3):
        freezer.tick(timedelta(minutes=1))
        async_fire_time_changed(hass)
        await hass.async_block_till_done()
    assert [c.data["entity_id"] for c in switched] == ["switch.vaskemaskine_stik"]
    assert [c.data["message"] for c in phones] == ["Start Tørretumbler nu (Cotton)"]
    assert family.plans["vask"]["done"] is True

    # When a plan has ended it is dropped.
    freezer.tick(timedelta(hours=2))
    async_fire_time_changed(hass)
    await hass.async_block_till_done()
    assert "vask" not in family.plans
    assert "tumbler" in family.plans
    freezer.tick(timedelta(hours=1))
    async_fire_time_changed(hass)
    await hass.async_block_till_done()
    assert family.plans == {}


async def test_reminders_respect_the_message_settings(
    hass: HomeAssistant, init_integration: MockConfigEntry, hass_admin_user: MockUser
) -> None:
    _switched, phones = await _setup(hass, init_integration)
    family = init_integration.runtime_data
    await family.async_set_prefs(None, "anna", {"msg_off": ["appliance"]})
    now = dt_util.utcnow()
    await family.async_plan(hass_admin_user, "tumbler", now, now + timedelta(hours=1), mode="remind")
    await family.planner.async_run(now + timedelta(minutes=1))
    await hass.async_block_till_done()
    assert phones == []
    assert family.plans["tumbler"]["done"] is True


async def test_a_home_connect_plan_follows_the_machine(
    hass: HomeAssistant, init_integration: MockConfigEntry, hass_admin_user: MockUser
) -> None:
    await _setup(hass, init_integration)
    family = init_integration.runtime_data
    hc = MockConfigEntry(domain="home_connect")
    hc.add_to_hass(hass)
    device = dr.async_get(hass).async_get_or_create(config_entry_id=hc.entry_id, identifiers={("home_connect", "dish")})
    er.async_get(hass).async_get_or_create(
        "sensor",
        "home_connect",
        "dish-operation",
        device_id=device.id,
        config_entry=hc,
        suggested_object_id="opvask_operation_state",
        translation_key="operation_state",
    )
    hass.states.async_set("sensor.opvask_operation_state", "ready")
    now = dt_util.utcnow()
    await family.async_plan(hass_admin_user, "opvask", now + timedelta(hours=1), now + timedelta(hours=4), mode="hc")

    # Not yet "delayed start": kept for a while.
    await family.planner.async_run(now + timedelta(minutes=1))
    assert "opvask" in family.plans
    hass.states.async_set("sensor.opvask_operation_state", "delayedstart")
    await family.planner.async_run(now + timedelta(minutes=2))
    assert family.plans["opvask"]["seen"] is True
    hass.states.async_set("sensor.opvask_operation_state", "run")
    await family.planner.async_run(now + timedelta(hours=1, minutes=5))
    assert "opvask" in family.plans
    # Stopped on the machine: the plan goes.
    hass.states.async_set("sensor.opvask_operation_state", "ready")
    await family.planner.async_run(now + timedelta(hours=1, minutes=6))
    assert "opvask" not in family.plans

    # A machine that never takes the programme: given up after ten minutes.
    await family.async_plan(hass_admin_user, "opvask", now + timedelta(hours=1), now + timedelta(hours=4), mode="hc")
    created = dt_util.parse_datetime(family.plans["opvask"]["created"])
    assert created is not None
    await family.planner.async_run(created + timedelta(minutes=11))
    assert "opvask" not in family.plans


async def test_plans_survive_a_restart(
    hass: HomeAssistant, init_integration: MockConfigEntry, hass_admin_user: MockUser
) -> None:
    await _setup(hass, init_integration)
    family = init_integration.runtime_data
    now = dt_util.utcnow()
    await family.async_plan(hass_admin_user, "vask", now + timedelta(hours=1), now + timedelta(hours=2), mode="plug")
    await hass.config_entries.async_reload(init_integration.entry_id)
    await hass.async_block_till_done()
    assert init_integration.runtime_data.plans["vask"]["mode"] == "plug"


async def test_learning_how_long_a_programme_takes(
    hass: HomeAssistant, init_integration: MockConfigEntry, freezer: FrozenDateTimeFactory
) -> None:
    """Run → finished on a Home Connect machine: the minutes are kept per programme (an average of the last runs)."""
    await _setup(hass, init_integration)
    family = init_integration.runtime_data
    hc = MockConfigEntry(domain="home_connect")
    hc.add_to_hass(hass)
    device = dr.async_get(hass).async_get_or_create(config_entry_id=hc.entry_id, identifiers={("home_connect", "dish")})
    registry = er.async_get(hass)
    for key, object_id in (("operation_state", "opvask_operation_state"), ("active_program", "opvask_active_program")):
        registry.async_get_or_create(
            "sensor" if key == "operation_state" else "select",
            "home_connect",
            f"dish-{key}",
            device_id=device.id,
            config_entry=hc,
            suggested_object_id=object_id,
            translation_key=key,
        )
    hass.states.async_set("sensor.opvask_operation_state", "ready")
    # A new appliance list makes the planner follow the machine.
    await family.async_save_section("appliances", APPLIANCES)
    await hass.async_block_till_done()
    for minutes in (200, 220):
        hass.states.async_set("select.opvask_active_program", "dishcare_dishwasher_program_eco_50")
        hass.states.async_set("sensor.opvask_operation_state", "run")
        await hass.async_block_till_done()
        freezer.tick(timedelta(minutes=minutes))
        hass.states.async_set("sensor.opvask_operation_state", "finished")
        await hass.async_block_till_done()
        hass.states.async_set("sensor.opvask_operation_state", "ready")
        await hass.async_block_till_done()
    assert family.data["appl_learn"]["opvask"]["dishcare_dishwasher_program_eco_50"] == {"min": 210, "n": 2}
    # An aborted run teaches nothing.
    hass.states.async_set("sensor.opvask_operation_state", "run")
    await hass.async_block_till_done()
    freezer.tick(timedelta(minutes=30))
    hass.states.async_set("sensor.opvask_operation_state", "ready")
    hass.states.async_set("sensor.opvask_operation_state", "finished")
    await hass.async_block_till_done()
    assert family.data["appl_learn"]["opvask"]["dishcare_dishwasher_program_eco_50"]["n"] == 2


async def test_the_robot_vacuum_starts_when_the_last_one_leaves(
    hass: HomeAssistant, init_integration: MockConfigEntry, hass_admin_user: MockUser
) -> None:
    """0.90.0: Når I går: the robot vacuum starts once nobody is home (its favourite for the whole house), once."""
    started: list[ServiceCall] = []

    async def record(call: ServiceCall) -> None:
        started.append(call)

    hass.services.async_register("vacuum", "start", record)
    hass.services.async_register("roomba_plus", "run_favorite", record)
    family = init_integration.runtime_data
    robot = {"id": "robot", "entity": "vacuum.robot", "name": "Robot", "kind": "vacuum"}
    await family.async_save_section("appliances", [*APPLIANCES, robot])
    hass.states.async_set("vacuum.robot", "docked")
    hass.states.async_set("person.anna", "home")
    hass.states.async_set("person.bo", "not_home")
    now = dt_util.utcnow()
    await family.async_plan(hass_admin_user, "robot", now, now + timedelta(hours=24), program="fav:abc", mode="leave")
    planner = family.planner
    await planner.async_run(now + timedelta(minutes=1))
    assert started == [] and "robot" in family.plans
    for person in hass.states.async_all("person"):
        hass.states.async_set(person.entity_id, "not_home")
    await planner.async_run(now + timedelta(minutes=2))
    assert [(c.domain, c.service, c.data["favorite_id"]) for c in started] == [("roomba_plus", "run_favorite", "abc")]
    assert "robot" not in family.plans
    await planner.async_run(now + timedelta(minutes=3))
    assert len(started) == 1
    # without a favourite: the robot's own start
    await family.async_plan(hass_admin_user, "robot", now, now + timedelta(hours=24), mode="leave")
    await planner.async_run(now + timedelta(minutes=4))
    assert started[-1].domain == "vacuum" and started[-1].data["entity_id"] == "vacuum.robot"
