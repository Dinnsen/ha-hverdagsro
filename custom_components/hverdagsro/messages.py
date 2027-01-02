"""Beskedcentralen (0.93.0, grown from "Beskeder til mig"): every message the house sends goes through here.

A source only says what happened: the family (the shop, missions, points …), the house itself (the waste, pick-ups,
appliances, the night, the morning) or an automation with ``hverdagsro.send`` (kind + facts). The kind's entry in the
catalogue (msgkinds.py) decides the rest, and this module carries it out:

* **who**: the parents, those at home, those awake, those out, or the ones named; never a kind a member turned off,
  never the one who did it themselves;
* **when**: each member's quiet hours (held until they end, or the phone leaves the charger, and then sent as one
  short message; stale or solved ones are dropped), a daily limit of three messages that are only good to know (the
  rest come as one in the evening), a delay that lets the house sort itself out first, a cool-down, and "not again
  for a week" after Skiftet;
* **how**: the level (passive, active, time-sensitive, critical), the icon (an MDI icon with its colour, or a picture
  that shows the state, drawn by msgicon.py), buttons that do the work, a camera picture, and Live Activities;
  iPhones get what they understand (no group, which turns the icon into Home Assistant's logo), Android its own;
* **after**: one tag per matter, updated instead of repeated and cleared on every phone when the matter is over
  (``until`` follows the entities), when a button is pressed, or by ``hverdagsro.clear``; a time-sensitive message
  nobody answers goes to the other parent and then to the speakers at home;
* **log**: everything sent, held, dropped, pressed and cleared (data["msgs"]["log"], the panel's Beskedlog), and the
  open house messages for the kitchen screen.

It also learns when each member goes to bed and gets up (their phone on and off the charger), which sets the time of
the evening message and gives each their own morning message when they get up.
"""

from __future__ import annotations

from datetime import date, datetime, timedelta
import logging
import secrets
from statistics import median
from typing import Any

from homeassistant.const import STATE_HOME, STATE_UNAVAILABLE, STATE_UNKNOWN
from homeassistant.core import CALLBACK_TYPE, Event, EventStateChangedData, HomeAssistant, callback
from homeassistant.exceptions import HomeAssistantError
from homeassistant.helpers import area_registry as ar, device_registry as dr, entity_registry as er
from homeassistant.helpers.event import async_track_state_change_event, async_track_time_change
from homeassistant.util import dt as dt_util, slugify

from . import msgkinds as K
from .const import ROLE_CHILD, ROLE_PARENT
from .family import Family, at_home
from .msgicon import icon_path
from .panel import PANEL_URL

# Each family kind's icon and colour on the phone, unless the member chose others (kept for the panel and tests).
LOOK: dict[str, tuple[str, str]] = {k: (v["icon"], v["color"]) for k, v in K.KINDS.items()}
DIGEST_MAX = 12
DIGEST_LINES = 4
LOG_MAX = 300
CAP_DEFAULT = 3
LEARN_KEEP = 21
ACTION_EVENT = "mobile_app_notification_action"
ACTION_PREFIX = "HV_"
REFRESH_LIVE = timedelta(minutes=5)
DEVICE_TTL = timedelta(hours=1)
OPEN_KEEP = timedelta(hours=12)
# What a phone's battery state says while it charges (iOS: Charging/Full, Android: charging/full).
CHARGING = ("charging", "full")

_LOGGER = logging.getLogger(__name__)


def _empty() -> dict[str, Any]:
    return {
        "open": {},  # tag → the message on the phones now
        "pending": {},  # tag → a message waiting for its time (delay, snooze)
        "held": {},  # member id → [message] held in the quiet hours
        "later": {},  # member id → [message] over the day's limit, sent as one in the evening
        "home": [],  # messages waiting for someone to come home
        "log": [],
        "count": {},  # member id → {date: messages only good to know}
        "done": {},  # tag → until when it is not sent again
        "cool": {},  # key → until when the kind rests
        "learn": {},  # member id → {"sleep": [minutes], "wake": [minutes]}
        "day": {},  # what happened today: {"date", "morning": [member ids], "night": bool}
    }


class Notifier:
    """Beskedcentralen: sends the house's messages (the name is kept from before 0.93.0)."""

    def __init__(self, hass: HomeAssistant, family: Family) -> None:
        self.hass = hass
        self.family = family
        self._unsubs: list[CALLBACK_TYPE] = []
        self._track: CALLBACK_TYPE | None = None
        self._tracked: tuple[str, ...] = ()
        self._devices: dict[str, dict[str, Any]] = {}
        self._devices_at: datetime | None = None
        self._live_at: datetime | None = None
        self._appl: dict[str, str] = {}
        self._misses: dict[str, int] = {}

    # ------------------------------------------------------------------ start and stop

    @property
    def data(self) -> dict[str, Any]:
        store = self.family.data.get("msgs")
        if not isinstance(store, dict):
            store = self.family.data["msgs"] = _empty()
        for key, value in _empty().items():
            store.setdefault(key, value)
        return store

    @property
    def held(self) -> dict[str, list[dict[str, Any]]]:
        held: dict[str, list[dict[str, Any]]] = self.data["held"]
        return held

    @callback
    def async_start(self) -> None:
        self.family.listeners.append(self._on_event)
        self._unsubs.append(async_track_time_change(self.hass, self._async_morning, hour=7, minute=0, second=0))
        self._unsubs.append(async_track_time_change(self.hass, self._async_evening, hour=19, minute=0, second=0))
        self._unsubs.append(async_track_time_change(self.hass, self._async_later, hour=20, minute=0, second=0))
        self._unsubs.append(async_track_time_change(self.hass, self._async_soon, second=0))
        self._unsubs.append(self.hass.bus.async_listen(ACTION_EVENT, self._on_action))
        self._unsubs.append(self.family.subscribe(self._retrack))
        self._retrack()

    @callback
    def async_stop(self) -> None:
        if self._on_event in self.family.listeners:
            self.family.listeners.remove(self._on_event)
        for unsub in self._unsubs:
            unsub()
        self._unsubs.clear()
        if self._track is not None:
            self._track()
            self._track = None

    @callback
    def _save(self) -> None:
        self.family.changed()

    @callback
    def retrack(self) -> None:
        """Follow the entities again (after the planner has started)."""
        self._retrack()

    # ------------------------------------------------------------------ the family's texts

    @property
    def t(self) -> K.Texts:
        # Danish, as the messages have always been, unless the family chose English
        lang = (self.family.data.get("settings") or {}).get("language", "auto")
        return K.Texts(english=lang == "en")

    @property
    def cfg(self) -> dict[str, Any]:
        return (self.family.data.get("settings") or {}).get("msg") or {}

    # ------------------------------------------------------------------ who gets what

    def _wants(self, member: dict[str, Any], kind: str) -> bool:
        return bool(member.get("notify")) and kind not in member.get("msg_off", [])

    def wants(self, member: dict[str, Any], kind: str) -> bool:
        """Whether a member gets messages of a kind (for the planner)."""
        return self._wants(member, kind)

    @callback
    def send(self, member: dict[str, Any], title: str, message: str, kind: str = "") -> None:
        """A message to a member, quiet hours and all (for the planner and the shared plans)."""
        self.post(kind or "custom", to=[member], title=title, message=message)

    def _parents(self, kind: str) -> list[dict[str, Any]]:
        return [m for m in self.family.members if m["role"] == ROLE_PARENT and self._wants(m, kind)]

    def _is_home(self, member: dict[str, Any]) -> bool:
        person = member.get("person")
        if not person:
            return True
        state = self.hass.states.get(person)
        return state is None or state.state in (STATE_HOME, STATE_UNKNOWN, STATE_UNAVAILABLE)

    @staticmethod
    def _quiet(member: dict[str, Any], local: datetime) -> bool:
        q = member.get("quiet") or {}
        if not q.get("on"):
            return False
        a, b, x = _minutes(q.get("from", "22:00")), _minutes(q.get("to", "07:00")), local.hour * 60 + local.minute
        return a <= x < b if a <= b else x >= a or x < b

    def _asleep(self, member: dict[str, Any], local: datetime) -> bool:
        """In the quiet hours, or at night with the phone on the charger."""
        if self._quiet(member, local):
            return True
        return (local.hour >= 21 or local.hour < 9) and self._charging(member)

    def _member_of(self, key: Any) -> dict[str, Any] | None:
        """A member by id, name, person entity or Home Assistant user id."""
        if isinstance(key, dict):
            return self.family.member(key.get("id", "")) if key.get("id") else None
        text = str(key or "").strip()
        if not text:
            return None
        found = self.family.member(text)
        if found is not None:
            return found
        for member in self.family.members:
            person = member.get("person")
            state = self.hass.states.get(person) if person else None
            if state is not None and state.attributes.get("user_id") == text:
                return member
        return None

    def _targets(self, kind: str, to: Any, data: dict[str, Any]) -> tuple[list[dict[str, Any]], bool]:
        """The members a message goes to, and whether it should wait for someone to come home."""
        spec = K.kind(kind)
        rule = to if to not in (None, "", []) else spec.get("to", "parents")
        parents = [m for m in self.family.members if m["role"] == ROLE_PARENT]
        wait = False
        if isinstance(rule, list):
            chosen = [m for m in (self._member_of(x) for x in rule) if m is not None]
        elif rule == "data":
            chosen = [m for m in (self._member_of(x) for x in _as_list(data.get("to"))) if m is not None]
            chosen = chosen or parents
        elif rule == "all":
            chosen = list(self.family.members)
        elif rule in ("home", "awake"):
            chosen = [m for m in parents if self._is_home(m)]
            if rule == "awake":
                local = dt_util.now()
                awake = [m for m in chosen if not self._asleep(m, local)]
                chosen = awake or chosen
            if not chosen:
                wait = bool(spec.get("until_home"))
                chosen = [] if wait else parents
        elif rule == "away":
            chosen = [m for m in parents if not self._is_home(m)] or parents
        else:
            chosen = parents
        skip = {m["id"] for m in (self._member_of(x) for x in _as_list(data.get("not"))) if m is not None}
        seen: set[str] = set()
        out = []
        for member in chosen:
            if member["id"] in seen or member["id"] in skip or not self._wants(member, kind):
                continue
            seen.add(member["id"])
            out.append(member)
        return out, wait

    # ------------------------------------------------------------------ phones

    def _phones(self) -> dict[str, dict[str, Any]]:
        """notify service → {os, device, battery, focus} for the phones in the Home Assistant app."""
        now = dt_util.utcnow()
        if self._devices_at is not None and now - self._devices_at < DEVICE_TTL:
            return self._devices
        devices: dict[str, dict[str, Any]] = {}
        dev_reg, ent_reg = dr.async_get(self.hass), er.async_get(self.hass)
        for entry in self.hass.config_entries.async_entries("mobile_app"):
            name = str(entry.data.get("device_name") or "")
            if not name:
                continue
            info: dict[str, Any] = {"os": str(entry.data.get("os_name") or "").lower(), "battery": None}
            device = dev_reg.async_get_device(identifiers={("mobile_app", str(entry.data.get("device_id") or ""))})
            if device is not None:
                for ent in er.async_entries_for_device(ent_reg, device.id):
                    uid = str(ent.unique_id or "")
                    if ent.domain == "sensor" and uid.endswith("battery_state"):
                        info["battery"] = ent.entity_id
            devices[f"mobile_app_{slugify(name)}"] = info
        self._devices, self._devices_at = devices, now
        return devices

    def _phone(self, service: str) -> dict[str, Any]:
        found = self._phones().get(service)
        if found is None and self._misses.get(service, 0) < 2:
            # a phone added since the last look: look again (twice at most, then on the hour)
            self._misses[service] = self._misses.get(service, 0) + 1
            self._devices_at = None
            found = self._phones().get(service)
        return found or {"os": "", "battery": None}

    def _services(self, member: dict[str, Any]) -> list[str]:
        out = []
        for notify in [member.get("notify"), *(member.get("notify_more") or [])]:
            if str(notify or "").startswith("notify."):
                out.append(str(notify).split(".", 1)[1])
        return out

    def _charging(self, member: dict[str, Any]) -> bool:
        for service in self._services(member):
            battery = self._phone(service).get("battery")
            state = self.hass.states.get(battery) if battery else None
            if state is not None and state.state.lower().replace(" ", "_") in CHARGING:
                return True
        return False

    # ------------------------------------------------------------------ posting a message

    @callback
    def post(
        self,
        kind: str,
        *,
        to: Any = None,
        data: dict[str, Any] | None = None,
        title: str | None = None,
        message: str | None = None,
        level: str | None = None,
        tag: str | None = None,
        icon: str | None = None,
        color: str | None = None,
        image: str | None = None,
        camera: str | None = None,
        actions: list[dict[str, Any]] | None = None,
        delay: float | None = None,
        escalate: float | None = None,
        until: dict[str, Any] | None = None,
        url: str | None = None,
        live: dict[str, Any] | None = None,
    ) -> dict[str, Any]:
        """A message from a source. Returns what became of it (for hverdagsro.send's response and the tests)."""
        spec = K.kind(kind)
        facts = dict(data or {})
        if title is not None:
            facts["title"] = title
        if message is not None:
            facts["message"] = message
        now = dt_util.utcnow()
        to, live = self._prepare(kind, facts, to, live)
        if facts.get("_solved"):
            return {"status": "solved"}
        tag = tag or spec.get("tag") or ""
        tag = str(tag).format(**{k: v for k, v in facts.items() if isinstance(v, str | int)}) if "{" in tag else tag
        # Not again for a while (Skiftet, a cool-down).
        done_until = self.data["done"].get(tag) if tag else None
        if done_until and now < (dt_util.parse_datetime(done_until) or now):
            return {"status": "rested"}
        cool_key = f"{kind}:{facts.get('camera') or facts.get('sensor') or tag}"
        cool_until = self.data["cool"].get(cool_key)
        if spec.get("cool") and cool_until and now < (dt_util.parse_datetime(cool_until) or now):
            return {"status": "rested"}
        # The camera: only when the alarm is on away; otherwise just in the log.
        if kind == "camera" and not facts.get("always") and not self._alarm_away():
            self._log(kind, K.title_of(kind, self.t, facts), K.body_of(kind, self.t, facts), [], "kun-log")
            return {"status": "logged"}
        msg = self._make(kind, facts, tag, level, icon, color, image, camera, actions, escalate, until, url, live)
        if spec.get("cool"):
            self.data["cool"][cool_key] = (now + timedelta(minutes=float(spec["cool"]))).isoformat()
        if msg["until"] and self._solved(msg["until"]):
            return {"status": "solved"}
        wait = float(delay if delay is not None else spec.get("delay") or 0)
        if wait > 0:
            msg["due"] = (now + timedelta(minutes=wait)).isoformat()
            self.data["pending"][msg["tag"]] = {**msg, "to_rule": to}
            self._log(kind, msg["title"], msg["message"], [], "venter")
            self._retrack()
            self._save()
            return {"status": "waiting", "tag": msg["tag"]}
        return self._dispatch(msg, to)

    def _prepare(
        self, kind: str, facts: dict[str, Any], to: Any, live: dict[str, Any] | None
    ) -> tuple[Any, dict[str, Any] | None]:
        """Fill in what a source may leave out: names, times, who, the open ones now."""
        now = dt_util.utcnow()
        names = facts.get("names") if isinstance(facts.get("names"), dict) else None
        if kind in ("garage_left", "alarm_triggered", "alarm_armed", "door_away", "garage_nobody"):
            facts.setdefault("at", dt_util.now().isoformat())
        if kind == "openings":
            sensors = _as_list(facts.get("sensors")) or self.openings()
            facts["sensors"] = sensors
            rows = self._open_now(sensors)
            if not rows:
                facts["_solved"] = True
                return to, live
            facts["open"] = [(self._name(e, names), (now - since).total_seconds() / 60) for e, since in rows]
            live = {"chronometer": True, "when": int(rows[0][1].timestamp()), "when_relative": False}
        elif kind == "garage_left":
            covers = _as_list(facts.get("covers")) or [e for e in self.openings() if e.startswith("cover.")]
            covers = [c for c in covers if _state(self.hass, c) in ("open", "opening")]
            if not covers:
                facts["_solved"] = True
                return to, live
            facts["covers"] = covers
            if not isinstance(facts.get("names"), list):
                facts["names"] = [self._name(c, names) for c in covers]
            facts["named"] = len(covers) == 1
        elif kind in ("alarm_armed", "alarm_triggered", "last_left"):
            who = self._member_of(facts.get("user")) or self._member_of(facts.get("who"))
            if kind == "alarm_armed":
                if who is not None:
                    facts["who"] = who["name"]
                    facts["not"] = [*_as_list(facts.get("not")), who["id"]]
                elif facts.get("by") and not facts.get("who"):
                    facts["who"] = str(facts["by"])
            elif kind == "last_left":
                if who is not None:
                    facts["who"] = who["name"]
                    if who.get("notify") and to in (None, "", []):
                        to, facts["you"] = [who], True
                if to in (None, "", []):
                    to = "away"
            if kind == "alarm_triggered" and facts.get("sensors") and not facts.get("sensor"):
                facts["sensor"] = self.t.listing([self._name(e, names) for e in _as_list(facts["sensors"])], 2)
        elif kind == "door_away" and facts.get("entity") and not facts.get("sensor"):
            facts["sensor"] = self._name(str(facts["entity"]), names)
        elif kind == "camera" and facts.get("camera_entity") and not facts.get("camera"):
            facts["camera"] = self._name(str(facts["camera_entity"]), names)
        elif kind == "alarm_night" and facts.get("entity") and not facts.get("room"):
            facts["room"] = self._area(str(facts["entity"]))
        elif kind == "filter" and facts.get("sensor") and facts.get("days") is None:
            facts["days"] = _state(self.hass, str(facts["sensor"]))
        return to, live

    def _area(self, entity_id: str) -> str | None:
        entry = er.async_get(self.hass).async_get(entity_id)
        if entry is None:
            return None
        area_id = entry.area_id
        if area_id is None and entry.device_id:
            device = dr.async_get(self.hass).async_get(entry.device_id)
            area_id = device.area_id if device else None
        area = ar.async_get(self.hass).async_get_area(area_id) if area_id else None
        return area.name.lower() if area else None

    def _make(
        self,
        kind: str,
        facts: dict[str, Any],
        tag: str,
        level: str | None,
        icon: str | None,
        color: str | None,
        image: str | None,
        camera: str | None,
        actions: list[dict[str, Any]] | None,
        escalate: float | None,
        until: dict[str, Any] | None,
        url: str | None,
        live: dict[str, Any] | None,
    ) -> dict[str, Any]:
        spec, t = K.kind(kind), self.t
        msg_id = secrets.token_hex(4)
        icon = icon or facts.get("icon") or spec["icon"]
        color = color or facts.get("color") or spec["color"]
        state_icon = None
        if spec.get("state_icon"):
            state_icon = icon_path(spec["state_icon"], color, facts.get("value"))
        return {
            "id": msg_id,
            "kind": kind,
            "tag": tag or f"hv-{msg_id}",
            "title": K.title_of(kind, t, facts),
            "message": K.body_of(kind, t, facts),
            "level": level if level in K.LEVELS else spec["level"],
            "icon": icon,
            "color": color,
            "icon_url": facts.get("icon_url") or state_icon,
            "image": image or facts.get("image"),
            "camera": camera or facts.get("camera_entity"),
            "url": url or spec.get("url"),
            "actions": self._actions(kind, facts, actions),
            "facts": {k: v for k, v in facts.items() if k in FACT_KEYS},
            "until": until or self._until(kind, facts),
            "escalate": escalate if escalate is not None else spec.get("escalate"),
            "live": live if live is not None else ({} if spec.get("live") else None),
            "house": bool(spec.get("house")),
            "at": dt_util.utcnow().isoformat(),
        }

    def _actions(self, kind: str, facts: dict[str, Any], given: list[dict[str, Any]] | None) -> list[dict[str, Any]]:
        if given is not None:
            return [dict(a) for a in given[:3]]
        out = [dict(a) for a in K.kind(kind).get("actions") or []]
        if kind in ("night", "last_left"):
            out = self._house_actions(kind, facts)
        if kind == "alarm_triggered" and facts.get("phone"):
            out.append(
                {"t": "Ring {name}", "do": "url", "uri": f"tel:{facts['phone']}", "name": facts.get("phone_name") or ""}
            )
        if kind == "camera" and not facts.get("lights"):
            out = [a for a in out if a["do"] != "lights"]
        if kind == "appliance_done" and facts.get("empty") is False:
            out = [{"t": "OK", "do": "dismiss"}]
        if kind == "filter" and facts.get("order"):
            out.append({"t": "Bestil", "do": "url", "uri": str(facts["order"])})
        return out[:3]

    def _house_actions(self, kind: str, facts: dict[str, Any]) -> list[dict[str, Any]]:
        if kind == "last_left":
            out = []
            if facts.get("script"):
                out.append({"t": "Kør Gå", "do": "script", "entity": facts["script"], "data": facts.get("vars") or {}})
                if facts.get("vacuum_vars"):
                    out.append(
                        {"t": "Gå + støvsug", "do": "script", "entity": facts["script"], "data": facts["vacuum_vars"]}
                    )
            elif facts.get("panel") or self._alarm():
                out.append({"t": "Slå alarmen til", "do": "alarm", "mode": "arm_away", "auth": True})
            out.append({"t": "Nej", "do": "dismiss"})
            return out
        # night
        if facts.get("empty"):
            return [
                {"t": "Slå alarmen til", "do": "alarm", "mode": "arm_away", "auth": True},
                {"t": "Nej", "do": "done", "hours": 12},
            ]
        script = (self.cfg.get("night") or {}).get("script")
        first = (
            {"t": "Kør Nat-rutine", "do": "script", "entity": script}
            if script
            else {"t": "Slå nat til", "do": "alarm", "mode": "arm_night"}
        )
        return [first, {"t": "Om 1 time", "do": "snooze", "min": 60}, {"t": "Nej", "do": "done", "hours": 12}]

    def _until(self, kind: str, facts: dict[str, Any]) -> dict[str, Any] | None:
        panel = facts.get("panel") or self._alarm()
        if kind == "garage_left" and facts.get("covers"):
            return {"entity": _as_list(facts["covers"]), "state": ["closed"]}
        if kind == "openings" and facts.get("sensors"):
            return {"entity": _as_list(facts["sensors"]), "state": ["off"]}
        if kind == "alarm_night" and panel:
            return {"entity": [panel], "state": ["armed_night"], "not": True}
        if kind == "alarm_triggered" and panel:
            return {"entity": [panel], "state": ["triggered", "pending"], "not": True}
        if kind in ("night", "last_left", "door_away") and panel:
            return {"entity": [panel], "state": ["disarmed"], "not": True}
        return None

    # ------------------------------------------------------------------ who, when and how

    @callback
    def _dispatch(self, msg: dict[str, Any], to: Any) -> dict[str, Any]:
        kind, spec = msg["kind"], K.kind(msg["kind"])
        members, wait = self._targets(kind, to, msg["facts"])
        if wait:
            self.data["home"] = [m for m in self.data["home"] if m["tag"] != msg["tag"]] + [msg]
            self._log(kind, msg["title"], msg["message"], [], "venter på hjemkomst")
            self._save()
            return {"status": "waiting_home", "tag": msg["tag"]}
        if not members:
            self._log(kind, msg["title"], msg["message"], [], "ingen modtager")
            self._save()
            return {"status": "nobody"}
        local = dt_util.now()
        sent, held = [], []
        for member in members:
            rule = (member.get("msg_rules") or {}).get(kind) or {}
            through = rule.get("through", spec.get("quiet") == "through" or msg["level"] == "critical")
            if self._quiet(member, local) and not through:
                if spec.get("quiet") == "drop" or (member.get("quiet") or {}).get("after", "digest") == "drop":
                    continue
                self.held.setdefault(member["id"], []).append(self._brief(msg))
                held.append(member)
                continue
            if spec.get("cap") and msg["level"] == "passive" and self._over_cap(member, local.date()):
                self.data["later"].setdefault(member["id"], []).append(self._brief(msg))
                held.append(member)
                continue
            self._deliver(member, msg)
            sent.append(member)
        if sent:
            old = self.data["open"].get(msg["tag"])
            if old is not None and old.get("id") != msg["id"]:
                # the same matter again: the phones that had it and do not get it now are cleared
                for member_id, services in (old.get("sent") or {}).items():
                    if member_id not in msg["sent"]:
                        self._clear_on(services, old["tag"])
            self.data["open"][msg["tag"]] = msg
            if msg.get("escalate"):
                msg["esc_at"] = (dt_util.utcnow() + timedelta(minutes=float(msg["escalate"]))).isoformat()
                msg["esc_step"] = 0
            self._retrack()
        if sent:
            self._log(kind, msg["title"], msg["message"], [m["name"] for m in sent], "sendt", level=msg["level"])
        if held:
            self._log(kind, msg["title"], msg["message"], [m["name"] for m in held], "holdt")
        self._save()
        return {"status": "sent" if sent else "held", "tag": msg["tag"], "to": [m["id"] for m in sent + held]}

    def _over_cap(self, member: dict[str, Any], day: date) -> bool:
        cap = int(self.cfg.get("cap", CAP_DEFAULT))
        if cap <= 0:
            return False
        counts = self.data["count"].setdefault(member["id"], {})
        for key in [k for k in counts if k != day.isoformat()]:
            counts.pop(key, None)
        if counts.get(day.isoformat(), 0) >= cap:
            return True
        counts[day.isoformat()] = counts.get(day.isoformat(), 0) + 1
        return False

    @staticmethod
    def _brief(msg: dict[str, Any]) -> dict[str, Any]:
        stale = K.kind(msg["kind"]).get("stale")
        return {
            "kind": msg["kind"],
            "tag": msg["tag"],
            "title": msg["title"],
            "message": msg["message"],
            "at": msg["at"],
            "stale": (dt_util.utcnow() + timedelta(minutes=float(stale))).isoformat() if stale else None,
        }

    # ------------------------------------------------------------------ to the phone

    @callback
    def _deliver(self, member: dict[str, Any], msg: dict[str, Any], silent: bool = False) -> None:
        rule = (member.get("msg_rules") or {}).get(msg["kind"]) or {}
        services = []
        for service in self._services(member):
            if not self.hass.services.has_service("notify", service):
                _LOGGER.debug("No notify action %s for %s", service, member["id"])
                continue
            payload = self._payload(service, msg, rule, silent)
            self.hass.async_create_task(self._async_call(service, payload), eager_start=True)
            services.append(service)
        if services:
            msg.setdefault("sent", {})[member["id"]] = services

    def _payload(self, service: str, msg: dict[str, Any], rule: dict[str, Any], silent: bool) -> dict[str, Any]:
        os_name = self._phone(service).get("os", "")
        ios = any(x in os_name for x in ("ios", "ipados", "macos"))
        android = "android" in os_name
        icon, color = rule.get("icon") or msg["icon"], rule.get("color") or msg["color"]
        level = "passive" if silent else msg["level"]
        data: dict[str, Any] = {"tag": msg["tag"], "notification_icon": icon}
        if msg.get("icon_url") and not rule.get("icon"):
            data["icon_url"] = msg["icon_url"]
        page = msg.get("url")
        link = f"/{PANEL_URL}?hv={page}" if page else f"/{PANEL_URL}"
        actions = self._phone_actions(msg)
        if actions:
            data["actions"] = actions
        if msg.get("image"):
            data["image"] = msg["image"]
        live = msg.get("live")
        if ios or not android:
            data["notification_icon_color"] = color
            push: dict[str, Any] = {"interruption-level": level}
            if level == "critical":
                push["sound"] = {"name": "default", "critical": 1, "volume": 1.0}
            data["push"] = push
            data["url"] = link
            if msg.get("camera"):
                data["entity_id"] = msg["camera"]
            if live is not None:
                data["live_update"] = True
                data.update({k: v for k, v in live.items() if k in LIVE_KEYS})
        if android or not ios:
            data["color"] = color
            data["clickAction"] = link
            if level in ("time-sensitive", "critical"):
                data.update({"priority": "high", "ttl": 0})
            data["channel"] = {"critical": "alarm_stream", "time-sensitive": "Hverdagsro vigtig"}.get(
                level, "Hverdagsro stille" if level == "passive" else "Hverdagsro"
            )
            if msg.get("camera") and not msg.get("image"):
                data["image"] = f"/api/camera_proxy/{msg['camera']}"
            if live is not None:
                data.update({"sticky": True, "alert_once": True})
                data.update({k: v for k, v in live.items() if k in LIVE_KEYS})
        return {"title": msg["title"], "message": msg["message"] or msg["title"], "data": data}

    def _phone_actions(self, msg: dict[str, Any]) -> list[dict[str, Any]]:
        out = []
        for i, action in enumerate(msg.get("actions") or []):
            title = self.t(action.get("t") or "", name=action.get("name") or "").strip()
            if action.get("do") == "url":
                uri = action.get("uri") or f"/{PANEL_URL}?hv={action.get('page') or ''}"
                item = {"action": "URI", "title": title, "uri": uri}
            elif action.get("do") == "event":
                item = {"action": str(action.get("id") or ""), "title": title}
            else:
                item = {"action": f"{ACTION_PREFIX}{msg['id']}_{i}", "title": title}
            if action.get("auth"):
                item["authenticationRequired"] = True
            if action.get("red"):
                item["destructive"] = True
            out.append(item)
        return out

    async def _async_call(self, service: str, payload: dict[str, Any]) -> None:
        try:
            await self.hass.services.async_call("notify", service, payload)
        except HomeAssistantError as err:
            _LOGGER.warning("Hverdagsro could not send a message with notify.%s: %s", service, err)

    @callback
    def _clear_on(self, services: list[str], tag: str) -> None:
        for service in services:
            if self.hass.services.has_service("notify", service):
                payload = {"message": "clear_notification", "data": {"tag": tag}}
                self.hass.async_create_task(self._async_call(service, payload), eager_start=True)

    # ------------------------------------------------------------------ clearing

    @callback
    def clear(self, tag: str, why: str = "ryddet") -> bool:
        """The matter is over: cleared on every phone that had it, and no longer waiting anywhere."""
        found = False
        msg = self.data["open"].pop(tag, None)
        if msg is not None:
            found = True
            for services in (msg.get("sent") or {}).values():
                self._clear_on(services, tag)
            self._log(msg["kind"], msg["title"], msg["message"], [], why)
        if self.data["pending"].pop(tag, None) is not None:
            found = True
        before = len(self.data["home"])
        self.data["home"] = [m for m in self.data["home"] if m["tag"] != tag]
        found = found or len(self.data["home"]) != before
        for bucket in ("held", "later"):
            for member_id, items in list(self.data[bucket].items()):
                self.data[bucket][member_id] = [m for m in items if m.get("tag") != tag]
        if found:
            self._retrack()
            self._save()
        return found

    def _solved(self, until: dict[str, Any] | None) -> bool:
        if not until or not until.get("entity"):
            return False
        states = [str(s).lower() for s in _as_list(until.get("state"))]
        for entity_id in _as_list(until["entity"]):
            state = self.hass.states.get(entity_id)
            if state is None:
                return False
            hit = state.state.lower() in states
            if hit == bool(until.get("not")):
                return False
        return True

    @callback
    def _retrack(self) -> None:
        """Follow the entities that end the open matters, and the phones' chargers and the people."""
        wanted: set[str] = set()
        for bucket in ("open", "pending"):
            for msg in self.data[bucket].values():
                wanted.update(_as_list((msg.get("until") or {}).get("entity")))
        for member in self.family.members:
            if member.get("person"):
                wanted.add(member["person"])
            for service in self._services(member):
                battery = self._phone(service).get("battery")
                if battery:
                    wanted.add(battery)
        wanted.update(self._appliance_states())
        key = tuple(sorted(wanted))
        if key == self._tracked:
            return
        if self._track is not None:
            self._track()
            self._track = None
        self._tracked = key
        if key:
            self._track = async_track_state_change_event(self.hass, list(key), self._on_state)

    @callback
    def _on_state(self, event: Event[EventStateChangedData]) -> None:
        entity_id, new, old = event.data["entity_id"], event.data["new_state"], event.data["old_state"]
        if new is None:
            return
        for bucket in ("open", "pending"):
            for tag, msg in list(self.data[bucket].items()):
                if entity_id in _as_list((msg.get("until") or {}).get("entity")) and self._solved(msg.get("until")):
                    self.clear(tag, "løst")
        if entity_id.startswith("person.") and new.state == STATE_HOME and (old is None or old.state != STATE_HOME):
            self._arrived(entity_id)
        elif entity_id in self._appl:
            self._appliance_changed(self._appl[entity_id], new.state, old.state if old else "")
        elif entity_id.startswith("sensor.") and old is not None:
            self._charger(entity_id, old.state.lower().replace(" ", "_"), new.state.lower().replace(" ", "_"))

    # ------------------------------------------------------------------ buttons

    @callback
    def _on_action(self, event: Event) -> None:
        action = str(event.data.get("action") or "")
        if not action.startswith(ACTION_PREFIX):
            return
        msg_id, _, index = action[len(ACTION_PREFIX) :].rpartition("_")
        by = self._member_of(event.context.user_id) if event.context.user_id else None
        self.hass.async_create_task(self.async_act(msg_id, int(index) if index.isdigit() else -1, by), eager_start=True)

    def find(self, msg_id: str) -> dict[str, Any] | None:
        for bucket in ("open", "pending"):
            for msg in self.data[bucket].values():
                if msg.get("id") == msg_id:
                    found: dict[str, Any] = msg
                    return found
        return None

    async def async_act(self, msg_id: str, index: int, by: dict[str, Any] | None = None) -> bool:
        """A button on a message was pressed (on a phone or the kitchen screen): do its work."""
        msg = self.find(msg_id)
        if msg is None or not 0 <= index < len(msg.get("actions") or []):
            return False
        action, facts, tag = msg["actions"][index], msg.get("facts") or {}, msg["tag"]
        who = by["name"] if by else None
        do = action.get("do")
        msg["acked"] = True
        self._log(msg["kind"], msg["title"], self.t(action.get("t") or ""), [], "trykket", by=who)
        try:
            if do == "snooze":
                self.clear(tag, "udsat")
                minutes = float(action.get("min") or 15)
                self.data["pending"][tag] = {
                    **msg,
                    "id": secrets.token_hex(4),
                    "due": _later(minutes),
                    "acked": False,
                    "to_rule": list(msg.get("sent") or {}),
                }
                self._retrack()
            elif do == "done":
                days = float(action.get("again") or K.kind(msg["kind"]).get("again") or 0)
                hours = float(action.get("hours") or 0) + days * 24
                if hours:
                    self.data["done"][tag] = _later(hours * 60)
                self.clear(tag, "klaret")
            elif do == "dismiss":
                self.clear(tag, "afvist")
            elif do == "close":
                covers = [c for c in _as_list(facts.get("covers")) if _state(self.hass, c) not in ("closed", "closing")]
                if covers:
                    await self.hass.services.async_call("cover", "close_cover", {"entity_id": covers}, blocking=True)
                self.clear(tag, "lukket")
            elif do == "alarm":
                panel = facts.get("panel") or self._alarm()
                if panel:
                    call: dict[str, Any] = {"entity_id": panel}
                    if facts.get("code"):
                        call["code"] = str(facts["code"])
                    await self.hass.services.async_call(
                        "alarm_control_panel", f"alarm_{action.get('mode') or 'disarm'}", call, blocking=True
                    )
                self.clear(tag, "klaret")
            elif do == "lights":
                lights = _as_list(facts.get("lights"))
                if lights:
                    await self.hass.services.async_call("light", "turn_on", {"entity_id": lights}, blocking=True)
            elif do == "script" and str(action.get("entity") or "").startswith("script."):
                await self.hass.services.async_call(
                    "script",
                    "turn_on",
                    {"entity_id": action["entity"], "variables": action.get("data") or {}},
                    blocking=False,
                )
                self.clear(tag, "klaret")
            elif do == "service" and "." in str(action.get("service") or ""):
                domain, service = str(action["service"]).split(".", 1)
                await self.hass.services.async_call(
                    domain, service, dict(action.get("data") or {}), blocking=True, target=action.get("target")
                )
                self.clear(tag, "klaret")
            elif do == "swap":
                self._swap_ask(msg, by)
            elif do == "take":
                await self._swap_take(msg, by)
        except HomeAssistantError as err:
            _LOGGER.warning("Hverdagsro could not do %s for the message %s: %s", do, msg["kind"], err)
            self._log(msg["kind"], msg["title"], str(err)[:80], [], "fejl", by=who)
        self._save()
        return True

    # ------------------------------------------------------------------ the log and the panel

    @callback
    def _log(
        self, kind: str, title: str, message: str, to: list[str], status: str, by: str | None = None, level: str = ""
    ) -> None:
        log = self.data["log"]
        entry: dict[str, Any] = {
            "at": dt_util.utcnow().isoformat(),
            "k": kind,
            "t": title,
            "m": message[:160],
            "st": status,
        }
        if to:
            entry["to"] = to
        if by:
            entry["by"] = by
        if level:
            entry["lv"] = level
        log.append(entry)
        del log[:-LOG_MAX]

    def state(self, full: bool = True) -> dict[str, Any]:
        """For the panel: the open house messages (kitchen screen); for the parents also the log and what was learned."""
        house = []
        for msg in self.data["open"].values():
            if not msg.get("house"):
                continue
            house.append(
                {
                    "id": msg["id"],
                    "kind": msg["kind"],
                    "title": msg["title"],
                    "message": msg["message"],
                    "icon": msg["icon"],
                    "color": msg["color"],
                    "level": msg["level"],
                    "at": msg["at"],
                    "actions": [
                        {"i": i, "t": self.t(a.get("t") or "", name=a.get("name") or "")}
                        for i, a in enumerate(msg.get("actions") or [])
                        if a.get("do") not in ("url", "event", "swap", "take")
                    ],
                }
            )
        if not full:
            return {"house": house, "log": []}
        learned = {
            member["id"]: {key: _clock(self.learned(member["id"], key)) for key in ("sleep", "wake")}
            for member in self.family.members
            if member.get("notify")
        }
        return {
            "house": house,
            "log": list(self.data["log"][-120:]),
            "learned": learned,
            "night_at": self._night_due_str(),
        }

    # ------------------------------------------------------------------ waiting: quiet hours, the limit, home

    @callback
    def _flush(self, now: datetime, member_id: str | None = None) -> None:
        """What was held back in the quiet hours comes as one message when they end (or the phone leaves the charger)."""
        local = dt_util.as_local(now)
        changed = False
        for key in list(self.held):
            if member_id is not None and key != member_id:
                continue
            member = self.family.member(key)
            if member is None:
                self.held.pop(key, None)
                continue
            if member_id is None and self._quiet(member, local):
                continue
            changed = True
            items = self._fresh(self.held.pop(key))
            if items:
                self._digest(member, "Mens du sov", items, "mdi:weather-night", "#5B5BD6")
        if changed:
            self._save()

    def _fresh(self, items: list[dict[str, Any]]) -> list[dict[str, Any]]:
        now = dt_util.utcnow()
        keep = []
        for item in items[-DIGEST_MAX:]:
            stale = dt_util.parse_datetime(item["stale"]) if item.get("stale") else None
            if stale is not None and now > stale:
                self._log(item["kind"], item["title"], item["message"], [], "smidt (for gammel)")
                continue
            keep.append(item)
        return keep

    @callback
    def _digest(self, member: dict[str, Any], title: str, items: list[dict[str, Any]], icon: str, color: str) -> None:
        lines = [f"{item['title']}: {item['message']}".replace("\n", " · ") for item in items[:DIGEST_LINES]]
        if len(items) > DIGEST_LINES:
            lines.append(self.t("{n} til", n=len(items) - DIGEST_LINES))
        msg = self._make(
            "custom", {"title": self.t(title)}, "", "passive", icon, color, None, None, [], None, None, None, None
        )
        msg["kind"] = "digest"
        msg["message"] = "\n".join(K.short(line, 60) for line in lines)
        self._deliver(member, msg)
        self._log("digest", msg["title"], msg["message"], [member["name"]], "samlet")

    async def _async_later(self, now: datetime) -> None:
        """20:00: what was over the day's limit comes as one message."""
        for key in list(self.data["later"]):
            member = self.family.member(key)
            items = self._fresh(self.data["later"].pop(key))
            if member is not None and items:
                self._digest(member, "I dag", items, "mdi:text-box-outline", "#6E4AFF")
        self._save()

    @callback
    def _arrived(self, person: str) -> None:
        """Someone came home: the messages that waited for that are sent now."""
        waiting = self._fresh(self.data["home"])
        self.data["home"] = []
        for msg in waiting:
            member = self._member_of(person)
            self._dispatch({**msg, "sent": {}}, [member] if member else None)

    # ------------------------------------------------------------------ every minute

    async def _async_soon(self, now: datetime) -> None:
        """Every minute: held messages, waiting ones, escalation, the live ones, the night, and the pick-ups."""
        self._flush(now)
        self._tick(now)
        await self._night_tick(now)
        if not self.family.data["settings"].get("pickup_reminder", True):
            return
        local = dt_util.as_local(now)
        soon = (local + timedelta(minutes=30)).strftime("%H:%M")
        for kid_id, day in self._day_plans(local).items():
            kid = self.family.member(kid_id)
            if kid is None or not isinstance(day, dict):
                continue
            for part, verb in (("bring", "bringer"), ("hent", "henter")):
                step = day.get(part) or {}
                who = self.family.member(str(step.get("who", "")))
                if who is not None and str(step.get("at", "")).replace(".", ":").zfill(5) == soon:
                    self.post(
                        "pickup",
                        to=[who],
                        title=self.t("Om 30 minutter"),
                        level="time-sensitive",
                        tag=f"hent-{kid_id}-{part}",
                        data={
                            "items": [{"verb": verb, "kid": kid["name"], "at": f" kl. {step['at']}"}],
                            "kid": kid_id,
                            "part": part,
                        },
                    )

    @callback
    def _tick(self, now: datetime) -> None:
        now = dt_util.as_utc(now)
        changed = False
        for tag, msg in list(self.data["pending"].items()):
            due = dt_util.parse_datetime(str(msg.get("due") or "")) or now
            if now < due:
                continue
            changed = True
            self.data["pending"].pop(tag, None)
            if self._solved(msg.get("until")):
                self._log(msg["kind"], msg["title"], msg["message"], [], "løst før tid")
                continue
            rule = msg.pop("to_rule", None)
            self._dispatch({**msg, "sent": {}}, rule)
        for tag, msg in list(self.data["open"].items()):
            at = dt_util.parse_datetime(msg.get("at") or "") or now
            if now - at > OPEN_KEEP and not msg.get("live"):
                self.data["open"].pop(tag, None)
                changed = True
                continue
            if msg.get("esc_at") and not msg.get("acked") and self.cfg.get("escalate", True):
                esc_at = dt_util.parse_datetime(msg["esc_at"]) or now
                if now >= esc_at:
                    self._escalate(msg)
                    changed = True
        if changed:
            self._save()
        if self._live_at is None or now - self._live_at >= REFRESH_LIVE:
            self._live_at = now
            self._refresh_openings()
            self._refresh_appliances()

    @callback
    def _escalate(self, msg: dict[str, Any]) -> None:
        """Nobody answered: the other parents get it, then the speakers at home say it."""
        step = int(msg.get("esc_step") or 0)
        msg["esc_step"] = step + 1
        msg["esc_at"] = _later(float(msg.get("escalate") or 10))
        if step == 0:
            others = [m for m in self._parents(msg["kind"]) if m["id"] not in (msg.get("sent") or {})]
            if others:
                for member in others:
                    self._deliver(member, msg)
                self._log(msg["kind"], msg["title"], msg["message"], [m["name"] for m in others], "eskaleret")
                return
        if step <= 1 and any(self._is_home(m) for m in self.family.members if m["role"] == ROLE_PARENT):
            speakers = self._speakers()
            party = getattr(self.family, "party", None)
            if speakers and party is not None:
                text = f"{msg['title']}. {msg['message']}"
                self.hass.async_create_task(self._async_say(party, text, speakers), eager_start=True)
                self._log(msg["kind"], msg["title"], msg["message"], [], "sagt i højttalerne")
                return
        msg["esc_at"] = None

    async def _async_say(self, party: Any, text: str, speakers: list[str]) -> None:
        try:
            await party.async_announce(text, speakers)
        except HomeAssistantError as err:
            _LOGGER.debug("Hverdagsro could not say a message: %s", err)

    def _speakers(self) -> list[str]:
        chosen = _as_list(self.cfg.get("speakers"))
        if chosen:
            return chosen
        party = (self.family.data.get("settings") or {}).get("party") or {}
        return _as_list((party.get("ai") or {}).get("speakers") or party.get("music"))

    # ------------------------------------------------------------------ the house: openings, alarm

    def _alarm(self) -> str | None:
        return (self.family.data.get("settings") or {}).get("alarm") or None

    def _alarm_away(self) -> bool:
        panel = self._alarm()
        return bool(panel) and _state(self.hass, str(panel)) == "armed_away"

    def _name(self, entity_id: str, names: dict[str, str] | None = None) -> str:
        if names and entity_id in names:
            return str(names[entity_id])
        state = self.hass.states.get(entity_id)
        return str(state.attributes.get("friendly_name", entity_id)) if state else entity_id

    def openings(self) -> list[str]:
        """The doors and windows the house follows: chosen in the settings, or every door and window sensor."""
        chosen = _as_list(self.cfg.get("openings"))
        if chosen:
            return chosen
        reg = er.async_get(self.hass)
        appliances = set()
        for appliance in self.family.data.get("appliances") or []:
            own = reg.async_get(str(appliance.get("entity") or ""))
            if own is not None and own.device_id:
                appliances.add(own.device_id)
        out = []
        for state in self.hass.states.async_all(("binary_sensor", "cover")):
            dc = state.attributes.get("device_class")
            entry = reg.async_get(state.entity_id)
            if entry is not None and (entry.hidden_by or entry.disabled_by or entry.entity_category):
                continue
            # an appliance's own door (the dishwasher, the fridge) is not one of the house's doors
            if entry is not None and (entry.platform in APPLIANCE_PLATFORMS or entry.device_id in appliances):
                continue
            if (state.domain == "binary_sensor" and dc in ("door", "window", "garage_door", "opening")) or (
                state.domain == "cover" and dc in ("garage", "gate")
            ):
                out.append(state.entity_id)
        return out

    def _open_now(self, entities: list[str]) -> list[tuple[str, datetime]]:
        rows = []
        for entity_id in entities:
            state = self.hass.states.get(entity_id)
            if state is not None and state.state in ("on", "open", "opening"):
                rows.append((entity_id, state.last_changed))
        return sorted(rows, key=lambda r: r[1])

    @callback
    def _refresh_openings(self) -> None:
        """The open doors and windows, silently every five minutes (a Live Activity with the time since)."""
        msg = self.data["open"].get("aabent")
        if msg is None or msg.get("kind") != "openings":
            return
        facts = msg.get("facts") or {}
        rows = self._open_now(_as_list(facts.get("sensors")))
        if not rows:
            self.clear("aabent", "løst")
            return
        now = dt_util.utcnow()
        facts["open"] = [(self._name(e, facts.get("names")), (now - since).total_seconds() / 60) for e, since in rows]
        msg["message"] = K.body_of("openings", self.t, facts)
        msg["live"] = {"chronometer": True, "when": int(rows[0][1].timestamp()), "when_relative": False}
        for member_id in list(msg.get("sent") or {}):
            member = self.family.member(member_id)
            if member is not None:
                self._deliver(member, msg, silent=True)

    # ------------------------------------------------------------------ the night

    def learned(self, member_id: str, key: str) -> int | None:
        values = ((self.data["learn"].get(member_id) or {}).get(key)) or []
        if len(values) < 3:
            return None
        # bedtimes after midnight count as late evening
        shifted = [v + 1440 if key == "sleep" and v < 12 * 60 else v for v in values]
        mid: float = median(shifted)
        return round(mid) % 1440

    def _night_due(self, local: datetime) -> datetime | None:
        night = self.cfg.get("night") or {}
        if night.get("on", True) is False:
            return None
        at = str(night.get("at") or "auto")
        if at != "auto":
            minutes = _minutes(at)
        else:
            learned = [self.learned(m["id"], "sleep") for m in self.family.members if m["role"] == ROLE_PARENT]
            beds = [b + (1440 if b < 12 * 60 else 0) for b in learned if b is not None]
            # twenty minutes before the first of you usually goes to bed; 21:00 until Hverdagsro knows
            minutes = max(20 * 60 + 30, min(23 * 60 + 30, min(beds) - 20)) if beds else 21 * 60
        return local.replace(hour=(minutes // 60) % 24, minute=minutes % 60, second=0, microsecond=0)

    def _night_due_str(self) -> str | None:
        due = self._night_due(dt_util.now())
        return due.strftime("%H:%M") if due else None

    async def _night_tick(self, now: datetime) -> None:
        local = dt_util.as_local(now)
        due = self._night_due(local)
        if due is None or (local.hour, local.minute) != (due.hour, due.minute):
            return
        day = self._today(local)
        if day.get("night"):
            return
        day["night"] = True
        self.night_check()

    @callback
    def night_check(self) -> dict[str, Any]:
        """The evening message: only when something is open or the alarm is off."""
        panel = self._alarm()
        alarm_off = bool(panel) and _state(self.hass, str(panel)) == "disarmed"
        rows = self._open_now(self.openings())
        lights = sum(
            1 for s in self.hass.states.async_all("light") if s.state == "on" and not s.attributes.get("entity_id")
        )
        if not alarm_off and not rows:
            self._log("night", self.t("Huset til natten"), "", [], "intet at gøre")
            return {"status": "nothing"}
        parents = [m for m in self.family.members if m["role"] == ROLE_PARENT]
        empty = not any(self._is_home(m) for m in parents)
        facts = {
            "open": [self._name(e) for e, _ in rows],
            "alarm_off": alarm_off,
            "lights": lights,
            "empty": empty,
            "panel": panel,
        }
        if empty:
            return self.post("night", to="parents", data=facts, title=self.t("Huset er tomt"))
        return self.post("night", data=facts)

    # ------------------------------------------------------------------ learning: bed and morning

    @callback
    def _charger(self, entity_id: str, before: str, after: str) -> None:
        member = next(
            (
                m
                for m in self.family.members
                if any(self._phone(s).get("battery") == entity_id for s in self._services(m))
            ),
            None,
        )
        if member is None or (before in CHARGING) == (after in CHARGING):
            return
        local = dt_util.now()
        minute = local.hour * 60 + local.minute
        if after in CHARGING and (local.hour >= 20 or local.hour < 3) and self._is_home(member):
            self._learn(member["id"], "sleep", minute)
            self._today(local).setdefault("slept", {})[member["id"]] = dt_util.utcnow().isoformat()
        elif before in CHARGING and 4 <= local.hour < 11:
            slept = self._today(local).get("slept", {}).get(member["id"]) or self._yesterday_slept(member["id"])
            if slept:
                self._learn(member["id"], "wake", minute)
                self._flush(dt_util.utcnow(), member["id"])
                self.hass.async_create_task(self.async_morning(member), eager_start=True)

    def _yesterday_slept(self, member_id: str) -> str | None:
        return (self.data["day"].get("slept_prev") or {}).get(member_id)

    @callback
    def _learn(self, member_id: str, key: str, minute: int) -> None:
        values = self.data["learn"].setdefault(member_id, {}).setdefault(key, [])
        values.append(minute)
        del values[:-LEARN_KEEP]

    def _today(self, local: datetime) -> dict[str, Any]:
        day = self.data["day"]
        iso = local.date().isoformat()
        if day.get("date") != iso:
            slept = day.get("slept") or {}
            day.clear()
            day.update({"date": iso, "morning": [], "night": False, "slept_prev": slept})
        today: dict[str, Any] = day
        return today

    # ------------------------------------------------------------------ the morning

    async def async_morning(
        self, member: dict[str, Any] | None = None, extra: list[str] | None = None
    ) -> dict[str, Any]:
        """God morgen: the weather and only what is out of the ordinary today, once a day for each."""
        if member is None:
            targets, _ = self._targets("morning", None, {})
            out: dict[str, Any] = {"status": "nobody"}
            for one in targets:
                out = await self.async_morning(one, extra)
            return out
        if (self.cfg.get("morning") or {}).get("on", True) is False or not self._wants(member, "morning"):
            return {"status": "off"}
        local = dt_util.now()
        day = self._today(local)
        if member["id"] in day["morning"]:
            return {"status": "sent_today"}
        day["morning"].append(member["id"])
        lines, icon = await self._morning_lines(member, local)
        lines = [*lines, *(extra or [])][:4]
        return self.post("morning", to=[member], data={"lines": lines, "icon": icon}, tag=f"morgen-{member['id']}")

    async def _morning_lines(self, member: dict[str, Any], local: datetime) -> tuple[list[str], str]:
        t = self.t
        lines: list[str] = []
        icon = K.KINDS["morning"]["icon"]
        weather = (self.family.data.get("settings") or {}).get("weather")
        if weather and self.hass.services.has_service("weather", "get_forecasts"):
            try:
                daily = await self._forecast(weather, "daily")
                hourly = await self._forecast(weather, "hourly")
                if daily:
                    today = daily[0]
                    text, icon = K.WEATHER.get(str(today.get("condition") or ""), ("Skyet", icon))
                    hi, lo = _num(today.get("temperature")), _num(today.get("templow"))
                    line = (
                        t("{cond}, {lo}–{hi}°", cond=t(text), lo=lo, hi=hi)
                        if lo is not None
                        else t("{cond}, {hi}°", cond=t(text), hi=hi)
                    )
                    extras = []
                    rain = next(
                        (
                            h
                            for h in hourly
                            if _num(h.get("precipitation_probability")) is not None
                            and (_num(h.get("precipitation_probability")) or 0) >= 60
                            and 7
                            <= (dt_util.as_local(dt_util.parse_datetime(str(h.get("datetime"))) or local).hour)
                            <= 21
                            and (dt_util.parse_datetime(str(h.get("datetime"))) or local).date() == local.date()
                        ),
                        None,
                    )
                    if rain is not None and text not in ("Regn", "Byger", "Torden"):
                        extras.append(t("regn fra kl. {t}", t=t.clock(str(rain.get("datetime")))))
                    if lo is not None and lo <= 0:
                        extras.append(t("frost, glat"))
                    wind = _num(today.get("wind_speed"))
                    if wind is not None and wind >= 43:
                        extras.append(t("blæsende"))
                    lines.append(", ".join([line, *extras]))
            except HomeAssistantError as err:
                _LOGGER.debug("Hverdagsro could not get the forecast: %s", err)
        event = await self._first_event(member, local)
        if event:
            lines.append(event)
        bins = [
            w for w in self.family.data["settings"].get("waste", []) if self._collected_on(w["entity"], local.date())
        ]
        if bins:
            lines.append(
                t("{names} tømmes i dag", names=t.listing([w.get("name") or self._name(w["entity"]) for w in bins]))
            )
        for car in self.cfg.get("cars") or []:
            value = _num(_state(self.hass, car.get("entity", "")))
            if value is not None and value < int(car.get("min", 50)):
                lines.append(t("{car} {pct} %", car=car.get("name") or self._name(car["entity"]), pct=round(value)))
        return lines, icon

    async def _forecast(self, weather: str, kind: str) -> list[dict[str, Any]]:
        result = await self.hass.services.async_call(
            "weather", "get_forecasts", {"entity_id": weather, "type": kind}, blocking=True, return_response=True
        )
        found: Any = (result or {}).get(weather) or {}
        forecast = found.get("forecast") if isinstance(found, dict) else None
        return list(forecast) if isinstance(forecast, list) else []

    async def _first_event(self, member: dict[str, Any], local: datetime) -> str | None:
        calendars = [c for c in [member.get("calendar")] if c]
        if not calendars or not self.hass.services.has_service("calendar", "get_events"):
            return None
        end = local.replace(hour=23, minute=59, second=0)
        try:
            result = await self.hass.services.async_call(
                "calendar",
                "get_events",
                {"entity_id": calendars, "start_date_time": local.isoformat(), "end_date_time": end.isoformat()},
                blocking=True,
                return_response=True,
            )
        except HomeAssistantError:
            return None
        events = []
        for found in (result or {}).values():
            listed: Any = found.get("events") if isinstance(found, dict) else None
            for event in listed if isinstance(listed, list) else []:
                if not isinstance(event, dict):
                    continue
                raw = str(event.get("start") or "")
                start = dt_util.parse_datetime(raw) if "T" in raw or " " in raw else None
                if start is not None:  # all-day events have only a date
                    events.append((dt_util.as_local(start), str(event.get("summary") or "")))
        if not events:
            return None
        start, what = min(events)
        return self.t("Kl. {t} {what}", t=self.t.clock(start), what=K.short(what, 30))

    # ------------------------------------------------------------------ appliances: live while they run

    def _appliance_states(self) -> list[str]:
        planner = getattr(self.family, "planner", None)
        self._appl = {}
        if planner is None:
            return []
        for appliance in self.family.data.get("appliances") or []:
            entity_id = str(appliance.get("entity") or "")
            op = planner._sibling(entity_id, "sensor", ("operation_state",), "_operation_state") if entity_id else None
            if op:
                self._appl[op] = appliance["id"]
        return list(self._appl)

    @callback
    def _appliance_changed(self, appliance_id: str, value: str, before: str) -> None:
        appliance = next((a for a in self.family.data.get("appliances") or [] if a["id"] == appliance_id), None)
        if appliance is None:
            return
        kind = str(appliance.get("kind") or "")
        # only machines that run a program to its end are worth a card: not a hob, a coffee machine or a hood
        if kind not in CYCLE_KINDS and kind not in TIMED_KINDS:
            return
        value, before = value.lower(), before.lower()
        name = appliance.get("name") or self._name(appliance["entity"])
        tag = f"appl-{appliance_id}"
        home = [m["id"] for m in self.family.members if m["role"] == ROLE_PARENT and self._is_home(m)]
        if value == "run" and before != "run":
            end, progress = self._appliance_end(appliance)
            if kind in TIMED_KINDS and end is None:
                return  # an oven without a timer: nobody needs a card for it
            self.post(
                "appliance_run",
                to=home or None,
                tag=tag,
                title=K.short(name, 30),
                data={
                    "end": end.isoformat() if end else None,
                    "program": self._appliance_program(appliance),
                    "name": name,
                },
                icon=_appliance_icon(appliance),
                live=_appliance_live(end, progress),
            )
        elif value == "finished" and before in ("run", "pause", "actionrequired"):
            had_card = tag in self.data["open"]
            self.clear(tag, "færdig")
            if kind not in CYCLE_KINDS and not had_card:
                return
            self.post(
                "appliance_done",
                to=home or None,
                tag=f"{tag}-done",
                data={"name": name, "empty": kind in CYCLE_KINDS},
                icon=_appliance_icon(appliance),
            )
        elif value in ("ready", "inactive", "off") and before == "finished":
            self.clear(f"{tag}-done", "tømt")
        elif value not in ("run", "pause", "delayedstart", "actionrequired") and tag in self.data["open"]:
            self.clear(tag, "stoppet")  # switched off or cancelled mid-program

    def _refresh_appliances(self) -> None:
        """Running machines: time left and progress, silently every five minutes."""
        for appliance in self.family.data.get("appliances") or []:
            tag = f"appl-{appliance['id']}"
            msg = self.data["open"].get(tag)
            if msg is None or msg.get("kind") != "appliance_run":
                continue
            op = next((e for e, a in self._appl.items() if a == appliance["id"]), None)
            if op and str(_state(self.hass, op) or "").lower() not in (
                "run",
                "pause",
                "delayedstart",
                "actionrequired",
            ):
                self.clear(tag, "stoppet")
                continue
            end, progress = self._appliance_end(appliance)
            live = _appliance_live(end, progress)
            facts = msg.get("facts") or {}
            facts["end"] = end.isoformat() if end else None
            body = K.body_of("appliance_run", self.t, facts)
            if live == msg.get("live") and body == msg.get("message"):
                continue
            msg["live"], msg["message"] = live, body
            for member_id in list(msg.get("sent") or {}):
                member = self.family.member(member_id)
                if member is not None:
                    self._deliver(member, msg, silent=True)

    def _appliance_end(self, appliance: dict[str, Any]) -> tuple[datetime | None, int | None]:
        planner = self.family.planner
        entity_id = str(appliance.get("entity") or "")
        finish = planner._sibling(entity_id, "sensor", ("program_finish_time", "finish_time"), "_finish_time")
        progress = planner._sibling(entity_id, "sensor", ("program_progress",), "_program_progress")
        end = dt_util.parse_datetime(_state(self.hass, finish) or "") if finish else None
        return end, (_num(_state(self.hass, progress)) if progress else None)

    def _appliance_program(self, appliance: dict[str, Any]) -> str:
        planner = self.family.planner
        op = next((e for e, a in self._appl.items() if a == appliance["id"]), None)
        program = planner._program(op) if op else ""
        tail = program.split("_program_")[-1].replace("_", " ").strip()
        return tail[:1].upper() + tail[1:]

    # ------------------------------------------------------------------ events from the family

    @callback
    def _on_event(self, kind: str, data: dict[str, Any]) -> None:
        member = self.family.member(data.get("member", ""))
        if member is None:
            return
        name, t = member["name"], self.t
        if kind == "shop":
            reward = data["reward"]
            body = t(
                "{name} vil købe {reward} for {cost} point", name=name, reward=reward["title"], cost=reward["cost"]
            )
            self.post("shop", to="parents", title=t("Shoppen"), message=body)
        elif kind == "mission":
            body = t("{name} har klaret {mission}", name=name, mission=data["mission"]["title"])
            self.post("mission", to="parents", title=t("Missioner"), message=body)
        elif kind == "goal":
            body = t("{name} har point nok til {reward}", name=name, reward=data["reward"]["title"])
            self.post("goal", to="parents", title=t("Et mål er nået"), message=body)
            if member["role"] == ROLE_CHILD:
                self.post(
                    "points",
                    to=[member],
                    title=t("Dit mål"),
                    message=t("Du har point nok til {reward}!", reward=data["reward"]["title"]),
                )
        elif kind == "points":
            if member["role"] == ROLE_CHILD and data["delta"]:
                sign = "+" if data["delta"] > 0 else ""
                body = t("{sign}{delta} point · du har {points}", sign=sign, delta=data["delta"], points=data["points"])
                self.post("points", to=[member], title=t("Dine point"), message=body)
        elif kind == "pin":
            self.post("pin", to=[member], title=t("Besked fra far eller mor"), message=data["text"])

    # ------------------------------------------------------------------ every day: pick-ups and waste

    def _day_plans(self, local: datetime) -> dict[str, Any]:
        """Each child's Hent og bring for the day: this week's own plan when there is one, otherwise the fixed plan."""
        routines = self.family.data["routines"]
        year, week, weekday = local.isocalendar()
        this_week = (routines.get("weeks") or {}).get(f"{year}-W{week:02d}") or {}
        out: dict[str, Any] = {}
        for kid_id, plan in (routines.get("pickups") or {}).items():
            day = plan.get(str(weekday)) if isinstance(plan, dict) else None
            if isinstance(day, dict):
                out[kid_id] = day
        for kid_id, plan in this_week.items():
            day = plan.get(str(weekday)) if isinstance(plan, dict) else None
            if isinstance(day, dict):
                out[kid_id] = day
        # A child at their other home is not brought or picked up from here.
        return {kid_id: day for kid_id, day in out.items() if at_home(self.family.member(kid_id), local.date())}

    async def _async_morning(self, now: datetime) -> None:
        """Who brings and picks up the children today (Hent og bring)."""
        if not self.family.data["settings"].get("pickup_reminder", True):
            return
        items: dict[str, list[dict[str, Any]]] = {}
        for kid_id, day in self._day_plans(dt_util.as_local(now)).items():
            kid = self.family.member(kid_id)
            if kid is None or not isinstance(day, dict):
                continue
            for part, verb in (("bring", "bringer"), ("hent", "henter")):
                step = day.get(part) or {}
                who = self.family.member(str(step.get("who", "")))
                if who is not None:
                    at = f" kl. {step['at']}" if step.get("at") else ""
                    items.setdefault(who["id"], []).append(
                        {"verb": verb, "kid": kid["name"], "at": at, "kid_id": kid_id, "part": part}
                    )
        for member_id, rows in items.items():
            member = self.family.member(member_id)
            if member is None:
                continue
            facts: dict[str, Any] = {"items": rows}
            actions: list[dict[str, Any]] | None = None
            if len(rows) == 1:
                facts.update({"kid": rows[0]["kid_id"], "part": rows[0]["part"]})
            else:
                actions = []  # Byt is for one pick-up at a time
            self.post(
                "pickup",
                to=[member],
                title=self.t("Hent og bring i dag"),
                data=facts,
                actions=actions,
                tag=f"hent-{member_id}",
            )

    @callback
    def _swap_ask(self, msg: dict[str, Any], by: dict[str, Any] | None) -> None:
        """Byt: the other parent is asked if they take it."""
        facts = msg.get("facts") or {}
        items = facts.get("items") or []
        if not facts.get("kid") or not items:
            return
        asker = by or next((self.family.member(m) for m in msg.get("sent") or {}), None)
        others = [
            m for m in self.family.members if m["role"] == ROLE_PARENT and (asker is None or m["id"] != asker["id"])
        ]
        row = items[0]
        body = self.t(
            "{name} spørger, om du {verb} {kid}{at}.",
            name=asker["name"] if asker else "",
            verb=self.t(row["verb"]),
            kid=row["kid"],
            at=row["at"],
        )
        self.post(
            "pickup_ask",
            to=others,
            message=body,
            data={**facts, "asker": asker["id"] if asker else None},
            tag=f"byt-{facts['kid']}-{facts.get('part')}",
        )
        self.clear(msg["tag"], "byttes")

    async def _swap_take(self, msg: dict[str, Any], by: dict[str, Any] | None) -> None:
        """Jeg tager den: this week's plan for the day changes to the one who pressed."""
        facts = msg.get("facts") or {}
        if by is None or not facts.get("kid"):
            return
        local = dt_util.now()
        year, week, weekday = local.isocalendar()
        routines = dict(self.family.data["routines"])
        weeks = {**(routines.get("weeks") or {})}
        key = f"{year}-W{week:02d}"
        plan = {**(weeks.get(key) or {})}
        kid = {**(plan.get(facts["kid"]) or {})}
        base = ((routines.get("pickups") or {}).get(facts["kid"]) or {}).get(str(weekday)) or {}
        day = {**base, **(kid.get(str(weekday)) or {})}
        part = facts.get("part") or "hent"
        day[part] = {**(day.get(part) or {}), "who": by["id"]}
        kid[str(weekday)] = day
        plan[facts["kid"]] = kid
        weeks[key] = plan
        await self.family.async_save_section("routines", {**routines, "weeks": weeks})
        self.clear(msg["tag"], "byttet")
        asker = self.family.member(str(facts.get("asker") or ""))
        row = (facts.get("items") or [{}])[0]
        if asker is not None:
            body = self.t(
                "{name} {verb} {kid}{at}.",
                name=by["name"],
                verb=self.t(row.get("verb", "henter")),
                kid=row.get("kid", ""),
                at=row.get("at", ""),
            )
            self.post(
                "pickup",
                to=[asker],
                title=self.t("Byttet"),
                message=body,
                level="passive",
                actions=[],
                data={"items": []},
            )

    async def _async_evening(self, now: datetime) -> None:
        """The waste is collected tomorrow: put the bin out (to whoever is home, or the first to come home)."""
        tomorrow = (dt_util.as_local(now) + timedelta(days=1)).date()
        bins = [w for w in self.family.data["settings"].get("waste", []) if self._collected_on(w["entity"], tomorrow)]
        if not bins:
            return
        names = [w.get("name") or self._name(w["entity"]) for w in bins]
        self.post("waste", data={"names": names}, color=bins[0].get("color") or None)

    def _collected_on(self, entity_id: str, day: date) -> bool:
        state = self.hass.states.get(entity_id)
        if state is None:
            return False
        value = state.state
        if entity_id.startswith("calendar."):
            start = state.attributes.get("start_time")
            return bool(start) and str(start)[:10] == day.isoformat()
        if len(value) >= 10 and value[4] == "-":
            return value[:10] == day.isoformat()
        if value.isdigit():
            return int(value) == (day - dt_util.now().date()).days
        return False


# The facts a message keeps (for its buttons, updates and the digest); never an alarm code in the panel.
FACT_KEYS = (
    "covers",
    "sensors",
    "names",
    "panel",
    "code",
    "lights",
    "kid",
    "part",
    "items",
    "asker",
    "open",
    "value",
    "named",
    "to",
    "not",
    "end",
    "program",
    "name",
)
# Integrations of appliances whose door sensors are not the house's doors (same list in hv-beskeder.js).
APPLIANCE_PLATFORMS = (
    "home_connect",
    "miele",
    "lg_thinq",
    "electrolux",
    "electrolux_status",
    "whirlpool",
    "hon",
    "gorenje",
    "smartthinq_sensors",
)
LIVE_KEYS = ("progress", "progress_max", "chronometer", "when", "when_relative")
# machines that run a program and are emptied afterwards
CYCLE_KINDS = ("washer", "dryer", "dish", "dishwasher", "washerdryer")
# machines that are only worth a card when they have a timer
TIMED_KINDS = ("oven",)


def _appliance_live(end: datetime | None, progress: int | None) -> dict[str, Any]:
    live: dict[str, Any] = {}
    if progress is not None:
        live.update({"progress": max(0, min(100, progress)), "progress_max": 100})
    if end is not None:
        live.update({"chronometer": True, "when": int(end.timestamp()), "when_relative": False})
    return live or {"chronometer": False}


def _appliance_icon(appliance: dict[str, Any]) -> str:
    return {
        "dish": "mdi:dishwasher",
        "dishwasher": "mdi:dishwasher",
        "washer": "mdi:washing-machine",
        "dryer": "mdi:tumble-dryer",
        "washerdryer": "mdi:washing-machine",
        "oven": "mdi:stove",
        "vacuum": "mdi:robot-vacuum",
        "coffee": "mdi:coffee-maker",
        "airfryer": "mdi:pot-steam",
        "mower": "mdi:robot-mower",
        "charger": "mdi:ev-station",
    }.get(str(appliance.get("kind") or ""), "mdi:washing-machine")


def _as_list(value: Any) -> list[str]:
    if value in (None, ""):
        return []
    if isinstance(value, list | tuple | set):
        return [str(v) for v in value if v not in (None, "")]
    return [str(value)]


def _state(hass: HomeAssistant, entity_id: str) -> str | None:
    state = hass.states.get(entity_id) if entity_id else None
    return state.state if state is not None else None


def _num(value: Any) -> int | None:
    try:
        return round(float(value))
    except (TypeError, ValueError):
        return None


def _later(minutes: float) -> str:
    return (dt_util.utcnow() + timedelta(minutes=minutes)).isoformat()


def _clock(minutes: int | None) -> str | None:
    return f"{minutes // 60:02d}:{minutes % 60:02d}" if minutes is not None else None


def _minutes(hhmm: str) -> int:
    hour, _, minute = str(hhmm).replace(".", ":").partition(":")
    return int(hour or 0) * 60 + int(minute or 0)


__all__ = ["LOOK", "Notifier"]
