"""The message centre's catalogue (Beskedcentralen, 0.93.0): every kind of message the house sends.

A kind decides what a message looks like and how it behaves, so a source (an automation, the family, the house) only
says what happened: ``hverdagsro.send`` with the kind and its facts. Each kind has

* ``level``: passive (silent), active, time-sensitive (breaks Focus) or critical (breaks mute),
* ``icon`` and ``color`` (an MDI icon, or a picture drawn by Hverdagsro that shows the state, see msgicon.py),
* ``to``: parents, home (the parents at home), awake (at home and awake), away, or the ones the source names,
* ``quiet``: held in the quiet hours (hold), gone through (through) or dropped (drop),
* ``stale``: minutes after which a held message is no longer worth sending,
* ``cap``: counts towards the daily limit of messages that are only "good to know",
* ``title`` and ``body``: short texts made from the facts (title about 30 characters, body one sentence of about
  90, lists of three and "og 2 til"); a test keeps every kind within that, with long names too,
* ``actions``: the buttons, the likely one first,
* ``tag``, ``until`` (when the matter is over and the message is cleared), ``delay``, ``escalate``, ``cool``,
  ``again``, ``live`` and ``house`` (also shown on the kitchen screen).

The texts are Danish; EN holds the English ones for families that chose English.
"""

from __future__ import annotations

from collections.abc import Callable
from datetime import datetime
from typing import Any

TITLE_MAX = 32
BODY_MAX = 100
LEVELS = ("passive", "active", "time-sensitive", "critical")

# Danish → English for every text the catalogue makes (the Danish text is the key, with its {fields}).
EN: dict[str, str] = {
    "og": "and",
    "{n} til": "{n} more",
    "Shoppen": "The shop",
    "{name} vil købe {reward} for {cost} point": "{name} wants to buy {reward} for {cost} points",
    "Missioner": "Missions",
    "{name} har klaret {mission}": "{name} has done {mission}",
    "Et mål er nået": "A goal is reached",
    "{name} har point nok til {reward}": "{name} has points enough for {reward}",
    "Dit mål": "Your goal",
    "Du har point nok til {reward}!": "You have points enough for {reward}!",
    "Dine point": "Your points",
    "{sign}{delta} point · du har {points}": "{sign}{delta} points · you have {points}",
    "Besked fra far eller mor": "Message from mum or dad",
    "Hent og bring i dag": "Pick-up today",
    "Om 30 minutter": "In 30 minutes",
    "Du {verb} {kid}{at}": "You {verb} {kid}{at}",
    "bringer": "drop off",
    "henter": "pick up",
    "Byt": "Swap",
    "Kan du tage den?": "Can you take it?",
    "{name} spørger, om du {verb} {kid}{at}.": "{name} asks if you {verb} {kid}{at}.",
    "Jeg tager den": "I'll do it",
    "Byttet": "Swapped",
    "{name} {verb} {kid}{at}.": "{name} will {verb} {kid}{at}.",
    "Skrald i morgen": "Bins tomorrow",
    "{names} tømmes i morgen. Stil den ud.": "{names} is collected tomorrow. Put it out.",
    "{names} tømmes i morgen. Stil dem ud.": "{names} are collected tomorrow. Put them out.",
    "Stillet ud": "Put out",
    "Kør billigst": "Run cheapest",
    "Start {name} nu ({program})": "Start {name} now ({program})",
    "Start {name} nu": "Start {name} now",
    "{program} · færdig kl. {t}": "{program} · done at {t}",
    "Færdig kl. {t}": "Done at {t}",
    "Kører": "Running",
    "{name} er færdig": "{name} is done",
    "Kan tømmes.": "Ready to empty.",
    "Programmet er slut.": "The programme has ended.",
    "Tømt": "Emptied",
    "{who} delte planen med dig": "{who} shared the plan with you",
    "God morgen": "Good morning",
    "{cond}, {lo}–{hi}°": "{cond}, {lo}–{hi}°",
    "{cond}, {hi}°": "{cond}, {hi}°",
    "regn fra kl. {t}": "rain from {t}",
    "frost, glat": "frost, slippery",
    "blæsende": "windy",
    "Kl. {t} {what}": "{t} {what}",
    "{names} tømmes i dag": "{names} is collected today",
    "{car} {pct} %": "{car} {pct} %",
    "Sol": "Sunny",
    "Klart": "Clear",
    "Let skyet": "Partly cloudy",
    "Skyet": "Cloudy",
    "Regn": "Rain",
    "Byger": "Showers",
    "Torden": "Thunder",
    "Sne": "Snow",
    "Slud": "Sleet",
    "Tåge": "Fog",
    "Blæst": "Wind",
    "Huset til natten": "The house for the night",
    "Åbent: {list}.": "Open: {list}.",
    "Alarmen er fra.": "The alarm is off.",
    "{n} lys tændt.": "{n} lights on.",
    "Kør Nat-rutine": "Run night routine",
    "Slå nat til": "Arm night",
    "Om 1 time": "In 1 hour",
    "Nej": "No",
    "Huset er tomt": "The house is empty",
    "Slå alarmen til": "Arm the alarm",
    "Står åben": "Left open",
    "{list}.": "{list}.",
    "{name} ({t})": "{name} ({t})",
    "Mind mig om 15 min": "Remind me in 15 min",
    "Filterskift": "Filter change",
    "Filteret skal skiftes om {d} dage.": "The filter is due in {d} days.",
    "Filteret skal skiftes nu.": "The filter is due now.",
    "Skiftet": "Changed",
    "Bestil": "Order",
    "Garagen står åben": "The garage is open",
    "Begge garager står åbne": "Both garages are open",
    "{name} står åben": "{name} is open",
    "{car} kørte kl. {t}.": "{car} left at {t}.",
    "Du kørte kl. {t}.": "You left at {t}.",
    "Luk": "Close",
    "Lad stå": "Leave it",
    "{who} gik sidst, og alarmen er fra.": "{who} left last, and the alarm is off.",
    "Du gik sidst, og alarmen er fra.": "You left last, and the alarm is off.",
    "Kør Gå": "Run Leaving",
    "Gå + støvsug": "Leave + vacuum",
    "Alarmen er slået til": "The alarm is on",
    "{who} slog den til ({mode}) kl. {t}.": "{who} armed it ({mode}) at {t}.",
    "Den blev slået til ({mode}) kl. {t}.": "It was armed ({mode}) at {t}.",
    "ude": "away",
    "hjemme": "home",
    "nat": "night",
    "Alarmen står på nat": "The alarm is on night",
    "Der er bevægelse i {room}, og alarmen står stadig på nat.": "There is motion in {room}, and the alarm is still on night.",
    "Der er bevægelse, og alarmen står stadig på nat.": "There is motion, and the alarm is still on night.",
    "Slå nat fra": "Disarm night",
    "Alarmen går!": "The alarm is going off!",
    "{sensor} kl. {t}.": "{sensor} at {t}.",
    "Kl. {t}.": "At {t}.",
    "Se kamera": "See camera",
    "Sluk alarmen": "Turn the alarm off",
    "Ring {name}": "Call {name}",
    "{sensor} åbnet": "{sensor} opened",
    "En dør blev åbnet": "A door was opened",
    "Ingen er hjemme, og alarmen er fra.": "Nobody is home, and the alarm is off.",
    "Person ved huset": "Someone at the house",
    "{camera}: person": "{camera}: person",
    "Se live": "See live",
    "Tænd lyset": "Turn on the light",
    "Garagen blev åbnet": "The garage was opened",
    "Ingen er hjemme. Alarmen er slået til igen.": "Nobody is home. The alarm is on again.",
    "Slå alarmen fra": "Disarm",
    "Mens du sov": "While you slept",
    "I dag": "Today",
    "Besked": "Message",
    "Prøvebesked": "Test message",
    "Sådan ser en besked fra Hverdagsro ud.": "This is what a message from Hverdagsro looks like.",
}

# What a kind is called in the panel and the log (Danish; the panel translates).
NAMES: dict[str, str] = {
    "shop": "Shoppen",
    "mission": "Missioner",
    "goal": "Mål",
    "points": "Point",
    "pin": "Besked fra far eller mor",
    "pickup": "Hent og bring",
    "pickup_ask": "Byt hent og bring",
    "waste": "Skrald",
    "appliance": "Kør billigst",
    "appliance_run": "Apparat kører",
    "appliance_done": "Apparat færdigt",
    "plan": "Delte planer",
    "morning": "God morgen",
    "night": "Huset til natten",
    "openings": "Står åben",
    "filter": "Filterskift",
    "garage_left": "Garagen står åben",
    "last_left": "Huset er tomt",
    "alarm_armed": "Alarmen slået til",
    "alarm_night": "Alarmen står på nat",
    "alarm_triggered": "Alarmen går",
    "door_away": "Dør åbnet, ingen hjemme",
    "camera": "Kamera",
    "garage_nobody": "Garagen åbnet, ingen hjemme",
    "custom": "Besked",
    "digest": "Opsamling",
    "test": "Prøvebesked",
}


class Texts:
    """The texts in the family's language, and small helpers that keep them short."""

    def __init__(self, english: bool = False) -> None:
        self.english = english

    def __call__(self, text: str, **fields: Any) -> str:
        template = EN.get(text, text) if self.english else text
        try:
            return template.format(**fields)
        except (KeyError, IndexError, ValueError):
            return template

    def listing(self, items: list[str], most: int = 3) -> str:
        """ "A, B og C" – or "A, B, C og 2 til" when there are more than ``most``."""
        items = [str(i) for i in items if str(i).strip()]
        if not items:
            return ""
        word = self("og")
        if len(items) > most:
            return f"{', '.join(items[:most])} {word} {self('{n} til', n=len(items) - most)}"
        if len(items) == 1:
            return items[0]
        return f"{', '.join(items[:-1])} {word} {items[-1]}"

    @staticmethod
    def clock(when: datetime | str | None) -> str:
        """kl. 8.05 – the Danish way (the English text uses the same digits)."""
        if when is None:
            return ""
        if isinstance(when, str):
            when = _parse(when)
            if when is None:
                return ""
        return f"{when.hour}.{when.minute:02d}"

    @staticmethod
    def since(minutes: float) -> str:
        """35 min, 1 t 10 min."""
        m = max(0, round(minutes))
        return f"{m // 60} t {m % 60} min" if m >= 60 else f"{m} min"


def _parse(value: str) -> datetime | None:
    from homeassistant.util import dt as dt_util

    parsed = dt_util.parse_datetime(value)
    return dt_util.as_local(parsed) if parsed else None


def short(text: str, most: int) -> str:
    """Cut a text at a word before ``most`` characters, with an ellipsis."""
    text = " ".join(str(text or "").split())
    if len(text) <= most:
        return text
    cut = text[: most - 1]
    if text[most - 1] != " " and " " in cut:
        cut = cut.rsplit(" ", 1)[0]
    cut = cut.rstrip(",.;:–- ")
    return f"{cut}…"


# ---------------------------------------------------------------------------------------------- the kinds

Render = Callable[[Texts, dict[str, Any]], str]


def _plural(names: list[str]) -> bool:
    return len(names) > 1


def _waste_body(t: Texts, d: dict[str, Any]) -> str:
    names = list(d.get("names") or [])
    key = "{names} tømmes i morgen. Stil dem ud." if _plural(names) else "{names} tømmes i morgen. Stil den ud."
    return t(key, names=t.listing(names))


def _garage_title(t: Texts, d: dict[str, Any]) -> str:
    names = list(d.get("names") or [])
    if len(names) >= 2:
        return t("Begge garager står åbne") if len(names) == 2 else t("Garagen står åben")
    if names and d.get("named"):
        return t("{name} står åben", name=short(names[0], 20))
    return t("Garagen står åben")


def _garage_body(t: Texts, d: dict[str, Any]) -> str:
    when = t.clock(d.get("at"))
    if d.get("car"):
        return t("{car} kørte kl. {t}.", car=short(d["car"], 24), t=when)
    return t("Du kørte kl. {t}.", t=when)


def _alarm_mode(t: Texts, mode: str) -> str:
    return t({"armed_away": "ude", "armed_home": "hjemme", "armed_night": "nat"}.get(mode, "ude"))


def _armed_body(t: Texts, d: dict[str, Any]) -> str:
    mode, when = _alarm_mode(t, str(d.get("mode") or "")), t.clock(d.get("at"))
    if d.get("who"):
        return t("{who} slog den til ({mode}) kl. {t}.", who=short(d["who"], 24), mode=mode, t=when)
    return t("Den blev slået til ({mode}) kl. {t}.", mode=mode, t=when)


def _night_body(t: Texts, d: dict[str, Any]) -> str:
    parts = []
    if d.get("open"):
        parts.append(t("Åbent: {list}.", list=t.listing([short(n, 22) for n in d["open"]])))
    if d.get("alarm_off"):
        parts.append(t("Alarmen er fra."))
    if d.get("lights") and len(parts) < 2:
        parts.append(t("{n} lys tændt.", n=d["lights"]))
    return " ".join(parts)


def _openings_body(t: Texts, d: dict[str, Any]) -> str:
    rows = list(d.get("open") or [])  # [(name, minutes)]
    items = [
        t("{name} ({t})", name=short(n, 24), t=t.since(m)) if i == 0 else short(n, 24) for i, (n, m) in enumerate(rows)
    ]
    return t("{list}.", list=t.listing(items))


def _filter_body(t: Texts, d: dict[str, Any]) -> str:
    days = d.get("days")
    try:
        days = round(float(str(days)))
    except (TypeError, ValueError):
        days = 0
    return t("Filteret skal skiftes om {d} dage.", d=days) if days > 0 else t("Filteret skal skiftes nu.")


def _last_body(t: Texts, d: dict[str, Any]) -> str:
    if d.get("you"):
        return t("Du gik sidst, og alarmen er fra.")
    return t("{who} gik sidst, og alarmen er fra.", who=short(d.get("who") or "", 24))


def _alarm_night_body(t: Texts, d: dict[str, Any]) -> str:
    if d.get("room"):
        return t("Der er bevægelse i {room}, og alarmen står stadig på nat.", room=short(d["room"], 20))
    return t("Der er bevægelse, og alarmen står stadig på nat.")


def _triggered_body(t: Texts, d: dict[str, Any]) -> str:
    when = t.clock(d.get("at"))
    if d.get("sensor"):
        return t("{sensor} kl. {t}.", sensor=short(d["sensor"], 40), t=when)
    return t("Kl. {t}.", t=when)


def _door_title(t: Texts, d: dict[str, Any]) -> str:
    if d.get("sensor"):
        return t("{sensor} åbnet", sensor=short(d["sensor"], 24))
    return t("En dør blev åbnet")


def _camera_title(t: Texts, d: dict[str, Any]) -> str:
    if d.get("camera"):
        return t("{camera}: person", camera=short(d["camera"], 22))
    return t("Person ved huset")


def _pickup_body(t: Texts, d: dict[str, Any]) -> str:
    lines = [
        t("Du {verb} {kid}{at}", verb=t(x["verb"]), kid=short(x["kid"], 16), at=x["at"]) for x in d.get("items") or []
    ]
    return "\n".join(lines[:4])


def _appliance_run_body(t: Texts, d: dict[str, Any]) -> str:
    when = t.clock(d.get("end"))
    if d.get("program") and when:
        return t("{program} · færdig kl. {t}", program=short(d["program"], 40), t=when)
    if when:
        return t("Færdig kl. {t}", t=when)
    return short(d.get("program") or t("Kører"), 60)


def _morning_body(t: Texts, d: dict[str, Any]) -> str:
    return "\n".join(short(line, 44) for line in (d.get("lines") or [])[:4])


def _custom(key: str, most: int) -> Render:
    return lambda t, d: short(str(d.get(key) or ""), most)


def _const(text: str) -> Render:
    return lambda t, d: t(text)


DISMISS = {"t": "Nej", "do": "dismiss"}

KINDS: dict[str, dict[str, Any]] = {
    # ------------------------------------------------------------ the family (as before 0.93.0, now with buttons)
    "shop": {"group": "family", "level": "active", "icon": "mdi:cart", "color": "#E4568C", "to": "parents"},
    "mission": {
        "group": "family",
        "level": "passive",
        "icon": "mdi:flag-checkered",
        "color": "#6E4AFF",
        "to": "parents",
        "cap": True,
    },
    "goal": {"group": "family", "level": "active", "icon": "mdi:trophy", "color": "#F2B01E", "to": "parents"},
    "points": {"group": "family", "level": "passive", "icon": "mdi:star", "color": "#6E4AFF", "to": "data"},
    "pin": {"group": "family", "level": "active", "icon": "mdi:message-text", "color": "#11A39A", "to": "data"},
    "pickup": {
        "group": "family",
        "level": "active",
        "icon": "mdi:car-child-seat",
        "color": "#3B6BF5",
        "to": "data",
        "stale": 180,
        "body": _pickup_body,
        "actions": [{"t": "Byt", "do": "swap"}],
    },
    "pickup_ask": {
        "group": "family",
        "level": "active",
        "icon": "mdi:swap-horizontal",
        "color": "#3B6BF5",
        "to": "data",
        "stale": 180,
        "title": _const("Kan du tage den?"),
        "actions": [{"t": "Jeg tager den", "do": "take"}, DISMISS],
    },
    "waste": {
        "group": "house",
        "level": "active",
        "icon": "mdi:delete",
        "color": "#2E9E55",
        "state_icon": "bin",
        "to": "home",
        "until_home": True,
        "stale": 14 * 60,
        "tag": "skrald",
        "house": True,
        "title": _const("Skrald i morgen"),
        "body": _waste_body,
        "actions": [{"t": "Stillet ud", "do": "done"}],
    },
    "appliance": {"group": "family", "level": "active", "icon": "mdi:bell", "color": "#F08A3A", "to": "data"},
    "appliance_run": {
        "group": "house",
        "level": "passive",
        "icon": "mdi:washing-machine",
        "color": "#1C7A4F",
        "to": "data",
        "quiet": "drop",
        "live": True,
        "house": True,
        "body": _appliance_run_body,
    },
    "appliance_done": {
        "group": "house",
        "level": "active",
        "icon": "mdi:check-circle",
        "color": "#1C7A4F",
        "to": "data",
        "cap": True,
        "stale": 12 * 60,
        "house": True,
        "title": lambda t, d: t("{name} er færdig", name=short(d.get("name") or "", 18)),
        "body": lambda t, d: t("Kan tømmes.") if d.get("empty", True) else t("Programmet er slut."),
        "actions": [{"t": "Tømt", "do": "done"}],
    },
    "plan": {
        "group": "family",
        "level": "passive",
        "icon": "mdi:notebook-edit",
        "color": "#8C6CFF",
        "to": "data",
        "cap": True,
    },
    # ------------------------------------------------------------ the house
    "morning": {
        "group": "house",
        "level": "passive",
        "icon": "mdi:weather-partly-cloudy",
        "color": "#F2B01E",
        "to": "awake",
        "quiet": "through",
        "tag": "morgen",
        "title": _const("God morgen"),
        "body": _morning_body,
        "url": "hjem",
    },
    "night": {
        "group": "house",
        "level": "active",
        "icon": "mdi:weather-night",
        "color": "#5B5BD6",
        "to": "awake",
        "quiet": "through",
        "stale": 60,
        "tag": "nat",
        "title": _const("Huset til natten"),
        "body": _night_body,
    },
    "openings": {
        "group": "house",
        "level": "active",
        "icon": "mdi:window-open-variant",
        "color": "#F08A3A",
        "to": "home",
        "stale": 60,
        "tag": "aabent",
        "live": True,
        "house": True,
        "title": _const("Står åben"),
        "body": _openings_body,
        "actions": [{"t": "Mind mig om 15 min", "do": "snooze", "min": 15}],
    },
    "filter": {
        "group": "house",
        "level": "passive",
        "icon": "mdi:air-filter",
        "color": "#11A39A",
        "to": "home",
        "until_home": True,
        "stale": 3 * 24 * 60,
        "tag": "filter",
        "again": 7,
        "house": True,
        "title": _const("Filterskift"),
        "body": _filter_body,
        "actions": [{"t": "Skiftet", "do": "done", "again": 30}],
    },
    "garage_left": {
        "group": "safety",
        "level": "time-sensitive",
        "icon": "mdi:garage-open-variant",
        "color": "#F08A3A",
        "state_icon": "garage",
        "to": "away",
        "quiet": "through",
        "stale": 30,
        "tag": "garage",
        "escalate": 10,
        "title": _garage_title,
        "body": _garage_body,
        "actions": [{"t": "Luk", "do": "close"}, {"t": "Lad stå", "do": "dismiss"}],
    },
    "last_left": {
        "group": "house",
        "level": "time-sensitive",
        "icon": "mdi:home-export-outline",
        "color": "#3B6BF5",
        "to": "data",
        "quiet": "through",
        "stale": 30,
        "tag": "sidste",
        "title": _const("Huset er tomt"),
        "body": _last_body,
    },
    "alarm_armed": {
        "group": "safety",
        "level": "passive",
        "icon": "mdi:shield-lock",
        "color": "#2E9E55",
        "to": "parents",
        "quiet": "drop",
        "cap": True,
        "tag": "alarm-til",
        "title": _const("Alarmen er slået til"),
        "body": _armed_body,
    },
    "alarm_night": {
        "group": "safety",
        "level": "active",
        "icon": "mdi:shield-moon",
        "color": "#5B5BD6",
        "to": "home",
        "quiet": "through",
        "stale": 30,
        "tag": "alarm-nat",
        "title": _const("Alarmen står på nat"),
        "body": _alarm_night_body,
        "actions": [{"t": "Slå nat fra", "do": "alarm", "mode": "disarm", "auth": True}],
    },
    "alarm_triggered": {
        "group": "safety",
        "level": "critical",
        "icon": "mdi:shield-alert",
        "color": "#D9473B",
        "to": "parents",
        "quiet": "through",
        "tag": "alarm",
        "house": True,
        "title": _const("Alarmen går!"),
        "body": _triggered_body,
        "actions": [
            {"t": "Se kamera", "do": "url", "page": "sikkerhed"},
            {"t": "Sluk alarmen", "do": "alarm", "mode": "disarm", "auth": True, "red": True},
        ],
        "url": "sikkerhed",
    },
    "door_away": {
        "group": "safety",
        "level": "time-sensitive",
        "icon": "mdi:door-open",
        "color": "#D9473B",
        "to": "parents",
        "quiet": "through",
        "stale": 30,
        "cool": 10,
        "escalate": 10,
        "title": _door_title,
        "body": _const("Ingen er hjemme, og alarmen er fra."),
        "actions": [
            {"t": "Se kamera", "do": "url", "page": "sikkerhed"},
            {"t": "Slå alarmen til", "do": "alarm", "mode": "arm_away", "auth": True},
        ],
        "url": "sikkerhed",
    },
    "camera": {
        "group": "safety",
        "level": "time-sensitive",
        "icon": "mdi:cctv",
        "color": "#D9473B",
        "to": "parents",
        "quiet": "through",
        "stale": 20,
        "cool": 10,
        "title": _camera_title,
        "body": _custom("text", 90),
        "actions": [{"t": "Se live", "do": "url", "page": "sikkerhed"}, {"t": "Tænd lyset", "do": "lights"}],
        "url": "sikkerhed",
    },
    "garage_nobody": {
        "group": "safety",
        "level": "time-sensitive",
        "icon": "mdi:garage-alert",
        "color": "#D9473B",
        "to": "parents",
        "quiet": "through",
        "stale": 30,
        "escalate": 10,
        "title": _const("Garagen blev åbnet"),
        "body": _const("Ingen er hjemme. Alarmen er slået til igen."),
        "actions": [
            {"t": "Se kamera", "do": "url", "page": "sikkerhed"},
            {"t": "Slå alarmen fra", "do": "alarm", "mode": "disarm", "auth": True},
        ],
        "url": "sikkerhed",
    },
    "custom": {
        "group": "house",
        "level": "active",
        "icon": "mdi:home-heart",
        "color": "#6E4AFF",
        "to": "parents",
        "cap": True,
    },
    "test": {
        "group": "house",
        "level": "active",
        "icon": "mdi:bell-ring",
        "color": "#6E4AFF",
        "to": "data",
        "quiet": "through",
        "title": _const("Prøvebesked"),
        "body": _const("Sådan ser en besked fra Hverdagsro ud."),
    },
}

# The kinds a source may send with hverdagsro.send (the family's own are sent by Hverdagsro itself).
SENDABLE = (
    "morning",
    "night",
    "openings",
    "filter",
    "waste",
    "garage_left",
    "last_left",
    "alarm_armed",
    "alarm_night",
    "alarm_triggered",
    "door_away",
    "camera",
    "garage_nobody",
    "custom",
)

# The weather's condition → its text and icon (the morning message).
WEATHER: dict[str, tuple[str, str]] = {
    "sunny": ("Sol", "mdi:weather-sunny"),
    "clear-night": ("Klart", "mdi:weather-night"),
    "partlycloudy": ("Let skyet", "mdi:weather-partly-cloudy"),
    "cloudy": ("Skyet", "mdi:weather-cloudy"),
    "rainy": ("Regn", "mdi:weather-rainy"),
    "pouring": ("Regn", "mdi:weather-pouring"),
    "lightning": ("Torden", "mdi:weather-lightning"),
    "lightning-rainy": ("Torden", "mdi:weather-lightning-rainy"),
    "snowy": ("Sne", "mdi:weather-snowy"),
    "snowy-rainy": ("Slud", "mdi:weather-snowy-rainy"),
    "hail": ("Byger", "mdi:weather-hail"),
    "fog": ("Tåge", "mdi:weather-fog"),
    "windy": ("Blæst", "mdi:weather-windy"),
    "windy-variant": ("Blæst", "mdi:weather-windy-variant"),
    "exceptional": ("Skyet", "mdi:weather-cloudy-alert"),
}


def kind(key: str) -> dict[str, Any]:
    return KINDS.get(key) or KINDS["custom"]


def title_of(key: str, t: Texts, data: dict[str, Any]) -> str:
    render = kind(key).get("title")
    if data.get("title"):
        return short(str(data["title"]), TITLE_MAX)
    if render is None:
        return short(str(data.get("title") or t(NAMES.get(key, "Besked"))), TITLE_MAX)
    return short(render(t, data), TITLE_MAX)


def body_of(key: str, t: Texts, data: dict[str, Any]) -> str:
    render = kind(key).get("body")
    if data.get("message"):
        return short(str(data["message"]), BODY_MAX * 2)
    if render is None:
        return short(str(data.get("message") or ""), BODY_MAX * 2)
    text = render(t, data)
    # The morning's and the pick-up's lines may be several; one line of a message keeps to the limit.
    return "\n".join(short(line, BODY_MAX) for line in str(text).split("\n"))
