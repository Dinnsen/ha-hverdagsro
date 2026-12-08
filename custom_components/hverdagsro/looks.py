"""How the household's scenes look (0.33.0): Stemninger draws every scene as the room relit with that mood.

A Hue scene in Home Assistant names its group, not its lights or their colours, and other scenes only list their
entities. So Hverdagsro takes the picture itself: when a scene is activated (its state, the moment of activation,
changes - from the panel, a switch, the Hue app, an automation), it reads the scene's lamps a few seconds later and
keeps them as the scene's look: data["looks"][scene] = {"L": {lamp: {on, bri, ct | rgb}}, "at": activation}.
The first time it runs it rebuilds the looks of scenes that were activated inside the recorder's window from history
(only where the recorder kept the lights' brightness; otherwise the scene waits for its next activation).

A scene's lamps: the lights it lists (entity_id), else the lights of its Hue group (group_name, the group light's
"lights" by name), else the single lights of its area. Only scenes with an area (their own or their device's), the
ones a room shows, are kept; Hverdagsro's own undo snapshots never.
"""

from __future__ import annotations

from collections.abc import Iterable, Mapping
from contextlib import suppress
from datetime import datetime, timedelta
from functools import partial
import logging
from typing import TYPE_CHECKING, Any

from homeassistant.const import STATE_OFF, STATE_ON, STATE_UNAVAILABLE, STATE_UNKNOWN
from homeassistant.core import CALLBACK_TYPE, Event, EventStateChangedData, HomeAssistant, State, callback
from homeassistant.helpers import device_registry as dr, entity_registry as er
from homeassistant.helpers.event import TrackStates, async_call_later, async_track_state_change_filtered
from homeassistant.helpers.start import async_at_started
from homeassistant.util import dt as dt_util

from .validation import MAX_LOOK_LAMPS, MAX_SCENE_LOOKS

if TYPE_CHECKING:
    from .family import Family

_LOGGER = logging.getLogger(__name__)

# The lamps are read this long after the scene was activated (a Hue scene fades in over a second or two).
LOOK_DELAY = timedelta(seconds=4)
# A scene whose state (its last activation) is older than this when it changes was restored, not activated.
FRESH = timedelta(seconds=90)
# At most this many scenes are rebuilt from history at a start.
MAX_REBUILD = 80
# The recorder's window when it doesn't say (its default keep_days).
DEFAULT_KEEP_DAYS = 10
LAMP_DOMAINS = ("light", "switch")
COLOR_MODES = ("hs", "xy", "rgb", "rgbw", "rgbww")
UNDO_PREFIX = "scene.hv_undo_"
BAD = (STATE_UNKNOWN, STATE_UNAVAILABLE)


def lamp_look(state: State | None) -> dict[str, Any] | None:
    """One lamp as a scene leaves it: off, or on with brightness (%) and colour temperature (K) or colour (rgb)."""
    if state is None or state.state in BAD:
        return None
    if state.state == STATE_OFF:
        return {"on": False}
    if state.state != STATE_ON:
        return None
    look: dict[str, Any] = {"on": True}
    attrs = state.attributes
    brightness = attrs.get("brightness")
    if isinstance(brightness, (int, float)) and not isinstance(brightness, bool):
        look["bri"] = max(1, min(100, round(brightness / 255 * 100)))
    rgb = attrs.get("rgb_color")
    kelvin = attrs.get("color_temp_kelvin")
    if attrs.get("color_mode") in COLOR_MODES and isinstance(rgb, (list, tuple)) and len(rgb) == 3:
        with suppress(TypeError, ValueError):
            look["rgb"] = [max(0, min(255, int(v))) for v in rgb]
    elif isinstance(kelvin, (int, float)) and not isinstance(kelvin, bool) and 1000 <= kelvin <= 12000:
        look["ct"] = int(kelvin)
    return look


def look_from_states(states: Mapping[str, State | None]) -> dict[str, dict[str, Any]]:
    """The scene's lamps as they are now; lamps that don't answer are left out."""
    out: dict[str, dict[str, Any]] = {}
    for entity_id, state in states.items():
        look = lamp_look(state)
        if look is not None:
            out[entity_id] = look
        if len(out) >= MAX_LOOK_LAMPS:
            break
    return out


def complete(look: dict[str, dict[str, Any]]) -> bool:
    """A look from history is believed only when every light that is on has its brightness: a recorder that keeps no
    light attributes would otherwise draw every scene at full, warm light."""
    return bool(look) and all(not v["on"] or "bri" in v for lamp, v in look.items() if lamp.startswith("light."))


def activated_at(value: str) -> datetime | None:
    """A scene's state is the moment it was last activated."""
    if value in BAD:
        return None
    moment = dt_util.parse_datetime(value)
    return dt_util.as_utc(moment) if moment is not None else None


def _state_value(row: State | Mapping[str, Any]) -> str:
    if isinstance(row, State):
        return row.state
    return str(row.get("state", row.get("s", "")))


def last_activation(rows: Iterable[State | Mapping[str, Any]], since: datetime) -> datetime | None:
    """The latest activation in a scene's history that lies inside the window."""
    best: datetime | None = None
    for row in rows:
        moment = activated_at(_state_value(row))
        if moment is not None and moment >= since and (best is None or moment > best):
            best = moment
    return best


def _as_state(entity_id: str, rows: list[State | dict[str, Any]]) -> State | None:
    """The first row of a lamp's history (the state at the start of the period)."""
    for row in rows:
        if isinstance(row, State):
            return row
        value = row.get("state", row.get("s"))
        if isinstance(value, str):
            return State(entity_id, value, row.get("attributes") or row.get("a") or {})
    return None


class Looks:
    """Keeps the look of every scene a room shows."""

    def __init__(self, hass: HomeAssistant, family: Family) -> None:
        self.hass = hass
        self.family = family
        self._tracker: Any = None
        self._unsub_started: CALLBACK_TYPE | None = None
        self._timers: dict[str, CALLBACK_TYPE] = {}

    @callback
    def async_start(self) -> None:
        self._tracker = async_track_state_change_filtered(
            self.hass, TrackStates(False, set(), {"scene"}), self._on_scene
        )
        self._unsub_started = async_at_started(self.hass, self._async_started)

    @callback
    def async_stop(self) -> None:
        if self._tracker is not None:
            self._tracker.async_remove()
            self._tracker = None
        if self._unsub_started is not None:
            self._unsub_started()
            self._unsub_started = None
        for cancel in self._timers.values():
            cancel()
        self._timers.clear()

    @property
    def looks(self) -> dict[str, dict[str, Any]]:
        looks: dict[str, dict[str, Any]] = self.family.data.setdefault("looks", {})
        return looks

    # ------------------------------------------------------------------ which lamps a scene has

    def _area(self, entity_id: str) -> str | None:
        entry = er.async_get(self.hass).async_get(entity_id)
        if entry is None:
            return None
        if entry.area_id:
            return entry.area_id
        if entry.device_id:
            device = dr.async_get(self.hass).async_get(entry.device_id)
            if device is not None and device.area_id:
                return device.area_id
        return None

    def _area_lights(self, area_id: str) -> list[str]:
        """The single lights of an area (their own area or their device's), not the groups of them."""
        registry = er.async_get(self.hass)
        out: list[str] = []
        for entry in registry.entities.values():
            if entry.domain != "light" or entry.disabled_by is not None:
                continue
            if self._area(entry.entity_id) != area_id:
                continue
            state = self.hass.states.get(entry.entity_id)
            attrs = state.attributes if state is not None else {}
            if isinstance(attrs.get("entity_id"), (list, tuple)) or attrs.get("is_hue_group"):
                continue
            out.append(entry.entity_id)
        return sorted(out)

    def _hue_group(self, group_name: str, area_id: str | None) -> list[str]:
        """The lights of a Hue room or zone: its group light names them (by their names)."""
        group = next(
            (
                s
                for s in self.hass.states.async_all("light")
                if s.attributes.get("is_hue_group") and s.attributes.get("friendly_name") == group_name
            ),
            None,
        )
        if group is None:
            return []
        listed = group.attributes.get("entity_id")
        if isinstance(listed, (list, tuple)):
            return [e for e in listed if isinstance(e, str) and e.startswith("light.") and e != group.entity_id]
        names = group.attributes.get("lights")
        if not isinstance(names, (list, tuple)):
            return []
        wanted = {str(n) for n in names}
        found: dict[str, list[str]] = {}
        for state in self.hass.states.async_all("light"):
            name = state.attributes.get("friendly_name")
            if state.entity_id != group.entity_id and name in wanted and not state.attributes.get("is_hue_group"):
                found.setdefault(str(name), []).append(state.entity_id)
        out: list[str] = []
        for ids in found.values():
            # Two lamps with the same name: the one in the scene's area.
            same = [e for e in ids if area_id and self._area(e) == area_id]
            out.extend(same or ids[:1])
        return sorted(out)

    def members(self, entity_id: str) -> list[str]:
        """The lamps a scene sets; empty for a scene no room shows."""
        if not entity_id.startswith("scene.") or entity_id.startswith(UNDO_PREFIX):
            return []
        area_id = self._area(entity_id)
        if area_id is None:
            return []
        state = self.hass.states.get(entity_id)
        attrs = state.attributes if state is not None else {}
        listed = attrs.get("entity_id")
        if isinstance(listed, (list, tuple)):
            lamps = [e for e in listed if isinstance(e, str) and e.split(".")[0] in LAMP_DOMAINS]
            return lamps[:MAX_LOOK_LAMPS]
        group_name = attrs.get("group_name")
        if isinstance(group_name, str) and group_name:
            lamps = self._hue_group(group_name, area_id)
            if lamps:
                return lamps[:MAX_LOOK_LAMPS]
        return self._area_lights(area_id)[:MAX_LOOK_LAMPS]

    # ------------------------------------------------------------------ taking the picture

    @callback
    def _on_scene(self, event: Event[EventStateChangedData]) -> None:
        entity_id = event.data["entity_id"]
        new, old = event.data["new_state"], event.data["old_state"]
        if new is None or (old is not None and old.state == new.state):
            return
        moment = activated_at(new.state)
        if moment is None or abs(dt_util.utcnow() - moment) > FRESH:
            return
        if not self.members(entity_id):
            return
        if (cancel := self._timers.pop(entity_id, None)) is not None:
            cancel()
        self._timers[entity_id] = async_call_later(self.hass, LOOK_DELAY, partial(self._capture, entity_id, moment))

    @callback
    def _capture(self, entity_id: str, moment: datetime, _now: datetime) -> None:
        self._timers.pop(entity_id, None)
        lamps = look_from_states({lamp: self.hass.states.get(lamp) for lamp in self.members(entity_id)})
        if lamps:
            self.put(entity_id, lamps, moment)
            self.family.changed()

    def put(self, entity_id: str, lamps: dict[str, dict[str, Any]], moment: datetime) -> None:
        """Keep a scene's look; the oldest go when there are too many."""
        looks = self.looks
        looks[entity_id] = {"L": lamps, "at": dt_util.as_utc(moment).isoformat()}
        if len(looks) > MAX_SCENE_LOOKS:
            for old in sorted(looks, key=lambda k: str(looks[k].get("at", "")))[: len(looks) - MAX_SCENE_LOOKS]:
                looks.pop(old, None)

    # ------------------------------------------------------------------ from history, once at the start

    async def _async_started(self, _hass: HomeAssistant) -> None:
        try:
            await self.async_rebuild()
        except Exception:  # history is a nice-to-have: never fail the integration over it
            _LOGGER.debug("Hverdagsro could not read the scenes' looks from history", exc_info=True)

    def _keep_days(self) -> int:
        if "recorder" not in self.hass.config.components:
            # don't import the recorder (and SQLAlchemy) in the event loop when it isn't there
            return DEFAULT_KEEP_DAYS
        try:
            from homeassistant.components.recorder import get_instance

            return int(getattr(get_instance(self.hass), "keep_days", DEFAULT_KEEP_DAYS) or DEFAULT_KEEP_DAYS)
        except (ImportError, KeyError, AttributeError, TypeError, ValueError):
            return DEFAULT_KEEP_DAYS

    async def _async_history(
        self, entity_ids: list[str], start: datetime, end: datetime, attributes: bool
    ) -> dict[str, list[State | dict[str, Any]]]:
        """The recorder's states of some entities in a period (with the state at its start)."""
        if "recorder" not in self.hass.config.components:
            return {}
        from homeassistant.components.recorder import get_instance, history

        rows: dict[str, list[State | dict[str, Any]]] = await get_instance(self.hass).async_add_executor_job(
            partial(
                history.get_significant_states,
                self.hass,
                start,
                end,
                entity_ids,
                include_start_time_state=True,
                significant_changes_only=False,
                minimal_response=False,
                no_attributes=not attributes,
            )
        )
        return rows

    async def async_rebuild(self) -> int:
        """The looks of the scenes activated inside the recorder's window that Hverdagsro hasn't seen yet."""
        looks = self.looks
        todo: dict[str, list[str]] = {}
        for entity_id in sorted(self.hass.states.async_entity_ids("scene")):
            if entity_id in looks:
                continue
            if lamps := self.members(entity_id):
                todo[entity_id] = lamps
        if not todo:
            return 0
        now = dt_util.utcnow()
        since = now - timedelta(days=self._keep_days())
        scenes = await self._async_history(list(todo), since, now, False)
        found = 0
        for entity_id, lamps in list(todo.items())[:MAX_REBUILD]:
            moment = last_activation(scenes.get(entity_id, []), since)
            if moment is None:
                continue
            at = moment + LOOK_DELAY
            rows = await self._async_history(lamps, at, at + timedelta(seconds=1), True)
            if self._tracker is None:
                break  # unloaded while history was read
            if entity_id in looks:
                continue  # activated (and captured live) while history was read: the live picture is newer
            look = look_from_states({lamp: _as_state(lamp, rows.get(lamp, [])) for lamp in lamps})
            if complete(look):
                self.put(entity_id, look, moment)
                found += 1
        if found:
            self.family.changed()
        return found
