"""Tests for the scenes' looks (0.33.0): the lamps are read when a scene is activated, rebuilt from history, validated."""

from __future__ import annotations

from datetime import timedelta
from typing import Any
from unittest.mock import patch

from freezegun.api import FrozenDateTimeFactory
from homeassistant.core import HomeAssistant, State
from homeassistant.helpers import area_registry as ar, device_registry as dr, entity_registry as er
from homeassistant.util import dt as dt_util
from pytest_homeassistant_custom_component.common import MockConfigEntry, async_fire_time_changed

from custom_components.hverdagsro.diagnostics import async_get_config_entry_diagnostics
from custom_components.hverdagsro.looks import activated_at, lamp_look, last_activation, look_from_states
from custom_components.hverdagsro.validation import MAX_SCENE_LOOKS, validate_looks

WARM = {"color_mode": "color_temp", "color_temp_kelvin": 2200, "brightness": 255}
PINK = {"color_mode": "xy", "rgb_color": [255, 40, 120], "brightness": 64}


def _house(hass: HomeAssistant, entry: MockConfigEntry) -> None:
    """A living room in Home Assistant: a Hue room (group light) of two lamps, a lamp on a device in the room, an
    IKEA lamp outside the Hue room, the room's scenes, and a scene without an area."""
    areas = ar.async_get(hass)
    stue = areas.async_create("Stue")
    entities = er.async_get(hass)
    devices = dr.async_get(hass)
    device = devices.async_get_or_create(config_entry_id=entry.entry_id, identifiers={("hue", "pendel")})
    devices.async_update_device(device.id, area_id=stue.id)
    for unique_id, object_id, device_id in (
        ("kogle", "stue_kogle", None),
        ("ph32", "stue_ph32", None),
        ("pendel", "stue_pendel", device.id),
        ("group", "stue", None),
        ("ikea", "stue_ikea", None),
    ):
        entry_ = entities.async_get_or_create(
            "light", "hue", unique_id, suggested_object_id=object_id, device_id=device_id
        )
        if device_id is None:
            entities.async_update_entity(entry_.entity_id, area_id=stue.id)
    for object_id in ("stue_hygge", "stue_film", "stue_tv", "stue_lost"):
        entry_ = entities.async_get_or_create("scene", "hue", object_id, suggested_object_id=object_id)
        entities.async_update_entity(entry_.entity_id, area_id=stue.id)
    entities.async_get_or_create("scene", "homeassistant", "free", suggested_object_id="free")
    hass.states.async_set("light.stue_kogle", "on", {"friendly_name": "Kogle", **WARM})
    hass.states.async_set("light.stue_ph32", "on", {"friendly_name": "PH 3-2", **PINK})
    hass.states.async_set("light.stue_pendel", "off", {"friendly_name": "Pendel"})
    hass.states.async_set("light.stue_ikea", "unavailable", {"friendly_name": "IKEA"})
    hass.states.async_set(
        "light.stue", "on", {"friendly_name": "Stue", "is_hue_group": True, "lights": ["Kogle", "PH 3-2"]}
    )
    hass.states.async_set("scene.stue_hygge", "unknown", {"friendly_name": "Stue Hygge", "group_name": "Stue"})
    hass.states.async_set(
        "scene.stue_film", "unknown", {"friendly_name": "Film", "entity_id": ["light.stue_kogle", "media_player.tv"]}
    )
    hass.states.async_set("scene.stue_tv", "unknown", {"friendly_name": "Stue TV"})
    hass.states.async_set("scene.stue_lost", "unknown", {"friendly_name": "Gone", "group_name": "Nowhere"})
    hass.states.async_set("scene.free", "unknown", {"friendly_name": "Free", "entity_id": ["light.stue_kogle"]})
    hass.states.async_set("scene.hv_undo_stue", "unknown", {"entity_id": ["light.stue_kogle"]})


async def test_a_scene_names_its_lamps(hass: HomeAssistant, init_integration: MockConfigEntry) -> None:
    _house(hass, init_integration)
    looks = init_integration.runtime_data.looks
    # a Hue scene: the lamps of its Hue room, by name, not the IKEA lamp in the same area
    assert looks.members("scene.stue_hygge") == ["light.stue_kogle", "light.stue_ph32"]
    # a scene that lists its entities: the lamps among them
    assert looks.members("scene.stue_film") == ["light.stue_kogle"]
    # no group: the single lights of the area (the group light itself is not one)
    assert looks.members("scene.stue_tv") == [
        "light.stue_ikea",
        "light.stue_kogle",
        "light.stue_pendel",
        "light.stue_ph32",
    ]
    assert looks.members("scene.stue_lost") == looks.members("scene.stue_tv")
    # no area, Hverdagsro's own undo snapshot, not a scene
    assert looks.members("scene.free") == []
    assert looks.members("scene.hv_undo_stue") == []
    assert looks.members("light.stue_kogle") == []


async def test_activation_takes_the_picture(
    hass: HomeAssistant, init_integration: MockConfigEntry, freezer: FrozenDateTimeFactory
) -> None:
    _house(hass, init_integration)
    family = init_integration.runtime_data
    hass.states.async_set(
        "scene.stue_hygge", dt_util.utcnow().isoformat(), {"friendly_name": "Stue Hygge", "group_name": "Stue"}
    )
    await hass.async_block_till_done()
    assert "scene.stue_hygge" not in family.data["looks"]
    freezer.tick(timedelta(seconds=5))
    async_fire_time_changed(hass)
    await hass.async_block_till_done()
    look = family.data["looks"]["scene.stue_hygge"]
    assert look["L"] == {
        "light.stue_kogle": {"on": True, "bri": 100, "ct": 2200},
        "light.stue_ph32": {"on": True, "bri": 25, "rgb": [255, 40, 120]},
    }
    assert dt_util.parse_datetime(look["at"]) is not None
    assert family.panel_state(None)["looks"]["scene.stue_hygge"] == look
    diagnostics = await async_get_config_entry_diagnostics(hass, init_integration)
    assert diagnostics["scene_looks"] == 1

    # A restored state (an old activation after a restart) is not a new picture.
    hass.states.async_set(
        "scene.stue_tv", (dt_util.utcnow() - timedelta(days=2)).isoformat(), {"friendly_name": "Stue TV"}
    )
    hass.states.async_set("scene.free", dt_util.utcnow().isoformat(), {"entity_id": ["light.stue_kogle"]})
    freezer.tick(timedelta(seconds=5))
    async_fire_time_changed(hass)
    await hass.async_block_till_done()
    assert set(family.data["looks"]) == {"scene.stue_hygge"}


async def test_unload_cancels_a_picture(
    hass: HomeAssistant, init_integration: MockConfigEntry, freezer: FrozenDateTimeFactory
) -> None:
    _house(hass, init_integration)
    family = init_integration.runtime_data
    hass.states.async_set("scene.stue_film", dt_util.utcnow().isoformat(), {"entity_id": ["light.stue_kogle"]})
    await hass.async_block_till_done()
    assert family.looks._timers
    assert await hass.config_entries.async_unload(init_integration.entry_id)
    await hass.async_block_till_done()
    assert not family.looks._timers
    freezer.tick(timedelta(seconds=5))
    async_fire_time_changed(hass)
    await hass.async_block_till_done()
    assert "scene.stue_film" not in family.data["looks"]


async def test_rebuild_from_history(hass: HomeAssistant, init_integration: MockConfigEntry) -> None:
    _house(hass, init_integration)
    looks = init_integration.runtime_data.looks
    yesterday = dt_util.utcnow() - timedelta(days=1)
    asked: list[tuple[list[str], bool]] = []

    async def history(entity_ids: list[str], start: Any, end: Any, attributes: bool) -> dict[str, list[Any]]:
        asked.append((list(entity_ids), attributes))
        if not attributes:
            return {
                "scene.stue_hygge": [State("scene.stue_hygge", "unknown"), {"state": yesterday.isoformat()}],
                "scene.stue_tv": [State("scene.stue_tv", (dt_util.utcnow() - timedelta(days=90)).isoformat())],
                "scene.stue_lost": [State("scene.stue_lost", (dt_util.utcnow() - timedelta(days=2)).isoformat())],
            }
        if "light.stue_ikea" in entity_ids:
            # a recorder that keeps no light attributes: on, but how bright is unknown - not believed
            return {"light.stue_kogle": [State("light.stue_kogle", "on", {"friendly_name": "Kogle"})]}
        return {
            "light.stue_kogle": [State("light.stue_kogle", "on", PINK)],
            "light.stue_ph32": [{"state": "off", "attributes": {}}],
        }

    with patch.object(looks, "_async_history", side_effect=history):
        assert await looks.async_rebuild() == 1
    assert init_integration.runtime_data.data["looks"]["scene.stue_hygge"] == {
        "L": {"light.stue_kogle": {"on": True, "bri": 25, "rgb": [255, 40, 120]}, "light.stue_ph32": {"on": False}},
        "at": yesterday.isoformat(),
    }
    # the scenes once, then the lamps of the one scene activated inside the window
    assert asked[0][1] is False and "scene.free" not in asked[0][0]
    assert asked[1:] == [
        (["light.stue_kogle", "light.stue_ph32"], True),
        (["light.stue_ikea", "light.stue_kogle", "light.stue_pendel", "light.stue_ph32"], True),
    ]
    assert "scene.stue_lost" not in init_integration.runtime_data.data["looks"]
    # Seen scenes are not read again; without the recorder there is no history.
    with patch.object(looks, "_async_history", side_effect=history):
        assert await looks.async_rebuild() == 0
    assert await looks._async_history(["scene.stue_tv"], yesterday, dt_util.utcnow(), False) == {}
    assert looks._keep_days() == 10
    with patch.object(looks, "async_rebuild", side_effect=RuntimeError("no database")):
        await looks._async_started(hass)


async def test_too_many_looks(hass: HomeAssistant, init_integration: MockConfigEntry) -> None:
    looks = init_integration.runtime_data.looks
    start = dt_util.utcnow()
    for i in range(MAX_SCENE_LOOKS + 3):
        looks.put(f"scene.s{i}", {"light.a": {"on": False}}, start + timedelta(minutes=i))
    kept = init_integration.runtime_data.data["looks"]
    assert len(kept) == MAX_SCENE_LOOKS
    assert "scene.s0" not in kept and f"scene.s{MAX_SCENE_LOOKS + 2}" in kept


def test_lamp_look() -> None:
    assert lamp_look(None) is None
    assert lamp_look(State("light.a", "unavailable")) is None
    assert lamp_look(State("light.a", "weird")) is None
    assert lamp_look(State("switch.a", "on")) == {"on": True}
    assert lamp_look(State("light.a", "off", WARM)) == {"on": False}
    assert lamp_look(State("light.a", "on", {"brightness": 1, "color_temp_kelvin": 500})) == {"on": True, "bri": 1}
    assert lamp_look(State("light.a", "on", {"color_mode": "hs", "rgb_color": ["x", 1, 2]})) == {"on": True}
    many = {f"light.l{i}": State(f"light.l{i}", "off") for i in range(60)}
    assert len(look_from_states(many)) == 40
    assert activated_at("unknown") is None
    assert activated_at("not a time") is None
    since = dt_util.utcnow() - timedelta(days=1)
    assert last_activation([{"s": "unknown"}, State("scene.a", "2000-01-01T00:00:00+00:00")], since) is None


def test_validate_looks() -> None:
    at = "2026-10-26T16:00:00+00:00"
    good = {
        "L": {
            "light.a": {"on": True, "bri": 40, "ct": 2700},
            "switch.b": {"on": True},
            "light.c": {"on": False, "bri": 9},
        },
        "at": at,
    }
    value = {
        "scene.stue_hygge": good,
        "scene.rgb": {"L": {"light.a": {"on": True, "bri": 0, "rgb": [255, 0, 0], "ct": 2700}}, "at": at},
        "scene.bad_lamps": {
            "L": {"media_player.tv": {"on": True}, "light.x": {"on": "yes"}, "light.y": "on"},
            "at": at,
        },
        "scene.no_time": {"L": {"light.a": {"on": False}}, "at": "yesterday"},
        "scene.no_lamps": {"L": [], "at": at},
        "light.not_a_scene": good,
        "scene.not_a_dict": [],
    }
    clean = validate_looks(value)
    assert clean == {
        "scene.stue_hygge": {
            "L": {"light.a": {"on": True, "bri": 40, "ct": 2700}, "switch.b": {"on": True}, "light.c": {"on": False}},
            "at": at,
        },
        "scene.rgb": {"L": {"light.a": {"on": True, "rgb": [255, 0, 0]}}, "at": at},
    }
    assert validate_looks(None) == {}
    many = {
        f"scene.s{i:03d}": {"L": {"light.a": {"on": False}}, "at": f"2026-10-{1 + i % 28:02d}T00:{i % 60:02d}:00+00:00"}
        for i in range(MAX_SCENE_LOOKS + 10)
    }
    assert len(validate_looks(many)) == MAX_SCENE_LOOKS
