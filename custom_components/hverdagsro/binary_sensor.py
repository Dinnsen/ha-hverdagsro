"""Binary sensors for Hverdagsro: snow on the ground (0.54), for the house front and anyone's own dashboards."""

from __future__ import annotations

from datetime import datetime, timedelta
from typing import Any

from homeassistant.components.binary_sensor import BinarySensorEntity
from homeassistant.const import STATE_ON
from homeassistant.core import Event, EventStateChangedData, HomeAssistant, State, callback
from homeassistant.helpers.device_registry import DeviceEntryType, DeviceInfo
from homeassistant.helpers.entity_platform import AddConfigEntryEntitiesCallback
from homeassistant.helpers.event import async_track_state_change_event, async_track_time_interval
from homeassistant.helpers.restore_state import RestoreEntity
from homeassistant.util import dt as dt_util

from . import snow as S
from .const import DOCS_URL, DOMAIN, MANUFACTURER
from .family import Family, HverdagsroConfigEntry

PARALLEL_UPDATES = 0
EVERY = timedelta(minutes=10)


async def async_setup_entry(
    hass: HomeAssistant, entry: HverdagsroConfigEntry, async_add_entities: AddConfigEntryEntitiesCallback
) -> None:
    async_add_entities([SnowSensor(entry.runtime_data)])


class SnowSensor(BinarySensorEntity, RestoreEntity):
    """On while snow lies outside, worked out from the household's weather (snow.py)."""

    _attr_has_entity_name = True
    _attr_should_poll = False
    _attr_translation_key = "snow"

    def __init__(self, family: Family) -> None:
        self.family = family
        entry_id = family.entry.entry_id
        self._attr_unique_id = f"{entry_id}_snow"
        self._attr_device_info = DeviceInfo(
            identifiers={(DOMAIN, f"{entry_id}_home")},
            name=MANUFACTURER,
            manufacturer=MANUFACTURER,
            model="Hjemmet",
            entry_type=DeviceEntryType.SERVICE,
            configuration_url=DOCS_URL,
        )
        self._snow = 0.0
        self._on = False
        self._at: datetime | None = None
        self._weather: str | None = None
        self._unsub_weather: Any = None

    @property
    def is_on(self) -> bool:
        return self._on

    @property
    def extra_state_attributes(self) -> dict[str, Any]:
        return {"snow_hours": round(self._snow / 60, 1), "weather": self._weather}

    def _weather_id(self) -> str | None:
        chosen = (self.family.data.get("settings") or {}).get("weather")
        if isinstance(chosen, str) and chosen and self.hass.states.get(chosen):
            return chosen
        ids = sorted(self.hass.states.async_entity_ids("weather"))
        return ids[0] if ids else None

    @staticmethod
    def _temp(state: State | None) -> float | None:
        value = state.attributes.get("temperature") if state else None
        if value is None:
            return None
        try:
            return float(value)
        except (TypeError, ValueError):
            return None

    @callback
    def _advance(self, state: State | None, now: datetime) -> None:
        """Count the weather that has been since the last time, then decide."""
        if self._at is not None and state is not None and state.state not in ("unavailable", "unknown"):
            minutes = (now - self._at).total_seconds() / 60
            self._snow = S.step(self._snow, state.state, self._temp(state), minutes)
        self._at = now
        self._on = S.lies(self._snow, self._on)

    async def async_added_to_hass(self) -> None:
        last = await self.async_get_last_state()
        if last is not None:
            try:
                self._snow = max(0.0, float(last.attributes.get("snow_hours", 0)) * 60)
            except (TypeError, ValueError):
                self._snow = 0.0
            self._on = last.state == STATE_ON
        self._at = dt_util.utcnow()
        self._follow()
        self.async_on_remove(async_track_time_interval(self.hass, self._tick, EVERY))
        self.async_on_remove(self.family.subscribe(self._follow))
        self.async_on_remove(self._stop_weather)

    @callback
    def _stop_weather(self) -> None:
        if self._unsub_weather:
            self._unsub_weather()
            self._unsub_weather = None

    @callback
    def _follow(self) -> None:
        """Follow the household's weather (it can be changed in the settings)."""
        weather = self._weather_id()
        if weather != self._weather or self._unsub_weather is None:
            self._stop_weather()
            self._weather = weather
            if weather:
                self._unsub_weather = async_track_state_change_event(self.hass, [weather], self._changed)
        self.async_write_ha_state()

    @callback
    def _changed(self, event: Event[EventStateChangedData]) -> None:
        # the weather up to now was the old one
        self._advance(event.data["old_state"], dt_util.utcnow())
        self.async_write_ha_state()

    @callback
    def _tick(self, now: datetime) -> None:
        if not self._weather:
            # the weather came after this sensor (Home Assistant starting)
            self._follow()
        self._advance(self.hass.states.get(self._weather) if self._weather else None, dt_util.utcnow())
        self.async_write_ha_state()
