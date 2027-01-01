"""Selskab (0.86.0): a party set up as a block in Planlægger, carried out by Home Assistant.

A plan's Selskab block lies on one of the plan's days. Its steps have times (a time before the start is after
midnight). On the day, at the start, the party starts by itself (unless the block says not to, then it is started from
a screen). When a step starts, its scene is put on: the scene's light scene (a Home Assistant scene) and its playlist
on the party's speakers. A step can pause the music (a speech on the TV), have the AI say something, and bring up the
Godnat check.

The AI's words come from an AI Task entity (ai_task.generate_data) in the plan's tone and length, about the plan's own
steps and menu; without one, from Danish templates. They are spoken with a text-to-speech entity and its voice, as an
announcement on the speakers, so the music is turned down while it is said.

Party mode (auto: on in the Fest and Nytår scenes) shows the DJ desk on the screens. The party light makes the party's
lamps change colour, in one of five modes; the lamps are put back as they were when it stops.

The party's state is kept in data["party"]: whether it runs, which plan and block, a step chosen by hand, a scene
chosen by hand for the step, party mode, the party light and what the AI says now.
"""

from __future__ import annotations

import asyncio
from collections.abc import Callable
import contextlib
from datetime import date, datetime, timedelta
import json
import logging
import os
from pathlib import Path
import random
import re
import secrets
from typing import TYPE_CHECKING, Any

from homeassistant.const import STATE_UNAVAILABLE, STATE_UNKNOWN
from homeassistant.core import CALLBACK_TYPE, HomeAssistant, callback
from homeassistant.exceptions import HomeAssistantError
from homeassistant.helpers.event import async_track_time_interval
from homeassistant.util import dt as dt_util

from .const import PARTY_COURSES, PARTY_LIGHTS

if TYPE_CHECKING:
    from .family import Family

_LOGGER = logging.getLogger(__name__)

TICK = timedelta(seconds=15)
# A party that has ended can be taken back this long (the screens' Fortryd).
UNDO = timedelta(seconds=60)
# A party is over this long after its last step, if nobody stopped it.
TAIL = timedelta(hours=3)
AI_TIMEOUT = 25
# 0.92.0: the speech is made before the music stops (at most this long), a speech that failed shows this long, the
# party with "Når musikken er slukket" ends when no music has played this long after its last step, and the evening's
# log keeps this many lines
PREP_TIMEOUT = 60
FAIL_SHOW = timedelta(seconds=20)
QUIET = timedelta(minutes=20)
LOG_MAX = 300
# 0.92.0: a speaker that plays from the TV (a Sonos soundbar's TV input) is left alone
TV_SOURCES = ("tv", "tv audio", "hdmi", "hdmi arc", "hdmi earc", "optical", "spdif")
TV_CONTENT = ("x-sonos-htastream:",)
# the night: from the chosen time until this (minutes after midnight)
NIGHT_UNTIL = 6 * 60
# Forhåndsvisning (0.89.0): the lamps as they were before it, and how long it may stand still before it ends by itself
PREVIEW_SNAP = "hverdagsro_party_preview"
PREVIEW_IDLE = timedelta(minutes=30)
PLAYING_STATES = ("playing", "paused", "buffering")
# A menu to read (a picture or a PDF) is at most this big. It lies in the media folder only while the AI reads it.
MAX_MENU_FILE = 6_000_000
MENU_DIR = "hverdagsro-menu"
SNAPSHOT = "hverdagsro_party_light"
COLOR_MODES = {"hs", "xy", "rgb", "rgbw", "rgbww"}
PARTY_SCENES_ON = ("Fest", "Nytar")
# The party light: seconds between changes, the change's transition, and whether the white lamps go off (Beat).
LIGHT_PACE = {"glod": (20.0, 15.0), "bolge": (8.0, 6.0), "puls": (4.0, 2.0), "takt": (1.0, 0.3), "beat": (0.7, 0.0)}
MAX_BEAT_LAMPS = 8
WARM = [(28, 92), (16, 88), (8, 80), (35, 85), (350, 70)]
SATURATED = [(0, 100), (300, 100), (270, 100), (220, 100), (185, 100), (140, 100), (55, 100), (25, 100)]

DEFAULT: dict[str, Any] = {
    "active": False,
    "plan": None,
    "block": None,
    "since": None,
    "manual": None,
    "override": None,
    "applied": None,
    "said": [],
    "mode": "auto",
    "light": "puls",
    "godnat": False,
    "ended": None,
    "started": {},
    "speak": None,
    # 0.89.0: the playlist the party started last (it is not started again by a step with the same playlist)
    "playing": None,
    # 0.89.0: Forhåndsvisning {music, ai, at}: the party runs now, step by step, by hand
    "preview": None,
    # 0.91.15: Styr selv: the party stays on its step until the next is chosen by hand, and says nothing by itself
    "hold": False,
    # 0.92.0: the evening's log, the volumes Selskab set last and what the family changed since (so it is kept), and
    # since when no music has played (the end "Når musikken er slukket")
    "log": [],
    "vset": {},
    "vadj": {},
    "quiet": None,
    # 0.92.0: the party started by itself at its start, before its first step: the first step waits for its time
    "wait": False,
}


def _minutes(hhmm: str) -> int:
    h, m = hhmm.split(":")
    return int(h) * 60 + int(m)


def step_times(day: date, start: str, steps: list[dict[str, Any]]) -> list[tuple[datetime, dict[str, Any]]]:
    """The steps with their times, in order. A time before the party's start is the next day (after midnight)."""
    tz = dt_util.get_default_time_zone()
    first = _minutes(start)
    out = []
    for step in steps:
        minutes = _minutes(step["t"])
        when = datetime.combine(day, datetime.min.time(), tz) + timedelta(minutes=minutes)
        if minutes < first - 60:
            when += timedelta(days=1)
        out.append((when, step))
    out.sort(key=lambda x: x[0])
    return out


def block_date(plan: dict[str, Any], block: dict[str, Any]) -> str | None:
    """The date of the day the block lies on (a block on no day: the plan's only day)."""
    days = plan.get("days", [])
    day = next((d for d in days if d["id"] == block.get("day")), None)
    if day is None and len(days) == 1:
        day = days[0]
    return day.get("date") if day else None


def dishes_for(step: dict[str, Any], menu: list[dict[str, Any]]) -> list[dict[str, Any]]:
    courses = step.get("courses") or []
    return [d for d in menu if d.get("course") in courses]


def kind_for(step: dict[str, Any], menu: list[dict[str, Any]]) -> str:
    """What the AI says at a step, from what the step is."""
    title = (step.get("title") or "").lower()
    if dishes_for(step, menu):
        return "ret"
    if "velkomst" in title:
        return "velkomst"
    if "nedtælling" in title:
        return "nedtaelling"
    if "nytår" in title or "skål" in title:
        return "skaal"
    if step.get("check"):
        return "tak"
    return "plan"


# ---------------------------------------------------------------------------------------------- the words
LENGTH_WORDS = {"kort": "1-2 korte sætninger", "mellem": "3-4 sætninger", "lang": "en lille tale på 6-8 sætninger"}
TONE_WORDS = {
    "sjov": "sjov og varm, med et glimt i øjet",
    "hjertelig": "hjertelig og varm",
    "formel": "formel og høflig",
    "rim": "på rim, som et lille muntert vers",
}
KIND_WORDS = {
    "velkomst": "byd gæsterne velkommen",
    "plan": "fortæl kort, hvad aftenen byder på",
    "ret": "præsentér retten, der serveres nu",
    "skaal": "udbring en skål",
    "nedtaelling": "tæl de sidste ti sekunder ned til det nye år",
    "tak": "sig tak for i aften",
}
TEMPLATES = {
    "velkomst": "Velkommen til {name}. Hvor er det dejligt at se jer. Find en plads og noget at drikke.",
    "plan": "I aften står der: {plan}.",
    "ret": "Nu er det tid til {dish}. {desc} Velbekomme.",
    "skaal": "Hæv glasset: skål for jer alle, og godt nytår!",
    "nedtaelling": "Ti, ni, otte, syv, seks, fem, fire, tre, to, en: Godt nytår!",
    "tak": "Tak for i aften. Det har været en dejlig aften med jer. Kom godt hjem.",
}


# 0.88.0: a built scene's colours on the lamps; a lamp without colours gets the nearest white
LOOK_KELVIN = {
    "2200": 2200,
    "2700": 2700,
    "4000": 4000,
    "guld": 2200,
    "rod": 2200,
    "gron": 2700,
    "lilla": 2700,
    "pink": 2700,
    "bla": 4000,
}
LOOK_RGB = {
    "guld": [255, 176, 30],
    "rod": [229, 40, 40],
    "gron": [30, 180, 90],
    "lilla": [139, 108, 255],
    "pink": [255, 60, 200],
    "bla": [60, 110, 255],
}


def look_entities(hass: HomeAssistant, look: dict[str, Any]) -> dict[str, Any]:
    """scene.apply's entities for a built scene: each lamp as it can be (colour, white or only brightness)."""
    out: dict[str, Any] = {}
    for eid, lamp in look.items():
        state = hass.states.get(eid)
        if state is None or state.state in (STATE_UNAVAILABLE, STATE_UNKNOWN):
            continue
        if not lamp.get("on", True):
            out[eid] = {"state": "off"}
            continue
        modes = set(state.attributes.get("supported_color_modes") or [])
        e: dict[str, Any] = {"state": "on"}
        if modes - {"onoff"}:
            e["brightness"] = max(1, round(int(lamp.get("bri", 60)) * 255 / 100))
        c = str(lamp.get("c", "2700"))
        white = "color_temp" in modes or bool(modes & COLOR_MODES)
        lo = int(state.attributes.get("min_color_temp_kelvin") or 2000)
        hi = int(state.attributes.get("max_color_temp_kelvin") or 6500)
        if lamp.get("hs") and modes & COLOR_MODES:
            e["hs_color"] = list(lamp["hs"])
        elif lamp.get("k") and white:
            e["color_temp_kelvin"] = min(hi, max(lo, int(lamp["k"])))
        elif c in LOOK_RGB and modes & COLOR_MODES:
            e["rgb_color"] = LOOK_RGB[c]
        elif white:
            e["color_temp_kelvin"] = min(hi, max(lo, LOOK_KELVIN.get(c, 2700)))
        out[eid] = e
    return out


def merged(party: dict[str, Any], central: dict[str, Any] | None) -> dict[str, Any]:
    """The party with Planlægger > Selskab's settings (0.87.0): what has been set there is used, and the block's
    own speakers, lamps, scenes, AI and wifi only for the rest (parties made before 0.87.0)."""
    c = central or {}
    out = dict(party)
    scenes = dict(party.get("scenes") or {})
    scenes.update(c.get("scenes") or {})
    out["scenes"] = scenes
    for key in ("music", "lights", "ai", "wifi"):
        if key in c:
            out[key] = c[key]
    out["white_off"] = c.get("white_off", True)
    return out


def facts(plan: dict[str, Any], block: dict[str, Any], dish: dict[str, Any] | None) -> dict[str, str]:
    party = block["party"]
    steps = [s for s in party.get("steps") or [] if not s.get("check")]
    plan_line = ", ".join(f"kl. {s['t'].replace(':', '.')} {s.get('title', '').lower()}" for s in steps[1:6])
    return {
        "name": plan.get("title") or "aftenen",
        "plan": plan_line or "hygge",
        "dish": (dish or {}).get("name", "maden").lower(),
        "desc": (dish or {}).get("desc", ""),
    }


def template_text(kind: str, f: dict[str, str]) -> str:
    return re.sub(r"\s+", " ", TEMPLATES.get(kind, TEMPLATES["velkomst"]).format(**f)).strip()


def prompt(kind: str, tone: str, length: str, f: dict[str, str], menu: list[dict[str, Any]], again: int) -> str:
    dishes = "; ".join(f"{d.get('course')}: {d.get('name')} ({d.get('desc')})" for d in menu if d.get("name"))
    return (
        "Du er vært ved et selskab i et dansk hjem. Skriv det, der skal siges højt i højttalerne, på dansk. "
        f"Opgave: {KIND_WORDS.get(kind, KIND_WORDS['velkomst'])}. Tone: {TONE_WORDS.get(tone, TONE_WORDS['hjertelig'])}. "
        f"Længde: {LENGTH_WORDS.get(length, LENGTH_WORDS['mellem'])}. "
        f"Selskabet hedder: {f['name']}. Aftenens program: {f['plan']}. Menuen: {dishes or 'ikke oplyst'}. "
        + (f"Retten nu: {f['dish']} ({f['desc']}). " if kind == "ret" else "")
        + "Brug ingen navne på gæster, ingen emojis og ingen overskrifter. Svar kun med teksten."
        + (f" Skriv en ny udgave (nr. {again + 1}), anderledes end før." if again else "")
    )


# ---------------------------------------------------------------------------------------------- the party
class Party:
    """Carries out the family's party, and keeps its state for the screens."""

    def __init__(self, hass: HomeAssistant, family: Family) -> None:
        self.hass = hass
        self.family = family
        self._unsub: CALLBACK_TYPE | None = None
        self._light_task: asyncio.Task[None] | None = None
        self._light_on: str | None = None
        self._again = 0
        self._last_say: tuple[str, str | None] | None = None
        self._now: Callable[[], datetime] = dt_util.now
        self._break: asyncio.Task[None] | None = None
        # 0.92.0: Stop during a speech ends it, and the music comes back where it was
        self._hush = asyncio.Event()
        # 0.92.0: speeches made before they are said: (plan, block, step, kind) -> text
        self._ready: dict[tuple[str, str, str, str], str] = {}
        self._premaking: asyncio.Task[None] | None = None
        self._who: str | None = None

    # -------------------------------------------------------------------------------- state
    @property
    def data(self) -> dict[str, Any]:
        stored: dict[str, Any] = self.family.data.setdefault("party", {})
        for key, value in DEFAULT.items():
            stored.setdefault(key, json.loads(json.dumps(value)))
        return stored

    def _save(self) -> None:
        self.family.changed()

    def _log(self, kind: str, who: str | None = None, **params: Any) -> None:
        """0.92.0: a line in the evening's log (what Selskab did, and what was pressed and by whom). A preview is not
        logged."""
        d = self.data
        if d.get("preview"):
            return
        entry: dict[str, Any] = {"at": self._now().isoformat(timespec="seconds"), "k": kind, **params}
        if who:
            entry["who"] = who
        log = d.setdefault("log", [])
        log.append(entry)
        del log[:-LOG_MAX]
        self._save()

    def _central(self) -> dict[str, Any]:
        return self.family.data.get("settings", {}).get("party") or {}

    def _on_tv(self, entity_id: str) -> bool:
        """0.92.0: the speaker plays from the TV now (a soundbar's TV input): Selskab leaves it alone."""
        st = self.hass.states.get(entity_id)
        if st is None or st.state != "playing":
            return False
        source = str(st.attributes.get("source") or "").strip().lower()
        content = str(st.attributes.get("media_content_id") or "").lower()
        return source in TV_SOURCES or content.startswith(TV_CONTENT)

    def _night(self) -> float:
        """0.92.0: Dæmp om natten: the share of the volume after the chosen time (1 when it does not apply)."""
        night = self._central().get("night") or {}
        if not night.get("on"):
            return 1.0
        try:
            at = _minutes(str(night.get("at") or "23:00"))
        except ValueError:
            return 1.0
        now = self._now()
        m = now.hour * 60 + now.minute
        late = (m >= at or m < NIGHT_UNTIL) if at >= 12 * 60 else at <= m < NIGHT_UNTIL
        return 1 - int(night.get("less", 25)) / 100 if late else 1.0

    def _find(self, plan_id: str | None, block_id: str | None) -> tuple[dict[str, Any], dict[str, Any], date] | None:
        for plan in self.family.data["planner"]["plans"]:
            if plan["id"] != plan_id:
                continue
            for block in plan.get("blocks", []):
                if block["id"] == block_id and block.get("type") == "party" and block.get("party"):
                    day = self._day(plan, block)
                    central = self.family.data.get("settings", {}).get("party")
                    return plan, {**block, "party": merged(block["party"], central)}, day
        return None

    def _day(self, plan: dict[str, Any], block: dict[str, Any]) -> date:
        found = block_date(plan, block)
        if found:
            return date.fromisoformat(found)
        since = self.data.get("since")
        return datetime.fromisoformat(since).date() if since else self._now().date()

    def _schedule(self) -> tuple[dict[str, Any], dict[str, Any], list[tuple[datetime, dict[str, Any]]]] | None:
        found = self._find(self.data["plan"], self.data["block"])
        if not found:
            return None
        plan, block, day = found
        party = block["party"]
        return plan, block, step_times(day, party["start"], party.get("steps") or [])

    def _index(self, times: list[tuple[datetime, dict[str, Any]]]) -> int:
        now = self._now()
        by_time = 0
        for i, (when, _step) in enumerate(times):
            if when <= now:
                by_time = i
        manual = self.data.get("manual")
        if self.data.get("preview"):
            mi = next((i for i, (_w, s) in enumerate(times) if s["id"] == manual), 0)
            return max(0, mi)
        if manual:
            mi = next((i for i, (_w, s) in enumerate(times) if s["id"] == manual), -1)
            if mi >= 0 and (by_time <= mi or self.data.get("hold")):
                return mi
            # the schedule has passed the step chosen by hand
            self.data["manual"] = None
        return by_time

    def _waiting(self, times: list[tuple[datetime, dict[str, Any]]]) -> datetime | None:
        """0.92.0: a party that started by itself before its first step: the first step begins at its own time (Start
        nu begins it at once)."""
        d = self.data
        if not times or not d.get("wait") or d.get("preview") or d.get("manual") or d.get("applied"):
            return None
        first = times[0][0]
        return first if self._now() < first else None

    def current(self) -> tuple[dict[str, Any], dict[str, Any], dict[str, Any], str] | None:
        """The running party's plan, block, step and scene (the step's, or one chosen by hand)."""
        if not self.data["active"]:
            return None
        sched = self._schedule()
        if not sched or not sched[2]:
            return None
        plan, block, times = sched
        step = times[self._index(times)][1]
        override = self.data.get("override") or {}
        scene = str(override.get("scene") if override.get("step") == step["id"] else step.get("scene", "Hygge"))
        return plan, block, step, scene

    def party_on(self) -> bool:
        mode = self.data["mode"]
        if mode == "on":
            return True
        if mode == "off":
            return False
        if not self.data["active"]:
            return False
        sched = self._schedule()
        if sched and self._waiting(sched[2]):
            return False
        cur = self.current()
        return bool(cur and cur[3] in PARTY_SCENES_ON)

    def state(self) -> dict[str, Any]:
        """What the screens need (the plan itself is in the planner's data)."""
        d = self.data
        cur = self.current()
        speak = d.get("speak")
        if speak and speak.get("until") and speak["until"] < self._now().isoformat():
            speak = None
        sched = self._schedule() if d["active"] else None
        waiting = self._waiting(sched[2]) if sched else None
        return {
            "active": bool(d["active"] and cur),
            "plan": d["plan"],
            "block": d["block"],
            "since": d["since"],
            "step": cur[2]["id"] if cur else None,
            "manual": bool(d.get("manual")),
            "hold": bool(d.get("hold")),
            "scene": cur[3] if cur else None,
            "mode": d["mode"],
            "party": self.party_on(),
            "light": d["light"],
            "godnat": bool(d.get("godnat")),
            "speak": speak,
            "ended": d.get("ended"),
            "waiting": waiting.isoformat() if waiting else None,
            "log": list(d.get("log") or []),
            "preview": (
                {"music": pv.get("music", True), "ai": pv.get("ai", True), "light": pv.get("light", True)}
                if (pv := d.get("preview"))
                else None
            ),
        }

    # -------------------------------------------------------------------------------- running
    @callback
    def async_start(self) -> None:
        self._unsub = async_track_time_interval(self.hass, self._async_tick, TICK)
        self.hass.async_create_task(self._async_tick())

    @callback
    def async_stop(self) -> None:
        if self._unsub:
            self._unsub()
            self._unsub = None
        if self._light_task:
            self._light_task.cancel()
            self._light_task = None

    async def _async_tick(self, _now: datetime | None = None) -> None:
        try:
            await self._step()
        except Exception:
            _LOGGER.exception("Selskab: a step failed")

    def _due(self) -> tuple[dict[str, Any], dict[str, Any]] | None:
        """A party that should start by itself now."""
        now = self._now()
        for plan in self.family.data["planner"]["plans"]:
            if plan.get("kind") == "template" or plan.get("archived"):
                continue
            for block in plan.get("blocks", []):
                party = block.get("party") if block.get("type") == "party" else None
                if not party or not party.get("auto") or not party.get("steps"):
                    continue
                day = block_date(plan, block)
                if not day:
                    continue
                key = f"{plan['id']}:{block['id']}:{day}"
                if key in self.data["started"]:
                    continue
                times = step_times(date.fromisoformat(day), party["start"], party["steps"])
                begins = step_times(date.fromisoformat(day), party["start"], [{"t": party["start"]}])[0][0]
                first = min(times[0][0], begins)
                if first <= now < times[-1][0] + TAIL:
                    return plan, block
        return None

    async def _step(self) -> None:
        d = self.data
        if not d["active"]:
            due = self._due()
            if due:
                await self.async_begin(due[0]["id"], due[1]["id"], auto=True)
            return
        sched = self._schedule()
        if not sched or not sched[2]:
            await self.async_end(sleep=False)
            return
        _plan, block, times = sched
        pv = d.get("preview")
        if pv and self._now() - datetime.fromisoformat(pv["at"]) > PREVIEW_IDLE:
            await self.async_end(sleep=True)
            return
        if not pv:
            why = self._over(block, times)
            if why:
                await self.async_end(sleep=False, why=why)
                return
        if self._waiting(times):
            # 0.92.0: the first step begins at its own time, not when the party starts
            await self._sync_light()
            return
        i = self._index(times)
        step = times[i][1]
        if d.get("applied") != step["id"]:
            previous = next((s for _w, s in times if s["id"] == d.get("applied")), None)
            d["applied"] = step["id"]
            d["override"] = None
            self._save()
            hand = bool(d.get("manual")) and d["manual"] == step["id"]
            self._log("step", self._who if hand else None, n=step.get("title") or "", hand=hand)
            await self._apply(block, step, previous)
            self._premake(block, times, i)
        await self._sync_light()

    def _over(self, block: dict[str, Any], times: list[tuple[datetime, dict[str, Any]]]) -> str | None:
        """0.92.0: whether the party is over now: 3 hours after its last step, at its own end time, or when no music
        has played for a while after its last step (Slutter)."""
        now, last = self._now(), times[-1][0]
        end = block["party"].get("end") or {}
        mode = end.get("mode") or "tail"
        if mode == "time" and end.get("t"):
            at = step_times(times[0][0].date(), block["party"]["start"], [{"t": end["t"]}])[0][0]
            if at > times[0][0] and now >= at:
                return "time"
        if now > last + TAIL:
            return "tail"
        if mode == "quiet" and now >= last:
            players = [p for p in block["party"].get("music") or [] if self._usable(p)]
            playing = any(
                (st := self.hass.states.get(p)) is not None and st.state == "playing" and not self._on_tv(p)
                for p in players
            )
            d = self.data
            if playing or not players:
                if d.get("quiet"):
                    d["quiet"] = None
                    self._save()
            elif not d.get("quiet"):
                d["quiet"] = now.isoformat()
                self._save()
            elif now - datetime.fromisoformat(d["quiet"]) >= QUIET:
                return "quiet"
        return None

    async def _apply(self, block: dict[str, Any], step: dict[str, Any], previous: dict[str, Any] | None) -> None:
        party = block["party"]
        pv = self.data.get("preview") or {}
        music = pv.get("music", True)
        light = pv.get("light", True)
        if step.get("pause"):
            if music:
                ids = [p for p in party.get("music") or [] if self._usable(p) and not self._on_tv(p)]
                await self._call("media_player", "media_pause", {"entity_id": ids})
                self._log("pause")
        elif previous is None or previous.get("pause") or previous.get("scene") != step.get("scene"):
            await self.apply_scene(party, step.get("scene", "Hygge"), with_music=music, with_light=light)
        if step.get("say") and pv and not pv.get("ai", True):
            pass
        elif step.get("say") and self.data.get("hold"):
            pass  # 0.91.15: Styr selv: Præsentér is pressed by hand
        elif step.get("say") and step["id"] not in self.data["said"]:
            self.data["said"].append(step["id"])
            self._save()
            menu = party.get("menu") or []
            dishes = dishes_for(step, menu)
            await self.async_say(kind_for(step, menu), dishes[0]["id"] if dishes else None)

    async def apply_scene(
        self, party: dict[str, Any], scene: str, with_music: bool = True, with_light: bool = True
    ) -> None:
        """The scene's light scene, and its playlist on the party's speakers at its volume.
        0.89.0: a playlist that already plays (the step before had the same one, or the step before paused it) goes on
        where it is; it is not started from the beginning again."""
        cfg = (party.get("scenes") or {}).get(scene) or {}
        if not with_light:
            pass
        elif cfg.get("look"):
            await self.async_look(cfg["look"])
        elif cfg.get("scene"):
            await self._call("scene", "turn_on", {"entity_id": cfg["scene"]})
        usable = [p for p in party.get("music") or [] if self._usable(p)]
        # 0.92.0: a speaker that plays from the TV is left alone (no playlist, no volume)
        tv = [p for p in usable if self._on_tv(p)]
        players = [p for p in usable if p not in tv]
        if with_music and tv:
            self._log("tv", ids=tv)
        if not players or not with_music:
            return
        playing = self.data.get("playing") or {}
        lead = self.hass.states.get(players[0])
        # 0.92.0: the playlist goes on where it is, also after a pause and when the first speaker went to the TV
        going = bool(cfg.get("uri") and playing.get("uri") == cfg["uri"] and lead and lead.state in PLAYING_STATES)
        if going:
            members = set((lead.attributes.get("group_members") if lead else None) or [players[0]])
            if len(players) > 1 and not set(players) <= members:
                await self._call("media_player", "join", {"entity_id": players[0], "group_members": players[1:]})
            stopped = [p for p in players if (st := self.hass.states.get(p)) is None or st.state != "playing"]
            if stopped:
                await self._call("media_player", "media_play", {"entity_id": players})
                self._log("resume_music")
        elif cfg.get("uri"):
            from .music import music

            account = cfg.get("account") or await self._account()
            leader, rest = players[0], players[1:]
            if rest:
                await self._call("media_player", "join", {"entity_id": leader, "group_members": rest})
            if account:
                try:
                    await music(self.hass).play(account, leader, cfg["uri"], "stop")
                    self.data["playing"] = {"uri": cfg["uri"], "leader": leader}
                    self._save()
                    self._log("play", n=cfg.get("name") or "")
                except (HomeAssistantError, TimeoutError) as err:
                    _LOGGER.warning("Selskab: the playlist could not start: %s", err)
        else:
            await self._call("media_player", "media_play", {"entity_id": players})
        await self._volumes(cfg, players)

    async def _volumes(self, cfg: dict[str, Any], players: list[str]) -> None:
        """Each speaker at the scene's volume (0.91.12: its own, vols, else the scene's one, vol, else as it is).
        0.92.0: lower at night (Dæmp om natten), and what the family turned up or down since Selskab set it last is
        kept for the rest of the evening."""
        d = self.data
        vols = cfg.get("vols") or {}
        night = self._night()
        vset: dict[str, int] = d.setdefault("vset", {})
        vadj: dict[str, int] = d.setdefault("vadj", {})
        speaking = bool(self._break and not self._break.done())
        by: dict[int, list[str]] = {}
        for p in players:
            v = vols.get(p, cfg.get("vol"))
            if v is None:
                continue
            st = self.hass.states.get(p)
            level = st.attributes.get("volume_level") if st else None
            if p in vset and isinstance(level, (int, float)) and not speaking:
                now = round(float(level) * 100)
                if abs(now - vset[p]) >= 2:
                    vadj[p] = vadj.get(p, 0) + now - vset[p]
            want = max(0, min(100, round(int(v) * night) + vadj.get(p, 0)))
            vset[p] = want
            by.setdefault(want, []).append(p)
        if not by:
            return
        self._save()
        for v, ids in by.items():
            await self._call("media_player", "volume_set", {"entity_id": ids, "volume_level": v / 100})
        self._log("vol", v={p: v for v, ids in by.items() for p in ids})

    async def async_look(self, look: dict[str, Any]) -> None:
        """A built scene on the lamps now (a scene, and Prøv på lamperne)."""
        entities = look_entities(self.hass, look)
        if entities:
            await self._call("scene", "apply", {"entities": entities, "transition": 2})

    async def _account(self) -> str | None:
        from .spotify import spotify

        entries = spotify(self.hass).entries()
        return entries[0].entry_id if entries else None

    def _usable(self, entity_id: str) -> bool:
        state = self.hass.states.get(entity_id)
        return bool(state and state.state not in (STATE_UNAVAILABLE, STATE_UNKNOWN))

    async def _call(self, domain: str, service: str, data: dict[str, Any], blocking: bool = True) -> None:
        if "entity_id" in data and not data["entity_id"]:
            return
        try:
            await self.hass.services.async_call(domain, service, data, blocking=blocking)
        except (HomeAssistantError, ValueError) as err:
            _LOGGER.warning("Selskab: %s.%s failed: %s", domain, service, err)

    # -------------------------------------------------------------------------------- from the screens
    async def async_begin(
        self,
        plan_id: str,
        block_id: str,
        preview: dict[str, Any] | None = None,
        who: str | None = None,
        auto: bool = False,
    ) -> None:
        self._who = who
        found = self._find(plan_id, block_id)
        if not found:
            raise HomeAssistantError("no such party")
        _plan, block, day = found
        d = self.data
        await self._stop_light()
        if preview is not None:
            # the lamps the party can touch, as they are now, so they come back when the preview ends
            lamps = self._party_lamps(block["party"])
            if lamps:
                await self._call("scene", "create", {"scene_id": PREVIEW_SNAP, "snapshot_entities": lamps})
        first = preview.pop("step", None) if preview else None
        d.update(
            active=True,
            plan=plan_id,
            block=block_id,
            since=self._now().isoformat(),
            manual=first,
            override=None,
            applied=None,
            said=[],
            godnat=False,
            ended=None,
            speak=None,
            playing=None,
            preview=preview,
            # 0.91.11: a party begins with party mode following its scenes, not left on from the Party button
            mode="auto",
            # 0.92.0: and without Styr selv or the party light left from the last party
            hold=False,
            light=DEFAULT["light"],
            vset={},
            vadj={},
            quiet=None,
            wait=auto and preview is None,
        )
        self._ready.clear()
        d.pop("before", None)
        if preview is None:
            d["log"] = []
            self._log("start", self._who)
            d["started"][f"{plan_id}:{block_id}:{day.isoformat()}"] = self._now().date().isoformat()
            # only the last 20 starts are remembered
            d["started"] = dict(list(d["started"].items())[-20:])
        self._save()
        await self._step()
        self._who = None

    def _party_lamps(self, party: dict[str, Any]) -> list[str]:
        """Every lamp the party's scenes and party light can change."""
        lamps: set[str] = set(party.get("lights") or [])
        for cfg in (party.get("scenes") or {}).values():
            lamps.update((cfg or {}).get("look") or {})
            sc = self.hass.states.get(str((cfg or {}).get("scene") or ""))
            if sc:
                lamps.update(x for x in sc.attributes.get("entity_id") or [] if str(x).startswith("light."))
        return sorted(x for x in lamps if self._usable(x))

    async def async_preview(
        self, plan_id: str, block_id: str, step: str | None, music: bool = True, ai: bool = True, light: bool = True
    ) -> None:
        """Forhåndsvisning (0.89.0): the party runs now, step by step by hand, on the real lamps and speakers and
        screens. It is not counted as started, and the lamps come back as they were when it ends."""
        d = self.data
        if d["active"] and not d.get("preview"):
            raise HomeAssistantError("a party is running")
        options = {"music": music, "ai": ai, "light": light, "at": self._now().isoformat()}
        if not d["active"] or d["plan"] != plan_id or d["block"] != block_id:
            if d["active"]:
                await self.async_end(sleep=True)
            await self.async_begin(plan_id, block_id, {**options, "step": step})
            return
        if d["preview"].get("music", True) and not music:
            found = self._find(plan_id, block_id)
            await self._call(
                "media_player", "media_pause", {"entity_id": found[1]["party"].get("music") or [] if found else []}
            )
        light_off = d["preview"].get("light", True) and not light
        d["preview"] = options
        self._save()
        if light_off:
            # 0.91.2: the light was taken out of the preview: the lamps go back as they were
            await self._stop_light()
            if self.hass.states.get(f"scene.{PREVIEW_SNAP}"):
                await self._call("scene", "turn_on", {"entity_id": f"scene.{PREVIEW_SNAP}", "transition": 2})
        if step:
            d["said"] = []
            await self.async_set(step=step)

    async def async_end(self, sleep: bool, why: str | None = None, who: str | None = None) -> None:
        d = self.data
        if not d["active"]:
            return
        self._log("end", who, why=why or ("sleep" if sleep else "hand"))
        players: list[str] = []
        found = self._find(d["plan"], d["block"])
        if found:
            players = found[1]["party"].get("music") or []
        preview = d.get("preview")
        d.update(
            active=False, ended=None if preview else self._now().isoformat(), godnat=False, speak=None, preview=None
        )
        d["playing"] = None
        # 0.92.0: Styr selv and Party do not stay on after the party (they would be on at the next one); Fortryd
        # takes them back
        d["before"] = {k: d.get(k) for k in ("hold", "manual", "mode", "light")}
        d.update(hold=False, manual=None, mode="auto", light=DEFAULT["light"], quiet=None)
        self._ready.clear()
        self._save()
        await self._stop_light()
        if preview and self.hass.states.get(f"scene.{PREVIEW_SNAP}"):
            await self._call("scene", "turn_on", {"entity_id": f"scene.{PREVIEW_SNAP}", "transition": 2})
        if sleep or (preview and preview.get("music", True)):
            await self._call("media_player", "media_pause", {"entity_id": players})

    async def async_resume(self, who: str | None = None) -> bool:
        """Take an ended party back (Fortryd), shortly after it ended."""
        d = self.data
        if d["active"] or not d.get("ended") or not self._find(d["plan"], d["block"]):
            return False
        if self._now() - datetime.fromisoformat(d["ended"]) > UNDO:
            return False
        d.update(active=True, ended=None, **(d.pop("before", None) or {}))
        self._log("resume", who)
        await self._sync_light()
        return True

    async def async_set(self, who: str | None = None, **changes: Any) -> None:
        """A step or scene chosen by hand, party mode, the party light, the Godnat check."""
        d = self.data
        cur = self.current()
        self._who = who
        if "step" in changes:
            d["manual"] = changes["step"] or None
            d["override"] = None
        # 0.91.15: Styr selv holds the step now (chosen by hand from here on)
        if "hold" in changes:
            d["hold"] = bool(changes["hold"])
            if d["hold"] and cur and not d.get("manual"):
                d["manual"] = cur[2]["id"]
        if "scene" in changes and cur:
            d["override"] = {"scene": changes["scene"], "step": cur[2]["id"]}
        was = self.party_on()
        for key in ("mode", "light", "godnat"):
            if key in changes:
                d[key] = changes[key]
        # 0.91.2: Party switched on by hand starts with the party light off; it lights only when a light is chosen
        if "mode" in changes and "light" not in changes and not was and self.party_on():
            d["light"] = "fra"
        self._save()
        if d["active"]:
            if "hold" in changes:
                self._log("hold", who, on=d["hold"])
                sched = self._schedule()
                if d["hold"] and sched and cur:
                    self._premake(cur[1], sched[2], self._index(sched[2]))
            if "scene" in changes and cur:
                self._log("scene", who, n=changes["scene"])
            if "mode" in changes:
                self._log("mode", who, v=changes["mode"])
            if "light" in changes:
                self._log("light", who, v=changes["light"])
        if "scene" in changes and cur:
            pv = d.get("preview") or {}
            await self.apply_scene(
                cur[1]["party"],
                changes["scene"],
                with_music=pv.get("music", True),
                with_light=pv.get("light", True),
            )
        if "step" in changes:
            await self._step()
        self._who = None
        await self._sync_light()

    # -------------------------------------------------------------------------------- the AI
    async def text_for(
        self, plan: dict[str, Any], block: dict[str, Any], kind: str, dish_id: str | None, again: int = 0
    ) -> str:
        party = block["party"]
        menu = party.get("menu") or []
        dish = next((x for x in menu if x["id"] == dish_id), menu[0] if menu else None)
        f = facts(plan, block, dish)
        ai = party.get("ai") or {}
        task = ai.get("task") or next(iter(sorted(self.hass.states.async_entity_ids("ai_task"))), None)
        if task:
            try:
                async with asyncio.timeout(AI_TIMEOUT):
                    result = await self.hass.services.async_call(
                        "ai_task",
                        "generate_data",
                        {
                            "task_name": "Selskab",
                            "entity_id": task,
                            "instructions": prompt(
                                kind, ai.get("tone", "hjertelig"), ai.get("len", "mellem"), f, menu, again
                            ),
                        },
                        blocking=True,
                        return_response=True,
                    )
                text = str((result or {}).get("data") or "").strip().strip('"')
                if text:
                    return text[:1500]
            except (HomeAssistantError, TimeoutError, ValueError) as err:
                _LOGGER.warning("Selskab: the AI did not answer: %s", err)
        return template_text(kind, f)

    async def async_say(
        self,
        kind: str,
        dish_id: str | None = None,
        again: bool = False,
        plan_id: str | None = None,
        block_id: str | None = None,
        who: str | None = None,
    ) -> str:
        """Say it now on the party's speakers (or a plan's, from Planlægger's Hør den).
        0.92.0: the screens see it being made (prep), being said (say) or why it could not be said (fail); the speech
        is made before the music stops, and a speaker that plays from the TV is left alone."""
        found = self._find(plan_id or self.data["plan"], block_id or self.data["block"])
        if not found:
            raise HomeAssistantError("no such party")
        plan, block, _day = found
        self._again = self._again + 1 if again else 0
        if again and self._last_say:
            kind, dish_id = self._last_say
        cur = self.current() if not plan_id else None
        step = cur[2] if cur and cur[1]["id"] == block["id"] else None
        menu = block["party"].get("menu") or []
        if dish_id is None and step is not None and kind == "ret":
            dishes = dishes_for(step, menu)
            dish_id = dishes[0]["id"] if dishes else None
        self._last_say = (kind, dish_id)
        ai = block["party"].get("ai") or {}
        voice = ai.get("voice") or ""
        if self._break and not self._break.done():
            self._fail("busy", who, voice)
            return ""
        self.data["speak"] = {
            "text": "",
            "who": voice,
            "phase": "prep",
            "until": (self._now() + timedelta(seconds=PREP_TIMEOUT + AI_TIMEOUT)).isoformat(),
        }
        self._save()
        key = (plan["id"], block["id"], step["id"] if step else "", kind)
        text = None if again else self._ready.pop(key, None)
        if text is None:
            text = await self.text_for(plan, block, kind, dish_id, self._again)
        asked = [p for p in (ai.get("speakers") or block["party"].get("music") or []) if self._usable(p)]
        speakers = [p for p in asked if not self._on_tv(p)]
        engine = ai.get("tts") or next(iter(sorted(self.hass.states.async_entity_ids("tts"))), None)
        if not engine:
            self._fail("tts", who, voice, text)
            return text
        if not speakers:
            if asked:
                self._log("tv", ids=asked)
            self._fail("tv" if asked else "speakers", who, voice, text)
            return text
        night = self._night()
        volume = None if ai.get("vol") is None else round(int(ai["vol"]) * night)
        vols = {p: round(int(v) * night) for p, v in (ai.get("vols") or {}).items()} or None
        seconds = min(90, 2 + len(text.split()) / 2.4)

        def ready() -> None:
            self.data["speak"] = {
                "text": text,
                "who": voice,
                "phase": "say",
                "until": (self._now() + timedelta(seconds=seconds + 3)).isoformat(),
            }
            self._log("say", who, n=kind, v={p: (vols or {}).get(p, volume) for p in speakers})

        why = await self._speak(engine, voice, text, speakers, volume, vols, ready=ready)
        if why:
            self._fail(why, who, voice, text)
        return text

    def _fail(self, why: str, who: str | None, voice: str, text: str = "") -> None:
        """0.92.0: the speech could not be said: the screens say why for a little while."""
        self.data["speak"] = {
            "text": text,
            "who": voice,
            "phase": "fail",
            "why": why,
            "until": (self._now() + FAIL_SHOW).isoformat(),
        }
        self._log("sayfail", who, why=why)

    def _premake(self, block: dict[str, Any], times: list[tuple[datetime, dict[str, Any]]], i: int) -> None:
        """0.92.0: the next speeches are made while the party goes on (the step now, when Styr selv waits for
        Præsentér, and the next step with ✦), so Præsentér only has to play them."""
        if self.data.get("preview") or (self._premaking and not self._premaking.done()):
            return
        party = block["party"]
        menu = party.get("menu") or []
        want = []
        for j in (i, i + 1):
            if j < len(times) and times[j][1].get("say") and times[j][1]["id"] not in self.data["said"]:
                want.append(times[j][1])
        if not want:
            return
        plan_id, block_id = self.data["plan"], self.data["block"]

        async def make() -> None:
            found = self._find(plan_id, block_id)
            if not found:
                return
            plan, blk, _day = found
            ai = blk["party"].get("ai") or {}
            engine = ai.get("tts") or next(iter(sorted(self.hass.states.async_entity_ids("tts"))), None)
            for step in want:
                kind = kind_for(step, menu)
                key = (plan_id, block_id, step["id"], kind)
                if key in self._ready:
                    continue
                dishes = dishes_for(step, menu)
                text = await self.text_for(plan, blk, kind, dishes[0]["id"] if dishes else None)
                self._ready[key] = text
                media_id = self._media_id(engine, ai.get("voice") or "", text) if engine else None
                if media_id:
                    await self._prepare(media_id)

        self._premaking = self.hass.async_create_background_task(make(), "hverdagsro party speech")

    def _media_id(self, engine: str, voice: str, text: str) -> str | None:
        from homeassistant.components.tts import generate_media_source_id

        options = {"voice": voice} if voice else None
        for language in ("da-DK", "da", None):
            try:
                return generate_media_source_id(self.hass, text, engine, language=language, options=options, cache=True)
            except HomeAssistantError as err:
                _LOGGER.debug("Selskab: %s cannot speak %s: %s", engine, language, err)
        return None

    async def _prepare(self, media_id: str) -> bool:
        """0.92.0: the speech is made now (and kept), before the music stops, so the speaker can play it at once."""
        from homeassistant.components import tts

        get = getattr(tts, "async_get_media_source_audio", None)
        if get is None:
            return True
        try:
            async with asyncio.timeout(PREP_TIMEOUT):
                await get(self.hass, media_id)
        except (HomeAssistantError, TimeoutError, ValueError, KeyError) as err:
            _LOGGER.warning("Selskab: the speech could not be made: %s", err)
            return False
        return True

    async def _speak(
        self,
        engine: str,
        voice: str,
        text: str,
        speakers: list[str],
        volume: int | None = None,
        vols: dict[str, int] | None = None,
        ready: Callable[[], None] | None = None,
    ) -> str | None:
        """Say the text on the speakers; None when it is being said, else why not (audio, busy)."""
        media_id = self._media_id(engine, voice, text)
        if media_id is None:
            _LOGGER.warning("Selskab: %s cannot speak Danish", engine)
            return "audio"
        # 0.91.16: on Sonos the music pauses, the voice is played as a song at its volume, and the music comes back.
        # A Sonos announcement is a clip the speaker fetches itself, and a long AI text is not made in time for it.
        sonos = [p for p in speakers if self._platform(p) == "sonos"]
        if sonos and self._break and not self._break.done():
            _LOGGER.info("Selskab: a message is already being said")
            return "busy"
        if not await self._prepare(media_id):
            return "audio"
        if ready:
            ready()
        if sonos:
            self._hush = asyncio.Event()
            self._break = self.hass.async_create_task(self._say_break(sonos, media_id, volume, vols or {}, text))
            speakers = [p for p in speakers if p not in sonos]
            if not speakers:
                return None
        # 0.91.15: each speaker at its own voice volume (vols), else the voice's one volume
        by: dict[int | None, list[str]] = {}
        for p in speakers:
            v = (vols or {}).get(p, volume)
            by.setdefault(None if v is None else int(v), []).append(p)
        for vol_, ids in by.items():
            await self._say_on(ids, media_id, vol_)
        return None

    def _platform(self, entity_id: str) -> str | None:
        from homeassistant.helpers import entity_registry as er

        entry = er.async_get(self.hass).async_get(entity_id)
        return entry.platform if entry else None

    def _coordinator(self, entity_id: str) -> str:
        """The Sonos group's first speaker, which plays for the whole group."""
        st = self.hass.states.get(entity_id)
        members = (st.attributes.get("group_members") if st else None) or []
        return members[0] if members and isinstance(members[0], str) else entity_id

    async def _wait(self, seconds: float, until: Callable[[], bool]) -> None:
        """Wait until the test holds, Stop is pressed, or the time is up."""
        with contextlib.suppress(TimeoutError):
            async with asyncio.timeout(seconds):
                while not until() and not self._hush.is_set():
                    await asyncio.sleep(0.5)

    async def _say_break(
        self, speakers: list[str], media_id: str, volume: int | None, vols: dict[str, int], text: str = ""
    ) -> None:
        """Pause, the voice at its volume, then the music as it was (Sonos snapshot and restore).
        0.92.0: Stop ends the voice and the music comes back where it was; music that does not come back after the
        restore is started again."""
        heads = list(dict.fromkeys(self._coordinator(p) for p in speakers))
        keep = list(dict.fromkeys([*heads, *speakers]))
        lead = heads[0]
        was = [h for h in heads if (st := self.hass.states.get(h)) is not None and st.state == "playing"]
        await self._call("sonos", "snapshot", {"entity_id": keep, "with_group": True})
        try:
            await self._call("media_player", "media_pause", {"entity_id": heads})
            for p in speakers:
                v = vols.get(p, volume)
                if v is not None:
                    await self._call("media_player", "volume_set", {"entity_id": p, "volume_level": int(v) / 100})
            await self._call(
                "media_player",
                "play_media",
                {"entity_id": heads, "media_content_id": media_id, "media_content_type": "music"},
            )

            def state() -> str | None:
                st = self.hass.states.get(lead)
                return st.state if st else None

            await self._wait(30, lambda: state() == "playing")
            await self._wait(300, lambda: state() != "playing")
            if not self._hush.is_set():
                await asyncio.sleep(0.5)
        finally:
            await self._call("sonos", "restore", {"entity_id": keep, "with_group": True})
            sp = self.data.get("speak") or {}
            if sp.get("phase") == "say" and sp.get("text") == text:
                self.data["speak"] = None
                self._save()
            if not self._hush.is_set():
                self._log("said")
        if was:
            await asyncio.sleep(2)
            gone = [h for h in was if (st := self.hass.states.get(h)) is None or st.state != "playing"]
            if gone:
                await self._call("media_player", "media_play", {"entity_id": gone})

    async def _say_on(self, speakers: list[str], media_id: str, volume: int | None) -> None:
        await self._call(
            "media_player",
            "play_media",
            {
                "entity_id": speakers,
                "media_content_id": media_id,
                "media_content_type": "music",
                "announce": True,
                # 0.91.14: the announcement's own volume (Sonos: 0-100), not the room's music volume
                **({"extra": {"volume": int(volume)}} if volume is not None else {}),
            },
            blocking=False,
        )

    async def async_menu(self, page: str | None, image: str | None, mime: str | None) -> list[dict[str, Any]]:
        """The dishes of a menu, read by the AI from a page's text or a picture (a media-source id)."""
        task = next(iter(sorted(self.hass.states.async_entity_ids("ai_task"))), None)
        if not task:
            raise HomeAssistantError("no AI Task entity")
        ask = (
            "Læs menuen og svar kun med JSON: en liste af retter med felterne course (en af "
            + ", ".join(PARTY_COURSES)
            + "), name (kort, på dansk) og desc (én kort linje på dansk). Højst 8 retter. "
            "Er der flere menuer, så tag den første med tre retter."
        )
        data: dict[str, Any] = {"task_name": "Selskab menu", "entity_id": task, "instructions": ask}
        if page:
            data["instructions"] = ask + "\n\nSiden:\n" + page[:18_000]
        if image:
            data["attachments"] = [{"media_content_id": image, "media_content_type": mime or "image/jpeg"}]
        async with asyncio.timeout(60):
            result = await self.hass.services.async_call(
                "ai_task", "generate_data", data, blocking=True, return_response=True
            )
        return parse_menu(str((result or {}).get("data") or ""))

    async def async_menu_file(self, raw: bytes, mime: str) -> list[dict[str, Any]]:
        """A menu from a picture or PDF: it is put in the media folder for the AI to read, and removed again."""
        if len(raw) > MAX_MENU_FILE:
            raise HomeAssistantError("the file is too big")
        dirs = self.hass.config.media_dirs
        if not dirs:
            raise HomeAssistantError("Home Assistant has no media folder")
        key, root = next(iter(dirs.items()))
        ext = {"image/png": "png", "image/webp": "webp", "application/pdf": "pdf"}.get(mime, "jpg")
        name = f"{secrets.token_hex(12)}.{ext}"
        folder = Path(root) / MENU_DIR
        path = folder / name

        def write() -> None:
            folder.mkdir(parents=True, exist_ok=True)
            path.write_bytes(raw)

        def remove() -> None:
            path.unlink(missing_ok=True)
            with contextlib.suppress(OSError):
                folder.rmdir()

        await self.hass.async_add_executor_job(write)
        try:
            return await self.async_menu(None, f"media-source://media_source/{key}/{MENU_DIR}/{name}", mime)
        finally:
            await self.hass.async_add_executor_job(remove)

    async def async_announce(self, text: str, speakers: list[str]) -> list[str]:
        """0.91.9: say a message on the chosen speakers (the + sheet's "sig ..."), with the parties' voice."""
        ai = (self.family.data.get("settings", {}).get("party") or {}).get("ai") or {}
        engine = ai.get("tts") if ai.get("tts") and self.hass.states.get(ai["tts"]) else None
        engine = engine or next(iter(sorted(self.hass.states.async_entity_ids("tts"))), None)
        if not engine:
            raise HomeAssistantError("no tts")
        usable = [p for p in speakers if p.startswith("media_player.") and self._usable(p)]
        if not usable:
            raise HomeAssistantError("no speakers")
        await self._speak(engine, ai.get("voice") or "", text, usable, ai.get("vol", 45), ai.get("vols"))
        return usable

    async def async_voicetest(self, who: str | None = None) -> list[str]:
        """0.92.0: Prøv stemmen: a short sentence on the voice's speakers at the voice's volume (and the night's)."""
        c = self._central()
        ai = c.get("ai") or {}
        engine = ai.get("tts") if ai.get("tts") and self.hass.states.get(ai["tts"]) else None
        engine = engine or next(iter(sorted(self.hass.states.async_entity_ids("tts"))), None)
        if not engine:
            raise HomeAssistantError("no tts")
        speakers = [p for p in (ai.get("speakers") or c.get("music") or []) if self._usable(p) and not self._on_tv(p)]
        if not speakers:
            raise HomeAssistantError("no speakers")
        night = self._night()
        volume = round(int(ai.get("vol", 45)) * night)
        vols = {p: round(int(v) * night) for p, v in (ai.get("vols") or {}).items()} or None
        why = await self._speak(engine, ai.get("voice") or "", "Sådan lyder stemmen i aften.", speakers, volume, vols)
        if why:
            raise HomeAssistantError(f"the voice could not be said: {why}")
        if self.data["active"]:
            self._log("say", who, n="test", v={p: (vols or {}).get(p, volume) for p in speakers})
        return speakers

    async def async_hush(self, who: str | None = None) -> None:
        """Stop the speech. 0.92.0: on Sonos the voice ends and the music comes back where it was (it is not started
        from the beginning again); other speakers stop the announcement."""
        self.data["speak"] = None
        self._save()
        if self.data["active"]:
            self._log("hush", who)
        if self._break and not self._break.done():
            self._hush.set()
            return
        found = self._find(self.data["plan"], self.data["block"])
        if not found:
            return
        party = found[1]["party"]
        asked = (party.get("ai") or {}).get("speakers") or party.get("music") or []
        speakers = [p for p in asked if self._usable(p) and not self._on_tv(p) and self._platform(p) != "sonos"]
        if not speakers:
            return
        await self._call("media_player", "media_stop", {"entity_id": speakers})
        cur = self.current()
        if cur and not cur[2].get("pause"):
            music = [p for p in party.get("music") or [] if p in speakers]
            await self._call("media_player", "media_play", {"entity_id": music})

    # -------------------------------------------------------------------------------- the party light
    def _lamps(self) -> list[str]:
        found = self._find(self.data["plan"], self.data["block"]) if self.data["active"] else None
        if found:
            lamps = found[1]["party"].get("lights") or []
        else:
            # 0.91.2: Party on Musik without a party uses the shared party lamps (Planlægger, Selskab)
            lamps = (self.family.data.get("settings", {}).get("party") or {}).get("lights") or []
        return [x for x in lamps if self._usable(x)]

    def _colour(self, entity_id: str) -> bool:
        state = self.hass.states.get(entity_id)
        modes = set(state.attributes.get("supported_color_modes") or []) if state else set()
        return bool(modes & COLOR_MODES)

    async def _sync_light(self) -> None:
        mode = self.data["light"]
        no_light = (self.data.get("preview") or {}).get("light", True) is False
        want = mode if (mode in LIGHT_PACE and not no_light and self.party_on() and self._lamps()) else None
        if want == self._light_on:
            return
        await self._stop_light()
        if want:
            lamps = self._lamps()
            await self._call("scene", "create", {"scene_id": SNAPSHOT, "snapshot_entities": lamps})
            self._light_on = want
            self._light_task = self.hass.async_create_background_task(
                self._light_loop(want, lamps), "hverdagsro party light"
            )

    async def _stop_light(self) -> None:
        if self._light_task:
            self._light_task.cancel()
            self._light_task = None
        if self._light_on:
            self._light_on = None
            if self.hass.states.get(f"scene.{SNAPSHOT}"):
                await self._call("scene", "turn_on", {"entity_id": f"scene.{SNAPSHOT}", "transition": 2})

    async def _light_loop(self, mode: str, lamps: list[str]) -> None:
        pace, transition = LIGHT_PACE[mode]
        colour = [x for x in lamps if self._colour(x)]
        white = [x for x in lamps if x not in colour]
        found = self._find(self.data["plan"], self.data["block"])
        white_off = found[1]["party"].get("white_off", True) if found else True
        if mode == "beat":
            colour = colour[:MAX_BEAT_LAMPS]
            if white_off:
                await self._call("light", "turn_off", {"entity_id": white}, blocking=False)
            white = []
        elif white_off:
            # Kun lamper med farver: the white lamps are left as they are
            white = []
        palette = WARM if mode == "glod" else SATURATED
        tick = 0
        while True:
            calls = []
            for n, lamp in enumerate(colour):
                hue, sat = palette[(tick + n * 3) % len(palette)]
                data: dict[str, Any] = {"entity_id": lamp, "hs_color": [hue, sat], "transition": transition}
                if mode == "puls":
                    data["brightness_pct"] = 100 if tick % 2 == 0 else 45
                elif mode == "beat":
                    data["brightness_pct"] = 100 if (tick + n) % 2 == 0 else 20
                elif mode == "glod":
                    data["brightness_pct"] = 55
                calls.append(self._call("light", "turn_on", data, blocking=False))
            if white and mode in ("puls", "takt"):
                calls.append(
                    self._call(
                        "light",
                        "turn_on",
                        {"entity_id": white, "brightness_pct": 70 if tick % 2 else 35, "transition": transition},
                        blocking=False,
                    )
                )
            await asyncio.gather(*calls)
            tick += 1
            await asyncio.sleep(pace * (1 + random.uniform(-0.05, 0.05)) if mode == "glod" else pace)


# wifi or qr as a word of the name (not letters inside another word); HACS' own files are skipped
WIFI_NAME = re.compile(r"(?:^|[^a-z])(?:wifi|wi-fi|qr)(?:[^a-z]|$)", re.IGNORECASE)
WIFI_SKIP = {"community"}
WIFI_KINDS = (".png", ".jpg", ".jpeg", ".webp", ".gif", ".svg")


def wifi_pictures(www: str, limit: int = 8) -> list[str]:
    """Pictures in the www folder whose name says wifi or QR, as /local/ addresses (blocking; four folders deep)."""
    root = Path(www)
    if not root.is_dir():
        return []
    found: list[str] = []
    seen = 0
    for folder, dirs, files in os.walk(root):
        depth = len(Path(folder).relative_to(root).parts)
        dirs[:] = sorted(d for d in dirs if not d.startswith(".") and d not in WIFI_SKIP) if depth < 3 else []
        for name in sorted(files):
            seen += 1
            if name.startswith(".") or not name.lower().endswith(WIFI_KINDS) or not WIFI_NAME.search(name):
                continue
            rel = (Path(folder) / name).relative_to(root).as_posix()
            found.append(f"/local/{rel}")
            if len(found) >= limit:
                return found
        if seen > 20000:
            break
    return found


def parse_menu(text: str) -> list[dict[str, Any]]:
    """The dishes from the AI's answer (a JSON list, perhaps in a code block or with words around it)."""
    found = re.search(r"\[.*\]", text, re.DOTALL)
    if not found:
        return []
    try:
        items = json.loads(found.group(0))
    except ValueError:
        return []
    courses = PARTY_COURSES
    out = []
    for item in items[:8] if isinstance(items, list) else []:
        if not isinstance(item, dict) or not str(item.get("name") or "").strip():
            continue
        course = str(item.get("course") or "Hovedret").strip().lower()
        out.append(
            {
                "course": next((c for c in courses if c.lower() == course), "Hovedret"),
                "name": str(item["name"]).strip()[:80],
                "desc": str(item.get("desc") or "").strip()[:240],
            }
        )
    return out


assert set(LIGHT_PACE) | {"fra"} == set(PARTY_LIGHTS)
