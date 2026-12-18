"""Room cleaning for iRobot robots (Home Assistant's roomba integration), 0.64.0; the app's map version in 0.64.1.

A Roomba with a map (i-, j- and s-series) cleans single rooms when it is started with the map's id and the rooms'
region ids: vacuum.send_command, command "start", params { pmap_id, regions: [{ region_id, type: "rid" }], ordered,
user_pmapv_id }. The robot only knows its rooms by number (their names live in iRobot's cloud), so Hverdagsro reads
the numbers from the robot's own state (its map, its schedules and the last start, e.g. a room started from the iRobot
app) and remembers each room number it has seen; the family links them to the rooms of Hverdagsro (settings.roomba).

The map version a room start must name is the one the iRobot app uses (user_pmapv_id in the app's own starts and in
the schedules), which can be older than the version the robot reports in pmaps: a start with the robot's newer
version is refused (error 224). So Hverdagsro keeps the version the app last used for each map, and each room's
passes as the app sent them. Zones (type "zid") are kept as "z" + their number.

Nothing here reaches iRobot's cloud. The robot's object is the integration's own (its runtime data); when an update
of the integration moves it, Hverdagsro shows no rooms rather than failing.
"""

from __future__ import annotations

import ast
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
PASS_KEYS = ("noAutoPasses", "twoPass", "vacHigh", "carpetBoost")
ID_RE = re.compile(r"^[A-Za-z0-9_-]{1,12}$")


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


def _as_cmd(cmd: Any) -> dict[str, Any] | None:
    """A command as a dict: a schedule keeps it as a Python dict written out (read as a literal, never run)."""
    if isinstance(cmd, dict):
        return cmd
    if isinstance(cmd, str) and len(cmd) < 20000:
        try:
            got = ast.literal_eval(cmd)
        except (ValueError, SyntaxError, TypeError, MemoryError, RecursionError):
            return None
        return got if isinstance(got, dict) else None
    return None


def _key(reg: dict[str, Any]) -> str | None:
    """A region's key: its number for a room, "z" + its number for a zone."""
    rid = reg.get("region_id")
    if rid in (None, ""):
        return None
    rid = str(rid)
    key = "z" + rid if reg.get("type") == "zid" else rid
    return key if ID_RE.match(key) else None


def _passes(params: Any) -> dict[str, bool]:
    if not isinstance(params, dict):
        return {}
    return {k: params[k] for k in PASS_KEYS if isinstance(params.get(k), bool)}


def _regions_full(cmd: Any) -> list[tuple[str, dict[str, bool]]]:
    """(key, passes) of each region in a command."""
    got = _as_cmd(cmd)
    if got is None:
        return [(rid, {}) for rid in REGION_RE.findall(cmd)] if isinstance(cmd, str) else []
    out = []
    for reg in got.get("regions") or []:
        if isinstance(reg, dict) and (key := _key(reg)):
            out.append((key, _passes(reg.get("params"))))
    return out


def _regions_in(cmd: Any) -> list[str]:
    """The region keys in a command (a dict, or the string a schedule keeps)."""
    return [key for key, _ in _regions_full(cmd)]


def _app_version(cmd: Any) -> tuple[str, str] | None:
    """(pmap id, map version) of a start the app or a schedule made, not Hverdagsro."""
    got = _as_cmd(cmd)
    if not got or got.get("initiator") == "localApp":
        return None
    pmap, ver = got.get("pmap_id"), got.get("user_pmapv_id")
    if isinstance(pmap, str) and isinstance(ver, str) and ID_RE.match(ver[:12]) and 0 < len(ver) <= 40:
        return pmap, ver
    return None


class RoombaRooms:
    """The room numbers each robot has shown, kept between restarts."""

    def __init__(self, hass: HomeAssistant, entry_id: str) -> None:
        self.hass = hass
        self._store: Store[dict[str, Any]] = Store(hass, 1, f"{STORE_KEY}.{entry_id}")
        self._ids: tuple[str, ...] = ()
        self.seen: dict[str, dict[str, dict[str, Any]]] = {}
        self.maps: dict[str, dict[str, str]] = {}  # entity → pmap id → the map version the app last used
        self._unsub: Any = None
        self._last: dict[str, Any] = {}

    async def async_load(self) -> None:
        data = await self._store.async_load() or {}
        seen = data.get("seen")
        self.seen = seen if isinstance(seen, dict) else {}
        maps = data.get("maps")
        self.maps = maps if isinstance(maps, dict) else {}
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
        app = _app_version(last)
        if app:
            self.maps.setdefault(entity_id, {})[app[0]] = app[1]
        regions = _regions_full(last)
        if not regions and not app:
            return
        mine = self.seen.setdefault(entity_id, {})
        now = int(time.time())
        for rid, passes in regions:
            row = mine.setdefault(rid, {"n": 0})
            row["n"] = int(row.get("n", 0)) + 1
            row["at"] = now
            row["alone"] = row.get("alone") or len(regions) == 1
            if app and passes:
                row["p"] = passes
        if len(mine) > MAX_SEEN:
            for rid in sorted(mine, key=lambda r: mine[r].get("at", 0))[: len(mine) - MAX_SEEN]:
                mine.pop(rid, None)
        self._store.async_delay_save(lambda: {"seen": self.seen, "maps": self.maps}, 5)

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
            known = dict(self.maps.get(entity_id) or {})
            for sch in rep.get("cleanSchedule2") or []:
                app = _app_version(sch.get("cmdStr") if isinstance(sch, dict) else None)
                if app:
                    known.setdefault(app[0], app[1])
            pmaps = []
            for item in rep.get("pmaps") or []:
                if isinstance(item, dict):
                    pmaps += [{"id": str(k), "v": known.get(str(k)) or str(v)} for k, v in item.items()]
            regions: dict[str, dict[str, Any]] = {}
            for rid, row in (self.seen.get(entity_id) or {}).items():
                regions[rid] = {
                    "id": rid,
                    "seen": row.get("at"),
                    "n": row.get("n", 0),
                    "alone": bool(row.get("alone")),
                    "zone": rid.startswith("z"),
                }
            for sch in rep.get("cleanSchedule2") or []:
                cmd = sch.get("cmdStr") if isinstance(sch, dict) else None
                for rid in _regions_in(cmd):
                    regions.setdefault(rid, {"id": rid, "n": 0, "zone": rid.startswith("z")})["schedule"] = True
                if isinstance(cmd, str) and not pmaps:
                    pm, pv = PMAP_RE.search(cmd), PMAPV_RE.search(cmd)
                    if pm:
                        pmaps.append({"id": pm.group(1), "v": pv.group(1) if pv else ""})
            for rid in _regions_in(rep.get("lastCommand") or {}):
                regions.setdefault(rid, {"id": rid, "n": 0, "zone": rid.startswith("z")})["last"] = True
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
        rows = self.seen.get(entity_id) or {}
        entry = self._vacuums().get(entity_id)
        rep = _reported(_robot_of(self.hass, entry)) if entry else {}
        default = _passes(rep)
        out = []
        for key in regions:
            zone = key.startswith("z") and key[1:].isdigit()
            reg: dict[str, Any] = {"region_id": key[1:] if zone else str(key), "type": "zid" if zone else "rid"}
            passes = (rows.get(key) or {}).get("p") or default
            if passes:
                reg["params"] = dict(passes)
            out.append(reg)
        params: dict[str, Any] = {"pmap_id": pmap["id"], "regions": out, "ordered": 1 if ordered else 0}
        if pmap.get("v"):
            params["user_pmapv_id"] = pmap["v"]
        _LOGGER.debug("Roomba: starting %s on %d room(s)", entity_id, len(regions))
        await self.hass.services.async_call(
            "vacuum", "send_command", {"entity_id": entity_id, "command": "start", "params": params}, blocking=True
        )


QUEUE_MAX = 20
IDLE_STATES = ("docked", "idle")
BUSY_STATES = ("cleaning", "returning", "paused")


class RobotQueue:
    """Rooms to clean when the robot's current trip is over (0.67.0, Roomba+ robots): the family picks them on the
    house map while it runs; when the robot is back in its dock, it is started on them (roomba_plus.clean_room)."""

    def __init__(self, hass: HomeAssistant, entry_id: str) -> None:
        self.hass = hass
        self._store: Store[dict[str, Any]] = Store(hass, 1, f"{STORE_KEY}.queue.{entry_id}")
        self.queue: dict[str, list[str]] = {}
        self._unsub: Any = None

    async def async_load(self) -> None:
        data = await self._store.async_load() or {}
        q = data.get("queue")
        self.queue = (
            {k: [str(n) for n in v][:QUEUE_MAX] for k, v in q.items() if isinstance(v, list)}
            if isinstance(q, dict)
            else {}
        )
        self._listen()

    def _listen(self) -> None:
        if self._unsub:
            self._unsub()
            self._unsub = None
        if self.queue:
            self._unsub = async_track_state_change_event(self.hass, list(self.queue), self._changed)

    @callback
    def async_unload(self) -> None:
        if self._unsub:
            self._unsub()
            self._unsub = None

    def _save(self) -> None:
        self._store.async_delay_save(lambda: {"queue": self.queue}, 1)

    def set(self, entity_id: str, rooms: list[str]) -> None:
        """Rooms for after this trip ([] clears)."""
        if rooms:
            self.queue[entity_id] = rooms[:QUEUE_MAX]
        else:
            self.queue.pop(entity_id, None)
        self._save()
        self._listen()
        state = self.hass.states.get(entity_id)
        # set while the robot is already home: start now
        if rooms and state is not None and state.state in IDLE_STATES:
            self.hass.async_create_task(self._start(entity_id))

    @callback
    def _changed(self, event: Event[EventStateChangedData]) -> None:
        old, new = event.data["old_state"], event.data["new_state"]
        if new is None or old is None or new.state not in IDLE_STATES or old.state not in BUSY_STATES:
            return
        self.hass.async_create_task(self._start(event.data["entity_id"]))

    async def _start(self, entity_id: str) -> None:
        rooms = self.queue.pop(entity_id, [])
        self._save()
        self._listen()
        if not rooms or not self.hass.services.has_service("roomba_plus", "clean_room"):
            return
        try:
            await self.hass.services.async_call(
                "roomba_plus",
                "clean_room",
                {"room_name": rooms, "ordered": True},
                target={"entity_id": entity_id},
                blocking=True,
            )
        except Exception:  # a robot that cannot start now is logged, not raised
            _LOGGER.warning("The robot vacuum could not start the rooms it had waiting")
