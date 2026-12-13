"""Tests for snow on the ground (0.54): the counting and the binary sensor that follows the weather."""

from __future__ import annotations

from datetime import timedelta

from freezegun.api import FrozenDateTimeFactory
from homeassistant.core import HomeAssistant
from homeassistant.helpers import entity_registry as er
from pytest_homeassistant_custom_component.common import MockConfigEntry, async_fire_time_changed

from custom_components.hverdagsro import snow as S

from .conftest import ENTRY_ID


def test_snow_is_counted_and_melts() -> None:
    # it snows below freezing: an hour makes snow lie
    s = S.step(0, "snowy", -2, 50)
    assert s == 50 and not S.lies(s, False)
    s = S.step(s, "snowy", -2, 20)
    assert S.lies(s, False)
    # sleet counts half, rain on warm ground counts nothing
    assert S.step(0, "snowy-rainy", 0, 60) == 30
    assert S.step(0, "rainy", 5, 60) == 0
    # cold and dry: nothing changes
    assert S.step(120, "cloudy", -5, 600) == 120
    # above freezing it melts, faster when warmer and in rain
    assert S.step(120, "cloudy", 3, 60) == 120 - 60 * 2 * S.MELT
    assert S.step(120, "rainy", 3, 60) == 120 - 60 * 2 * S.MELT * 2
    # it lies until it has all melted
    assert S.lies(1, True) and not S.lies(0, True)
    # never below nothing, never more than two days of snowfall
    assert S.step(10, "sunny", 20, 600) == 0
    assert S.step(S.MAX, "snowy", -5, 600) == S.MAX
    # no temperature: falling snow settles, nothing melts
    assert S.step(0, "snowy", None, 60) == 60 and S.step(60, "sunny", None, 60) == 60


async def test_snow_sensor_follows_the_weather(
    hass: HomeAssistant, init_integration: MockConfigEntry, freezer: FrozenDateTimeFactory
) -> None:
    hass.states.async_set("weather.home", "snowy", {"temperature": -3})
    await hass.async_block_till_done()
    entity_id = er.async_get(hass).async_get_entity_id("binary_sensor", "hverdagsro", f"{ENTRY_ID}_snow")
    assert entity_id
    # the weather came after the sensor: it is found on the next tick
    for _ in range(9):
        freezer.tick(timedelta(minutes=10))
        async_fire_time_changed(hass)
        await hass.async_block_till_done()
    state = hass.states.get(entity_id)
    assert state.state == "on", state.attributes
    assert state.attributes["weather"] == "weather.home"
    # a warm, rainy day melts it
    hass.states.async_set("weather.home", "rainy", {"temperature": 8})
    await hass.async_block_till_done()
    for _ in range(12):
        freezer.tick(timedelta(minutes=10))
        async_fire_time_changed(hass)
        await hass.async_block_till_done()
    assert hass.states.get(entity_id).state == "off"
