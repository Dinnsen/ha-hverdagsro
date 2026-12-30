"""Planned starts of appliances (Kør billigst, 0.32.0).

The panel plans a start at the cheapest time (hverdagsro/appliance/plan). Home Connect machines get their own delayed
start from the panel; this planner only looks after them (a plan is dropped when the machine leaves "delayed start" or
"run"). For the others, every minute: a plug plan switches the appliance's plug on at its start, a reminder plan sends
"Start {name} nu" to whoever planned it (or the parents, from a shared tablet). Plans are dropped when they end.
It also learns how long each programme takes on each machine (operation state run → finished) into data["appl_learn"],
which the panel prefers over its estimates.
"""

from __future__ import annotations

from datetime import datetime, timedelta
import logging
from typing import TYPE_CHECKING, Any

from homeassistant.const import STATE_HOME, STATE_UNAVAILABLE, STATE_UNKNOWN
from homeassistant.core import CALLBACK_TYPE, Event, EventStateChangedData, HomeAssistant, callback
from homeassistant.exceptions import HomeAssistantError
from homeassistant.helpers import entity_registry as er
from homeassistant.helpers.event import async_track_state_change_event, async_track_time_change
from homeassistant.util import dt as dt_util

from .const import ROLE_PARENT

if TYPE_CHECKING:
    from .family import Family
    from .messages import Notifier

_LOGGER = logging.getLogger(__name__)

# Home Connect's operation states while a planned programme is on its way.
ACTIVE_STATES = ("delayedstart", "run", "pause", "actionrequired")
# How long a Home Connect machine may take to say "delayed start" before the plan is given up.
HC_GRACE = timedelta(minutes=10)
# Learning a programme's length: runs shorter or longer than this are not believed.
LEARN_MIN, LEARN_MAX = 5, 600


class Planner:
    """Carries out the family's planned starts."""

    def __init__(self, hass: HomeAssistant, family: Family, notifier: Notifier | None = None) -> None:
        self.hass = hass
        self.family = family
        self.notifier = notifier
        self._unsub: CALLBACK_TYPE | None = None
        self._unsub_signal: CALLBACK_TYPE | None = None
        self._unsub_state: CALLBACK_TYPE | None = None
        # Learning: operation state entity → appliance id, and the runs going on (appliance id → start, programme).
        self._watched: dict[str, str] = {}
        self._runs: dict[str, tuple[datetime, str]] = {}

    @callback
    def async_start(self) -> None:
        self._unsub = async_track_time_change(self.hass, self._async_tick, second=0)
        self._unsub_signal = self.family.subscribe(self._async_watch)
        self._async_watch()

    @callback
    def async_stop(self) -> None:
        for unsub in (self._unsub, self._unsub_signal, self._unsub_state):
            if unsub is not None:
                unsub()
        self._unsub = self._unsub_signal = self._unsub_state = None
        self._watched = {}

    # ------------------------------------------------------------------ every minute

    async def _async_tick(self, now: datetime) -> None:
        await self.async_run(now)

    async def async_run(self, now: datetime | None = None) -> None:
        """Look at every plan once (also called by the tests)."""
        plans = self.family.plans
        if not plans:
            return
        now = dt_util.as_utc(now or dt_util.utcnow())
        changed = False
        for appliance_id, plan in list(plans.items()):
            start, end = dt_util.parse_datetime(plan["start"]), dt_util.parse_datetime(plan["end"])
            appliance = next((a for a in self.family.data["appliances"] if a["id"] == appliance_id), None)
            if start is None or end is None or appliance is None or end <= now:
                plans.pop(appliance_id, None)
                changed = True
                continue
            mode = plan.get("mode")
            if mode == "hc":
                changed |= self._watch_hc(appliance_id, appliance, plan, now)
            elif mode == "leave":
                # 0.90.0: Når I går: the robot vacuum starts once nobody is home, and the plan is done
                if not self._someone_home():
                    plans.pop(appliance_id, None)
                    changed = True
                    await self._async_vacuum(appliance, plan)
            elif start <= now and not plan.get("done"):
                plan["done"] = True
                changed = True
                if mode == "plug":
                    await self._async_plug_on(appliance)
                elif mode == "remind":
                    self._remind(appliance, plan)
        if changed:
            self.family.plans_changed()

    # ------------------------------------------------------------------ Home Connect

    def _watch_hc(self, appliance_id: str, appliance: dict[str, Any], plan: dict[str, Any], now: datetime) -> bool:
        """Keep a Home Connect plan while the machine waits or runs; drop it when it leaves those states."""
        entity_id = self._sibling(appliance["entity"], "sensor", ("operation_state",), "_operation_state")
        state = self.hass.states.get(entity_id) if entity_id else None
        if state is None or state.state in (STATE_UNKNOWN, STATE_UNAVAILABLE):
            return False
        value = state.state.lower()
        if value in ACTIVE_STATES:
            if not plan.get("seen"):
                plan["seen"] = True
                return True
            return False
        created = dt_util.parse_datetime(str(plan.get("created") or "")) or now
        if plan.get("seen") or now - dt_util.as_utc(created) > HC_GRACE:
            self.family.plans.pop(appliance_id, None)
            return True
        return False

    # ------------------------------------------------------------------ learning how long a programme takes

    @callback
    def _async_watch(self) -> None:
        """Follow the operation state of every appliance that has one (the family may add or remove appliances)."""
        wanted: dict[str, str] = {}
        for appliance in self.family.data["appliances"]:
            entity_id = self._sibling(
                str(appliance.get("entity") or ""), "sensor", ("operation_state",), "_operation_state"
            )
            if entity_id:
                wanted[entity_id] = appliance["id"]
        if wanted == self._watched:
            return
        if self._unsub_state is not None:
            self._unsub_state()
            self._unsub_state = None
        self._watched = wanted
        if wanted:
            self._unsub_state = async_track_state_change_event(self.hass, list(wanted), self._on_state)

    @callback
    def _on_state(self, event: Event[EventStateChangedData]) -> None:
        """A run from "run" to "finished" teaches Hverdagsro how long that programme takes on this machine."""
        appliance_id = self._watched.get(event.data["entity_id"])
        new, old = event.data["new_state"], event.data["old_state"]
        if appliance_id is None or new is None:
            return
        value, before = new.state.lower(), (old.state.lower() if old is not None else "")
        now = dt_util.utcnow()
        if value == "run" and before not in ("run", "pause", "actionrequired"):
            self._runs[appliance_id] = (now, self._program(event.data["entity_id"]))
        elif value == "finished" and appliance_id in self._runs:
            started, program = self._runs.pop(appliance_id)
            minutes = round((now - started).total_seconds() / 60)
            if program and LEARN_MIN <= minutes <= LEARN_MAX:
                self.learn(appliance_id, program, minutes)
        elif value in ("ready", "inactive", "aborting", "error"):
            self._runs.pop(appliance_id, None)

    def _program(self, operation_state: str) -> str:
        for keys, suffix in ((("active_program",), "_active_program"), (("selected_program",), "_selected_program")):
            entity_id = self._sibling(operation_state, "select", keys, suffix)
            state = self.hass.states.get(entity_id) if entity_id else None
            if state is not None and state.state not in (STATE_UNKNOWN, STATE_UNAVAILABLE, ""):
                return str(state.state)
        return ""

    @callback
    def learn(self, appliance_id: str, program: str, minutes: int) -> None:
        """Keep a running average (the last few runs weigh the most) of the programme's length."""
        learned = self.family.data.setdefault("appl_learn", {}).setdefault(appliance_id, {})
        current = learned.get(program[:120])
        if current:
            weight = min(int(current.get("n", 1)), 4)
            learned[program[:120]] = {
                "min": round((int(current["min"]) * weight + minutes) / (weight + 1)),
                "n": int(current.get("n", 1)) + 1,
            }
        else:
            learned[program[:120]] = {"min": minutes, "n": 1}
        self.family.changed()

    # ------------------------------------------------------------------ plug and reminder

    def _sibling(self, entity_id: str, domain: str, keys: tuple[str, ...], suffix: str) -> str | None:
        """An entity of the same device: by translation_key, else by the end of its entity id."""
        registry = er.async_get(self.hass)
        entry = registry.async_get(entity_id)
        if entry is None or entry.device_id is None:
            return None
        same = [
            e
            for e in er.async_entries_for_device(registry, entry.device_id)
            if e.domain == domain and (entry.platform is None or e.platform == entry.platform)
        ]
        hit = next((e for e in same if e.translation_key in keys), None) or next(
            (e for e in same if e.entity_id.endswith(suffix)), None
        )
        return hit.entity_id if hit else None

    def plug_of(self, appliance: dict[str, Any]) -> str | None:
        """The switch Hverdagsro turns on: the appliance itself, its power switch, or an outlet of its device.

        As startCapability in the panel (hv-cheap.js): never just the device's first switch, which could be a hob's
        child lock or a fridge's super mode."""
        entity_id = str(appliance.get("entity") or "")
        if entity_id.startswith("switch."):
            return entity_id
        power = self._sibling(entity_id, "switch", ("power", "power_state"), "_power") or self._sibling(
            entity_id, "switch", (), "_power_state"
        )
        if power:
            return power
        registry = er.async_get(self.hass)
        entry = registry.async_get(entity_id)
        if entry is None or entry.device_id is None:
            return None
        for other in er.async_entries_for_device(registry, entry.device_id):
            if other.domain != "switch" or (entry.platform is not None and other.platform != entry.platform):
                continue
            state = self.hass.states.get(other.entity_id)
            device_class = other.device_class or other.original_device_class
            if device_class == "outlet" or (state is not None and state.attributes.get("device_class") == "outlet"):
                return other.entity_id
        return None

    def _someone_home(self) -> bool:
        """Is anybody home? The people Home Assistant follows; without anybody to follow, always yes."""
        people = self.hass.states.async_all("person")
        if not people:
            return True
        return any(p.state == STATE_HOME for p in people)

    async def _async_vacuum(self, appliance: dict[str, Any], plan: dict[str, Any]) -> None:
        entity_id = str(appliance.get("entity") or "")
        if not entity_id.startswith("vacuum."):
            return
        program = str(plan.get("program") or "")
        try:
            if program.startswith("fav:") and self.hass.services.has_service("roomba_plus", "run_favorite"):
                await self.hass.services.async_call(
                    "roomba_plus", "run_favorite", {"entity_id": entity_id, "favorite_id": program[4:]}, blocking=True
                )
            else:
                await self.hass.services.async_call("vacuum", "start", {"entity_id": entity_id}, blocking=True)
        except HomeAssistantError as err:
            _LOGGER.warning("Hverdagsro could not start %s when you left: %s", entity_id, err)

    async def _async_plug_on(self, appliance: dict[str, Any]) -> None:
        plug = self.plug_of(appliance)
        if plug is None:
            _LOGGER.warning("Hverdagsro found no plug to switch on for %s", appliance.get("name") or appliance["id"])
            return
        try:
            await self.hass.services.async_call("switch", "turn_on", {"entity_id": plug}, blocking=True)
        except HomeAssistantError as err:
            _LOGGER.warning("Hverdagsro could not switch %s on: %s", plug, err)

    def _remind(self, appliance: dict[str, Any], plan: dict[str, Any]) -> None:
        if self.notifier is None:
            return
        name = appliance.get("name") or self._name(appliance["entity"])
        program = plan.get("label") or _pretty(plan.get("program") or "")
        message = f"Start {name} nu ({program})" if program else f"Start {name} nu"
        who = self.family.member(plan["by"]) if plan.get("by") else None
        members = (
            [who]
            if who is not None
            else [m for m in self.family.members if m["role"] == ROLE_PARENT and m.get("notify")]
        )
        for member in members:
            if self.notifier.wants(member, "appliance"):
                self.notifier.send(member, "Kør billigst", message, "appliance")

    def _name(self, entity_id: str) -> str:
        state = self.hass.states.get(entity_id)
        return str(state.attributes.get("friendly_name", entity_id)) if state else entity_id


def _pretty(key: str) -> str:
    """dishcare_dishwasher_program_eco_50 → Eco 50."""
    tail = key.split("_program_")[-1].replace("_", " ").strip()
    return tail[:1].upper() + tail[1:] if tail else ""
