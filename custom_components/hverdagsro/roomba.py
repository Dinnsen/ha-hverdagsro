"""Room cleaning for iRobot robots (Home Assistant's roomba integration), 0.64.0.

A Roomba with a map (i-, j- and s-series) cleans single rooms when it is started with the map's id and the rooms'
region ids: vacuum.send_command, command "start", params { pmap_id, regions: [{ region_id, type: "rid" }], ordered,
user_pmapv_id }. The robot only knows its rooms by number (their names live in iRobot's cloud), so Hverdagsro reads
the numbers from the robot's own state (its map, its schedules and the last start, e.g. a room started from the iRobot
app) and remembers each room number it has seen; the family links them to the rooms of Hverdagsro (settings.roomba).

Nothing here reaches iRobot's cloud. The robot's object is the integration's own (its runtime data); when an update
of the integration moves it, Hverdagsro shows no rooms rather than failing.
"""

from __future__ import annotations

import logging
import re
import time
from typing import Any

from homeassistant.core import Event, HomeAssistant, callback
from homeassistant.helpers import entity_registry as er
from homeassistant.helpers.event import EventStateChangedData, async_track_state_change_event
from homeassistant.helpers.storage import Store

_LOGGER = logging.getLogger(__name__)

ROOMBA = "roomba"
STORE_KEY = "hverdagsro.roomba"  # + the entry id
# 'region_id': '12' in a schedule's command (written as a Python dict) or "region_id": "12" in JSON
REGION_RE = re.compile(r"""['"]region_id['"]\s*:\s*['"]?([A-Za-z0-9_-]{1,12})['"]?""")
PMAP_RE = re.compile(r"""['"]pmap_id['"]\s*:\s*['"]([A-Za-z0-9_-]{1,40})['"]""")
PMAPV_RE = re.compile(r"""['"]user_pmapv_id['"]\s*:\s*['"]([A-Za-z0-9_-]{1,40})['"]""")
MAX_SEEN = 60


def _robot_of(hass: HomeAssistant, entry: Any) -> Any:
    """The integration's robot object (it has master_state), wherever this version of the integration keeps it."""
    data = getattr(entry, "runtime_data", None)
    candidates: list[Any] = [data]
    if data is not None:
        candidates += [getattr(data, name, None) for name in ("roomba", "vacuum", "robot")]
    stored = hass.data.get(ROOMBA, {})
    if isinstance(stored, dict):
        got = stored.get(entry.entry_id)
        candidates.append(got)
        if isinstance(got, dict):
            candidates += list(got.values())
    for obj in candidates:
        if obj is not None and isinstance(getattr(obj, "master_state", None), dict):
            return obj
    return None


def _reported(robot: Any) -> dict[str, Any]:
    state = getattr(robot, "master_state", None) or {}
    rep = (state.get("state") or {}).get("reported") if isinstance(state, dict) else None
    return rep if isinstance(rep, dict) else {}


def _regions_in(cmd: Any) -> list[str]:
    """The region ids in a command (a dict, or the string a schedule keeps)."""
    if isinstance(cmd, dict):
        out = []
        for reg in cmd.get("regions") or []:
            if isinstance(reg, dict) and reg.get("region_id") not in (None, ""):
                out.append(str(reg["region_id"]))
        return out
    if isinstance(cmd, str):
        return REGION_RE.findall(cmd)
    return []


class RoombaRooms:
    """The room numbers each robot has shown, kept between restarts."""

    def __init__(self, hass: HomeAssistant, entry_id: str) -> None:
        self.hass = hass
        self._store: Store[dict[str, Any]] = Store(hass, 1, f"{STORE_KEY}.{entry_id}")
        self._ids: tuple[str, ...] = ()
        self.seen: dict[str, dict[str, dict[str, Any]]] = {}
        self._unsub: Any = None
        self._last: dict[str, Any] = {}

    async def async_load(self) -> None:
        data = await self._store.async_load() or {}
        seen = data.get("seen")
        self.seen = seen if isinstance(seen, dict) else {}
        self._listen()

    def _vacuums(self) -> dict[str, Any]:
        """vacuum entity id → its config entry, for every robot of the roomba integration."""
        reg = er.async_get(self.hass)
        out: dict[str, Any] = {}
        for entry in self.hass.config_entries.async_entries(ROOMBA):
            for ent in er.async_entries_for_config_entry(reg, entry.entry_id):
                if ent.domain == "vacuum":
                    out[ent.entity_id] = entry
        return out

    @callback
    def _listen(self) -> None:
        ids = tuple(sorted(self._vacuums()))
        if ids == self._ids and (self._unsub or not ids):
            for entity_id in ids:
                self._learn(entity_id)
            return
        self._ids = ids
        if self._unsub:
            self._unsub()
            self._unsub = None
        if ids:
            self._unsub = async_track_state_change_event(self.hass, list(ids), self._changed)
            for entity_id in ids:
                self._learn(entity_id)

    @callback
    def _changed(self, event: Event[EventStateChangedData]) -> None:
        self._learn(event.data["entity_id"])

    @callback
    def _learn(self, entity_id: str) -> None:
        """A start with rooms (from the app, a schedule or Hverdagsro): remember its room numbers."""
        entry = self._vacuums().get(entity_id)
        robot = _robot_of(self.hass, entry) if entry else None
        if robot is None:
            return
        last = _reported(robot).get("lastCommand") or {}
        if not isinstance(last, dict) or last == self._last.get(entity_id):
            return
        self._last[entity_id] = last
        regions = _regions_in(last)
        if not regions:
            return
        mine = self.seen.setdefault(entity_id, {})
        now = int(time.time())
        for rid in regions:
            row = mine.setdefault(rid, {"n": 0})
            row["n"] = int(row.get("n", 0)) + 1
            row["at"] = now
            row["alone"] = row.get("alone") or len(regions) == 1
        if len(mine) > MAX_SEEN:
            for rid in sorted(mine, key=lambda r: mine[r].get("at", 0))[: len(mine) - MAX_SEEN]:
                mine.pop(rid, None)
        self._store.async_delay_save(lambda: {"seen": self.seen}, 5)

    @callback
    def async_unload(self) -> None:
        if self._unsub:
            self._unsub()
            self._unsub = None

    def info(self) -> list[dict[str, Any]]:
        """Each robot: its map, and every room number it has shown (schedules, its last start, seen before)."""
        self._listen()
        out = []
        for entity_id, entry in self._vacuums().items():
            robot = _robot_of(self.hass, entry)
            rep = _reported(robot) if robot is not None else {}
            pmaps = []
            for item in rep.get("pmaps") or []:
                if isinstance(item, dict):
                    pmaps += [{"id": str(k), "v": str(v)} for k, v in item.items()]
            regions: dict[str, dict[str, Any]] = {}
            for rid, row in (self.seen.get(entity_id) or {}).items():
                regions[rid] = {"id": rid, "seen": row.get("at"), "n": row.get("n", 0), "alone": bool(row.get("alone"))}
            for sch in rep.get("cleanSchedule2") or []:
                cmd = sch.get("cmdStr") if isinstance(sch, dict) else None
                for rid in _regions_in(cmd):
                    regions.setdefault(rid, {"id": rid, "n": 0})["schedule"] = True
                if isinstance(cmd, str) and not pmaps:
                    pm, pv = PMAP_RE.search(cmd), PMAPV_RE.search(cmd)
                    if pm:
                        pmaps.append({"id": pm.group(1), "v": pv.group(1) if pv else ""})
            for rid in _regions_in(rep.get("lastCommand") or {}):
                regions.setdefault(rid, {"id": rid, "n": 0})["last"] = True
            out.append(
                {
                    "entity_id": entity_id,
                    "connected": robot is not None,
                    "rooms": bool(pmaps),
                    "pmaps": pmaps[:4],
                    "regions": sorted(regions.values(), key=lambda r: (len(r["id"]), r["id"])),
                }
            )
        return out

    async def async_clean(self, entity_id: str, regions: list[str], ordered: bool = True) -> None:
        """Start the robot on these rooms, in this order."""
        robot = next((r for r in self.info() if r["entity_id"] == entity_id), None)
        if robot is None or not robot["pmaps"]:
            raise ValueError("no_map")
        pmap = robot["pmaps"][0]
        params: dict[str, Any] = {
            "pmap_id": pmap["id"],
            "regions": [{"region_id": str(rid), "type": "rid"} for rid in regions],
            "ordered": 1 if ordered else 0,
        }
        if pmap.get("v"):
            params["user_pmapv_id"] = pmap["v"]
        _LOGGER.debug("Roomba: starting %s on %d room(s)", entity_id, len(regions))
        await self.hass.services.async_call(
            "vacuum", "send_command", {"entity_id": entity_id, "command": "start", "params": params}, blocking=True
        )
