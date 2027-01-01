"""Validation of what the panel saves. Everything is checked here before it is stored."""

from __future__ import annotations

from datetime import date
import json
import re
from typing import Any

from homeassistant.helpers import config_validation as cv
from homeassistant.util import dt as dt_util

from .const import (
    BOARD_SLOTS,
    EVERYONE,
    INSTITUTIONS,
    KID_FEATURES,
    LOOKS,
    MAX_HOUSE_BYTES,
    MAX_HUSBILLEDE_BYTES,
    MAX_HUSBILLEDE_LIGHTS,
    MAX_HUSBILLEDE_POINTS,
    MAX_HUSBILLEDE_ROOMS,
    MAX_HUSFRONT_BYTES,
    MAX_HUSFRONT_ITEMS,
    MAX_MEMBERS,
    MAX_MISSIONS,
    MAX_MODEL3D_BYTES,
    MAX_MODEL3D_MINE,
    MAX_MODEL3D_ROOMS,
    MAX_MODEL3D_THINGS,
    MAX_PLANNER_BYTES,
    MAX_PLANS_STORED,
    MAX_PLAYROOM_BYTES,
    MAX_QUICK,
    MAX_REWARDS,
    MAX_ROOM_PREFS_BYTES,
    MAX_ROUTINES_BYTES,
    MODULES,
    PARTY_COURSES,
    PARTY_KINDS,
    PARTY_LENGTHS,
    PARTY_LOOK_COLOURS,
    PARTY_SCENES,
    PARTY_TONES,
    PET_KINDS,
    PLAN_BLOCKS,
    PLAN_UNITS,
    QUICK_THEN,
    ROLES,
    SKIN_MODES,
    SKINS,
    TOPS,
)
from .schema import vol

_ID = re.compile(r"^[a-z0-9][a-z0-9_-]{0,47}$")
_HEX = re.compile(r"^#[0-9a-fA-F]{6}$")
_HHMM = re.compile(r"^([01]\d|2[0-3])[:.][0-5]\d$")
_NOTIFY = re.compile(r"^notify\.[a-z0-9_]+$")
_PIN = re.compile(r"^\d{4,6}$")


def ident(value: Any) -> str:
    """A short, safe id: lowercase letters, digits, - and _."""
    text = str(value).strip().lower()
    if not _ID.match(text):
        raise vol.Invalid("invalid id")
    return text


def hex_color(value: Any) -> str:
    text = str(value).strip()
    if not _HEX.match(text):
        raise vol.Invalid("expected a colour like #6E4AFF")
    return text.upper()


def iso_date(value: Any) -> str | None:
    if value in (None, ""):
        return None
    try:
        return date.fromisoformat(str(value)).isoformat()
    except ValueError as err:
        raise vol.Invalid("expected a date like 2016-01-02") from err


def hhmm(value: Any) -> str | None:
    if value in (None, ""):
        return None
    text = str(value).strip()
    if not _HHMM.match(text):
        raise vol.Invalid("expected a time like 07:30")
    return text.replace(".", ":")


def text(max_len: int, min_len: int = 0) -> Any:
    return vol.All(cv.string, vol.Strip, vol.Length(min=min_len, max=max_len))


def optional_entity(value: Any) -> str | None:
    if value in (None, ""):
        return None
    result: str = cv.entity_id(value)
    return result


def entity_list(value: Any) -> list[str]:
    return [cv.entity_id(item) for item in cv.ensure_list(value)][:40]


def notify_service(value: Any) -> str | None:
    """A notify action like notify.mobile_app_iphone."""
    if value in (None, ""):
        return None
    text = str(value).strip()
    if not _NOTIFY.match(text):
        raise vol.Invalid("expected a notify action like notify.mobile_app_phone")
    return text


def pin_code(value: Any) -> str | None:
    if value in (None, ""):
        return None
    text = str(value).strip()
    if not _PIN.match(text):
        raise vol.Invalid("a PIN is 4 to 6 digits")
    return text


def image_url(value: Any) -> str | None:
    """A picture Home Assistant serves (an uploaded image) or a data URL from the panel."""
    if value in (None, ""):
        return None
    text = str(value).strip()
    if not text.startswith(("/api/image/serve/", "data:image/")) or len(text) > 400_000:
        raise vol.Invalid("expected an uploaded image")
    return text


def id_list(value: Any) -> list[str]:
    return [ident(item) for item in cv.ensure_list(value)][:60]


def text_list(max_items: int, max_len: int) -> Any:
    return vol.All(cv.ensure_list, [text(max_len)], vol.Length(max=max_items))


PET = vol.Schema({vol.Required("name"): text(20, 1), vol.Optional("kind", default="hund"): vol.In(PET_KINDS)})


def _playroom(value: Any) -> dict[str, Any] | None:
    """A child's own room (Mit værelse): walls, floor, furniture, avatar and pet. Checked loosely, with a size limit."""
    if value is None:
        return None
    if not isinstance(value, dict):
        raise vol.Invalid("expected an object")
    items = value.get("items", [])
    if not isinstance(items, list) or len(items) > 150 or not all(isinstance(i, dict) for i in items):
        raise vol.Invalid("items must be a list of objects")
    if len(json.dumps(value, separators=(",", ":"))) > MAX_PLAYROOM_BYTES:
        raise vol.Invalid("the room is too big")
    return value


def _room_prefs(value: Any) -> dict[str, Any] | None:
    """A member's own choices for the room pages (Tilpas rummet, kun for mig): per room id, checked loosely."""
    if value is None:
        return None
    if not isinstance(value, dict) or not all(isinstance(k, str) and isinstance(v, dict) for k, v in value.items()):
        raise vol.Invalid("expected an object of rooms")
    if len(json.dumps(value, separators=(",", ":"))) > MAX_ROOM_PREFS_BYTES:
        raise vol.Invalid("too many room choices")
    return value


def _custody(value: Any) -> dict[str, Any] | None:
    """A child with two homes: which days of a repeating cycle they are here, plus single dates the other way."""
    if value is None:
        return None
    plan: dict[str, Any] = CUSTODY(value)
    if len(plan["except"]) > 200:
        raise vol.Invalid("too many single dates")
    return plan


CUSTODY = vol.Schema(
    {
        vol.Optional("enabled", default=False): cv.boolean,
        vol.Optional("start", default=None): iso_date,
        vol.Optional("cycle", default=[1] * 14): vol.All(
            cv.ensure_list, [vol.All(vol.Coerce(int), vol.In((0, 1)))], vol.Length(min=1, max=28)
        ),
        vol.Optional("except", default={}): {iso_date: vol.All(vol.Coerce(int), vol.In((0, 1)))},
        vol.Optional("here", default=""): text(24),
        vol.Optional("away", default=""): text(24),
        vol.Optional("switch", default=None): hhmm,
    }
)


MEMBER = vol.Schema(
    {
        vol.Required("id"): ident,
        vol.Required("name"): text(40, 1),
        vol.Required("role"): vol.In(ROLES),
        vol.Optional("person", default=None): optional_entity,
        vol.Optional("color", default="#6E4AFF"): hex_color,
        vol.Optional("birthday", default=None): iso_date,
        vol.Optional("institution", default="none"): vol.In(INSTITUTIONS),
        vol.Optional("skin", default="standard"): vol.In(SKINS),
        vol.Optional("mode", default="auto"): vol.In(SKIN_MODES),
        vol.Optional("look", default="hverdag"): vol.In(LOOKS),
        vol.Optional("top", default="2d"): vol.In(TOPS),
        vol.Optional("calendar", default=None): optional_entity,
        vol.Optional("device_tracker", default=None): optional_entity,
        vol.Optional("title", default=""): text(20),
        vol.Optional("features", default={}): {vol.In(KID_FEATURES): cv.boolean},
        vol.Optional("pet", default=None): vol.Any(None, PET),
        vol.Optional("notify", default=None): notify_service,
        vol.Optional("skema", default=None): optional_entity,
        vol.Optional("speaker", default=None): optional_entity,
        vol.Optional("wishlist", default=None): optional_entity,
        vol.Optional("photo", default=None): image_url,
        vol.Optional("pin", default=None): pin_code,
        vol.Optional("quick_order", default=[]): id_list,
        vol.Optional("quick_hide", default=[]): id_list,
        vol.Optional("msg_off", default=[]): text_list(20, 40),
        # The message centre: per kind whether it goes through the quiet hours, and its icon and colour on the phone.
        vol.Optional("msg_rules", default={}): {
            text(20, 1): {
                vol.Optional("through"): cv.boolean,
                vol.Optional("icon"): vol.Match(r"^mdi:[a-z0-9-]{1,40}$"),
                vol.Optional("color"): hex_color,
            }
        },
        vol.Optional("quiet", default=None): vol.Any(
            None,
            {
                vol.Optional("on", default=False): cv.boolean,
                vol.Optional("from", default="22:00"): hhmm,
                vol.Optional("to", default="07:00"): hhmm,
                vol.Optional("after", default="digest"): vol.In(("digest", "drop")),
            },
        ),
        vol.Optional("goal", default=None): vol.Any(None, ident),
        vol.Optional("playroom", default=None): _playroom,
        vol.Optional("room_prefs", default=None): _room_prefs,
        vol.Optional("custody", default=None): _custody,
        # When a child may play the game (Mit værelse): always, after a routine, the homework or the missions, or
        # for time they earn by helping (minutes per thing done, plus a start).
        vol.Optional("game_gate", default=None): vol.Any(
            None,
            {
                vol.Optional("mode", default="off"): vol.In(("off", "morning", "homework", "missions", "earn")),
                vol.Optional("per", default=10): vol.All(vol.Coerce(int), vol.Range(min=1, max=60)),
                vol.Optional("base", default=15): vol.All(vol.Coerce(int), vol.Range(min=0, max=240)),
            },
        ),
        # The member's own menu: the tabs in their order, and the ones moved to "Mere".
        vol.Optional("nav", default=None): vol.Any(
            None,
            {vol.Optional("order", default=[]): text_list(30, 30), vol.Optional("hide", default=[]): text_list(30, 30)},
        ),
    }
)

MISSION = vol.Schema(
    {
        vol.Required("id"): ident,
        vol.Required("title"): text(80, 1),
        vol.Required("member"): ident,
        vol.Optional("points", default=5): vol.All(vol.Coerce(int), vol.Range(min=0, max=1000)),
        vol.Optional("days", default=[0, 1, 2, 3, 4, 5, 6]): vol.All(
            cv.ensure_list, [vol.All(vol.Coerce(int), vol.Range(min=0, max=6))], vol.Unique()
        ),
        vol.Optional("time", default=None): hhmm,
        vol.Optional("emoji", default=""): text(8),
        vol.Optional("part", default="day"): vol.In(("morning", "day", "afternoon", "evening")),
        # For a child with two homes: only when here (default), only at the other home, or always.
        vol.Optional("where", default="here"): vol.In(("here", "away", "always")),
        # 0.65.0: an Opgave is done once (once, from the day it was made until the day it is done; date is its
        # deadline). A Pligt repeats on its days and may go in turns between members (turns, member is the first).
        vol.Optional("once", default=False): cv.boolean,
        vol.Optional("date", default=None): vol.Any(None, iso_date),
        vol.Optional("made", default=None): vol.Any(None, iso_date),
        vol.Optional("done_on", default=None): vol.Any(None, iso_date),
        vol.Optional("turns", default=[]): vol.All(cv.ensure_list, [ident], vol.Length(max=8), vol.Unique()),
    }
)

REWARD = vol.Schema(
    {
        vol.Required("id"): ident,
        vol.Required("title"): text(60, 1),
        vol.Optional("member", default=EVERYONE): ident,
        vol.Optional("cost", default=50): vol.All(vol.Coerce(int), vol.Range(min=1, max=100000)),
        vol.Optional("emoji", default="🎁"): text(8),
    }
)

WASTE = vol.Schema(
    {
        vol.Required("entity"): cv.entity_id,
        vol.Optional("name", default=""): text(30),
        vol.Optional("color", default="#2F7D4F"): hex_color,
    }
)

MSG_SETTINGS = vol.Schema(
    {
        vol.Optional("night", default={}): {
            vol.Optional("on", default=True): cv.boolean,
            vol.Optional("at", default="auto"): vol.Any("auto", hhmm),
            vol.Optional("script", default=None): optional_entity,
        },
        vol.Optional("morning", default={}): {vol.Optional("on", default=True): cv.boolean},
        vol.Optional("openings", default=[]): entity_list,
        vol.Optional("cars", default=[]): vol.All(
            cv.ensure_list,
            [
                {
                    vol.Required("entity"): cv.entity_id,
                    vol.Optional("name", default=""): text(20),
                    vol.Optional("min", default=50): vol.All(vol.Coerce(int), vol.Range(min=1, max=100)),
                }
            ],
            vol.Length(max=6),
        ),
        vol.Optional("speakers", default=[]): entity_list,
        vol.Optional("cap", default=3): vol.All(vol.Coerce(int), vol.Range(min=0, max=10)),
        vol.Optional("escalate", default=True): cv.boolean,
    }
)

SETTINGS = vol.Schema(
    {
        vol.Optional("weather", default=None): optional_entity,
        vol.Optional("calendars", default=[]): entity_list,
        vol.Optional("todo", default=[]): entity_list,
        vol.Optional("meals_calendar", default=None): optional_entity,
        vol.Optional("alarm", default=None): optional_entity,
        vol.Optional("media", default=[]): entity_list,
        # Musik > Udforsk: the sources shown or hidden (by media_content_id), over the default that hides cameras, pictures …
        vol.Optional("music_sources", default={}): vol.All(
            {vol.All(cv.string, vol.Length(max=200)): cv.boolean}, vol.Length(max=60)
        ),
        vol.Optional("cameras", default=[]): entity_list,
        # The scripts, scenes and buttons behind the + button.
        vol.Optional("quick", default=[]): entity_list,
        vol.Optional("price", default=None): optional_entity,
        vol.Optional("waste", default=[]): vol.All(cv.ensure_list, [WASTE], vol.Length(max=8)),
        vol.Optional("decor", default={}): {vol.Coerce(str): cv.boolean},
        vol.Optional("decor_days", default={}): {vol.Coerce(str): vol.All(vol.Coerce(int), vol.Range(min=0, max=60))},
        # Planlægger > Selskab (0.87.0): what every party uses
        vol.Optional("party", default={}): lambda v: _party_settings(v),
        # Fejlsøgning af berøring: panels send a description of each gesture to the log (hv-debug.js).
        vol.Optional("debug_touch", default=False): cv.boolean,
        # Beskedcentralen (0.93.0): the evening message, the morning message, doors and windows, cars, speakers.
        vol.Optional("msg", default={}): MSG_SETTINGS,
        # EV Planner's house and the family's cars in the header (when EV Planner is installed); no house: Hverdagsro's own.
        vol.Optional("scene", default={}): {
            vol.Optional("house", default=None): vol.Any(None, text(20, 1)),
            vol.Optional("cars", default=list): vol.All(
                cv.ensure_list,
                [
                    {
                        vol.Required("body"): vol.In(("mini", "sedan", "suv", "estate", "van")),
                        vol.Required("paint"): vol.In(("white", "black")),
                    }
                ],
                vol.Length(max=2),
            ),
        },
        # Husbygger > Oversigt (0.58): what is shown where. Left out: the old automatic choice (a picture when there is one).
        vol.Optional("show", default={}): {
            vol.Optional("top"): vol.In(("front", "ev", "sky")),
            vol.Optional("picker"): vol.In(("photo", "plan")),
            vol.Optional("rooms"): vol.In(("3d", "plan")),
            vol.Optional("sec"): vol.In(("3d", "2d")),
        },
        vol.Optional("anniversaries", default={}): {vol.In(("together", "wedding")): iso_date},
        vol.Optional("mission_reset", default="00:00"): hhmm,
        # Kør billigst: the appliances started at the cheapest time are done by then (Elpriser, StartBilligst).
        vol.Optional("cheap_until", default="06:00"): hhmm,
        vol.Optional("language", default="auto"): vol.In(("auto", "da", "en")),
        vol.Optional("home_name", default=""): text(40),
        vol.Optional("alarm_rights", default={}): {
            vol.Optional("code_arm", default=False): cv.boolean,
            vol.Optional("kids_arm", default=True): cv.boolean,
            vol.Optional("kids_disarm", default=False): cv.boolean,
            vol.Optional("modes", default=[]): vol.All(cv.ensure_list, [cv.string], vol.Length(max=8)),
        },
        # What the room game may do to the real house: a child's own light and showing the real tv and speakers.
        vol.Optional("game_rights", default={}): {
            vol.Optional("light", default=True): cv.boolean,
            vol.Optional("media", default=True): cv.boolean,
            vol.Optional("kids_off", default=list): vol.All(cv.ensure_list, [text(40, 1)], vol.Length(max=20)),
            vol.Optional("block", default=list): vol.All(cv.ensure_list, [cv.entity_id], vol.Length(max=200)),
        },
        vol.Optional("osky_to", default={}): {vol.Coerce(str): text(40)},
        # Roomba (0.64.0): per robot, a Hverdagsro room (its id, or "area:<id>") → the robot's room numbers.
        vol.Optional("roomba", default={}): {
            cv.entity_id: vol.All(
                {
                    text(80, 1): vol.All(
                        cv.ensure_list,
                        [vol.All(cv.string, vol.Match(r"^[A-Za-z0-9_-]{1,12}$"))],
                        vol.Length(max=8),
                    )
                },
                vol.Length(max=60),
            )
        },
        # Roomba+ (0.67.0): per robot, the robot's room name → the Hverdagsro room it is (when area and name don't tell).
        vol.Optional("robot_links", default={}): {
            cv.entity_id: vol.All({text(80, 1): vol.Any("", ident)}, vol.Length(max=60)),
        },
        vol.Optional("pickup_reminder", default=True): cv.boolean,
        # Ret forsiden (0.61.0): the order of Hjem's cards for the whole family, and the ones hidden (card keys).
        vol.Optional("home_order", default=list): vol.All(cv.ensure_list, [text(20, 1)], vol.Length(max=30)),
        vol.Optional("home_hidden", default=list): vol.All(cv.ensure_list, [text(20, 1)], vol.Length(max=30)),
        vol.Optional("skema_hide", default=list): vol.All(cv.ensure_list, [text(60, 1)], vol.Length(max=20)),
        # How each to-do list looks under Lister: a shopping list or a fixed list, its colour, icon and note.
        vol.Optional("lists", default={}): {
            cv.entity_id: {
                vol.Optional("kind", default="list"): vol.In(("list", "fixed")),
                vol.Optional("color", default="#6E4AFF"): hex_color,
                vol.Optional("icon", default="lists"): text(20),
                vol.Optional("note", default=""): text(120),
            }
        },
    }
)

# Mirrored in KINDS in frontend/hv-appliances.js.
APPLIANCE_KINDS = (
    "airfryer",
    "charger",
    "washer",
    "dryer",
    "dish",
    "oven",
    "hob",
    "coffee",
    "fridge",
    "freezer",
    "vacuum",
    "mower",
    "vent",
    "hood",
    "heatpump",
    "other",
)
# How Hverdagsro may start an appliance at the cheapest time: by itself (Home Connect or the family's own button),
# by switching its plug on, by a reminder to the planner, or not at all.
APPLIANCE_START = ("auto", "plug", "remind", "off")

# A programme's length and energy, as the family knows them (the panel shows estimates until then).
PROGRAM = vol.Schema(
    {
        vol.Required("min"): vol.All(vol.Coerce(int), vol.Range(min=1, max=1440)),
        vol.Optional("kwh"): vol.Any(None, vol.All(vol.Coerce(float), vol.Range(min=0, max=20))),
    }
)


def _appliance_room(value: Any) -> str | None:
    """The room an appliance stands in, or None (empty) to follow its area."""
    if value in (None, ""):
        return None
    result: str = text(60)(value)
    return result or None


APPLIANCE = vol.Schema(
    {
        vol.Required("id"): ident,
        vol.Required("entity"): cv.entity_id,
        vol.Optional("name", default=""): text(40),
        vol.Optional("kind", default="other"): vol.In(APPLIANCE_KINDS),
        vol.Optional("controls", default=[]): entity_list,
        vol.Optional("hidden", default=False): cv.boolean,
        # The room it stands in (a Husbyggeren room id or "area:<area_id>"); None follows its area in Home Assistant.
        vol.Optional("room", default=None): _appliance_room,
        # Programme key → { min, kwh }.
        vol.Optional("progs", default=dict): vol.All({text(80, 1): PROGRAM}, vol.Length(max=30)),
        vol.Optional("start", default="auto"): vol.In(APPLIANCE_START),
    }
)


QUICK = vol.Schema(
    {
        vol.Required("id"): ident,
        vol.Required("label"): text(30, 1),
        vol.Required("entity"): cv.entity_id,
        vol.Optional("icon", default="star"): text(20),
        vol.Optional("color", default="#11A39A"): hex_color,
        vol.Optional("desc", default=""): text(200),
        vol.Optional("cond", default={}): {
            vol.Optional("kind", default="always"): vol.In(("always", "time", "entity")),
            vol.Optional("entity", default=None): optional_entity,
            vol.Optional("from", default=6): vol.All(vol.Coerce(int), vol.Range(min=0, max=23)),
            vol.Optional("to", default=10): vol.All(vol.Coerce(int), vol.Range(min=0, max=23)),
        },
        vol.Optional("who", default=[]): id_list,
        vol.Optional("option", default=None): vol.Any(
            None,
            {
                vol.Required("label"): text(40, 1),
                vol.Required("variable"): vol.All(cv.string, vol.Match(r"^[a-z0-9_]{1,40}$")),
            },
        ),
        vol.Optional("countdown", default=0): vol.All(vol.Coerce(int), vol.Range(min=0, max=3600)),
        vol.Optional("then", default=""): vol.In(QUICK_THEN),
    }
)


def _routines(value: Any) -> dict[str, Any]:
    """Hent og bring, the routine boards and their own cards. Checked loosely, with a size limit."""
    if not isinstance(value, dict):
        raise vol.Invalid("expected an object")
    helpers = vol.Schema(
        vol.All(
            cv.ensure_list,
            [
                {
                    vol.Required("id"): ident,
                    vol.Required("name"): text(30, 1),
                    vol.Optional("color", default="#EC4899"): hex_color,
                }
            ],
            vol.Length(max=20),
        )
    )(value.get("helpers", []))
    pickups = value.get("pickups", {})
    boards = value.get("boards", {})
    cards = value.get("cards", [])
    if not isinstance(pickups, dict) or not isinstance(boards, dict) or not isinstance(cards, list):
        raise vol.Invalid("pickups and boards must be objects, cards a list")
    for board in boards.values():
        if not isinstance(board, dict) or any(
            key not in BOARD_SLOTS or not isinstance(v, list) for key, v in board.items()
        ):
            raise vol.Invalid("a board has morgen, eftermiddag and aften lists")
    weeks = value.get("weeks", {})
    if not isinstance(weeks, dict) or any(
        not isinstance(k, str) or len(k) > 10 or not isinstance(v, dict) for k, v in weeks.items()
    ):
        raise vol.Invalid("weeks must be an object of weeks")
    clean = {"helpers": helpers, "pickups": pickups, "boards": boards, "cards": cards}
    if weeks:
        clean["weeks"] = weeks
    if len(json.dumps(clean, separators=(",", ":"))) > MAX_ROUTINES_BYTES:
        raise vol.Invalid("too much")
    return clean


PINS = vol.Schema({ident: {vol.Required("text"): text(140, 1), vol.Optional("until", default=None): iso_date}})


def _unique_ids(items: list[dict[str, Any]]) -> list[dict[str, Any]]:
    seen: set[str] = set()
    for item in items:
        if item["id"] in seen:
            raise vol.Invalid(f"duplicate id {item['id']}")
        seen.add(item["id"])
    return items


def _house(value: Any) -> dict[str, Any]:
    if not isinstance(value, dict):
        raise vol.Invalid("expected an object")
    for key in ("rooms", "walls", "areas", "items"):
        if not isinstance(value.get(key, []), list):
            raise vol.Invalid(f"{key} must be a list")
    if len(json.dumps(value, separators=(",", ":"))) > MAX_HOUSE_BYTES:
        raise vol.Invalid("the drawing is too large")
    return {
        "name": str(value.get("name", ""))[:60],
        "rooms": value.get("rooms", []),
        "walls": value.get("walls", []),
        "areas": value.get("areas", []),
        "items": value.get("items", []),
    }


# ---------------------------------------------------------------------- Husbillede (0.34.0)
# A picture is an address the browser can load: a path on Home Assistant (/local/...) or http(s). Nothing that could
# run (javascript:), nothing that breaks out of an attribute or a CSS url().
_PIC = re.compile(r"^(/|https?://)[^\s\"'<>()\\`]{0,299}$")
_ROOM_KEY = re.compile(r"^(area:)?[a-z0-9][a-z0-9_-]{0,47}$")
_LIGHT = re.compile(r"^(light|switch)\.[a-z0-9_]{1,120}$")
_COORD = 100_000.0


def picture(value: Any) -> str:
    """A picture's address, or "" for none."""
    if value in (None, ""):
        return ""
    text = str(value).strip()
    if not _PIC.match(text) or text.lower().startswith("//"):
        raise vol.Invalid("a picture is a /local/... path or an http(s) address")
    return text


def _num(value: Any, low: float = -_COORD, high: float = _COORD, digits: int = 2) -> float:
    if isinstance(value, bool) or not isinstance(value, int | float) or value != value:
        raise vol.Invalid("expected a number")
    if not low <= value <= high:
        raise vol.Invalid("number out of range")
    return round(float(value), digits)


def _point(value: Any) -> list[float]:
    if not isinstance(value, list | tuple) or len(value) != 2:
        raise vol.Invalid("a point is [x, y]")
    return [_num(value[0]), _num(value[1])]


def _outline(value: Any) -> list[list[float]]:
    if not isinstance(value, list) or not 3 <= len(value) <= MAX_HUSBILLEDE_POINTS:
        raise vol.Invalid(f"an outline has 3 to {MAX_HUSBILLEDE_POINTS} corners")
    return [_point(p) for p in value]


def _husbillede(value: Any) -> dict[str, Any]:
    """The picture of the house: {day, night, size: [w, h], affine: [a, b, c, d, e, f] | None (Husbyggeren cm → picture
    px: x' = a·x + b·y + c, y' = d·x + e·y + f), anchors: [{cm, px}], rooms: {room id: {poly?, pin?, cut?}},
    lights: [{entity, url, x?, y?, tints: [{hue, url}]}]}. An empty object is no picture (the room list as before)."""
    if not isinstance(value, dict):
        raise vol.Invalid("expected an object")
    out: dict[str, Any] = {"day": picture(value.get("day")), "night": picture(value.get("night"))}
    size = value.get("size")
    if size not in (None, []):
        if not isinstance(size, list | tuple) or len(size) != 2:
            raise vol.Invalid("size is [width, height]")
        out["size"] = [int(_num(size[0], 1, 20_000)), int(_num(size[1], 1, 20_000))]
    affine = value.get("affine")
    if affine is not None:
        if not isinstance(affine, list) or len(affine) != 6:
            raise vol.Invalid("affine is [a, b, c, d, e, f]")
        out["affine"] = [_num(v, -1e6, 1e6, 6) for v in affine]
    anchors = value.get("anchors") or []
    if not isinstance(anchors, list) or len(anchors) > 8:
        raise vol.Invalid("at most 8 anchor pairs")
    if anchors:
        clean_anchors = []
        for anchor in anchors:
            if not isinstance(anchor, dict):
                raise vol.Invalid("an anchor is {cm, px}")
            clean_anchors.append({"cm": _point(anchor.get("cm")), "px": _point(anchor.get("px"))})
        out["anchors"] = clean_anchors
    rooms = value.get("rooms") or {}
    if not isinstance(rooms, dict) or len(rooms) > MAX_HUSBILLEDE_ROOMS:
        raise vol.Invalid(f"at most {MAX_HUSBILLEDE_ROOMS} rooms")
    clean_rooms: dict[str, Any] = {}
    for key, room in rooms.items():
        if not isinstance(key, str) or not _ROOM_KEY.match(key) or not isinstance(room, dict):
            raise vol.Invalid("a room is keyed by its id")
        item: dict[str, Any] = {}
        if room.get("poly") not in (None, []):
            item["poly"] = _outline(room["poly"])
        if room.get("pin") not in (None, []):
            item["pin"] = _point(room["pin"])
        if room.get("cut"):
            item["cut"] = picture(room["cut"])
        if room.get("hide"):
            item["hide"] = True
        if item:
            clean_rooms[key] = item
    out["rooms"] = clean_rooms
    lights = value.get("lights") or []
    if not isinstance(lights, list) or len(lights) > MAX_HUSBILLEDE_LIGHTS:
        raise vol.Invalid(f"at most {MAX_HUSBILLEDE_LIGHTS} light layers")
    clean_lights: list[dict[str, Any]] = []
    seen: set[str] = set()
    for light in lights:
        if not isinstance(light, dict) or not _LIGHT.match(str(light.get("entity", ""))):
            raise vol.Invalid("a light layer has a light (or switch) entity")
        entity = str(light["entity"])
        if entity in seen:
            raise vol.Invalid(f"{entity} has two light layers")
        seen.add(entity)
        layer: dict[str, Any] = {"entity": entity, "url": picture(light.get("url"))}
        if light.get("x") is not None and light.get("y") is not None:
            layer["x"], layer["y"] = _num(light["x"]), _num(light["y"])
        tints = light.get("tints") or []
        if not isinstance(tints, list) or len(tints) > 6:
            raise vol.Invalid("at most 6 coloured layers per light")
        if tints:
            layer["tints"] = [
                {"hue": int(_num(t.get("hue"), 0, 360)) % 360, "url": picture(t.get("url"))}
                for t in tints
                if isinstance(t, dict) and t.get("url")
            ]
        clean_lights.append(layer)
    out["lights"] = clean_lights
    if len(json.dumps(out, separators=(",", ":"))) > MAX_HUSBILLEDE_BYTES:
        raise vol.Invalid("the picture settings are too large")
    if not out["day"] and not out["night"]:
        # No picture: nothing else is kept either (the Rum tab is the room list again).
        return {}
    return out


# ---------------------------------------------------------------------- Husfront (0.35.0)
_ENTITY = re.compile(r"^[a-z0-9_]{1,40}\.[a-z0-9_]{1,120}$")
# An outline for an SVG path: its commands and numbers, nothing else.
_SVG_PATH = re.compile(r"^[MmLlHhVvCcSsQqTtAaZz0-9 ,.\-]{1,4000}$")
_LAYER_PLACES = ("back", "light", "mid", "front")
_SPOT_ACTS = ("toggle", "more", "waste", "alarm")


def _entity(value: Any) -> str:
    text = str(value or "").strip()
    if not _ENTITY.match(text):
        raise vol.Invalid(f"not an entity: {text[:60]}")
    return text


def _items(value: Any, what: str, most: int = MAX_HUSFRONT_ITEMS) -> list[dict[str, Any]]:
    items = value or []
    if not isinstance(items, list) or len(items) > most or not all(isinstance(item, dict) for item in items):
        raise vol.Invalid(f"{what}: a list of at most {most}")
    return items


def _box(value: Any) -> list[float]:
    if not isinstance(value, list | tuple) or len(value) != 4:
        raise vol.Invalid("a box is [left, top, right, bottom]")
    box = [_num(v) for v in value]
    if box[2] <= box[0] or box[3] <= box[1]:
        raise vol.Invalid("a box is [left, top, right, bottom]")
    return box


def _svg_path(value: Any) -> str:
    text = str(value or "").strip()
    if not _SVG_PATH.match(text) or text[0] not in "Mm":
        raise vol.Invalid("not an outline")
    return text


def _when(value: Any) -> dict[str, Any]:
    """When something shows: {entity, is: [states]} | {entity, not: [states]} | {entity, max: number}. All must hold."""
    if not isinstance(value, dict):
        raise vol.Invalid("a condition is {entity, is | not | max}")
    out: dict[str, Any] = {"entity": _entity(value.get("entity"))}
    for key in ("is", "not"):
        if key in value:
            states = value[key] if isinstance(value[key], list) else [value[key]]
            if not 1 <= len(states) <= 12:
                raise vol.Invalid("1 to 12 states")
            out[key] = [str(state)[:80] for state in states]
    if value.get("max") is not None:
        out["max"] = _num(value["max"])
    if len(out) == 1:
        out["is"] = ["on"]
    return out


def _front_car(value: dict[str, Any]) -> dict[str, Any]:
    car: dict[str, Any] = {"name": str(value.get("name") or "").strip()[:40]}
    if not car["name"]:
        raise vol.Invalid("a car has a name")
    # `ev`: the car's name in EV Planner, which knows its charge, whether it is home and whether it charges.
    if value.get("ev"):
        car["ev"] = str(value["ev"]).strip()[:80]
    for key in ("home", "plugged", "charging", "done", "warn"):
        if value.get(key):
            car[key] = _when(value[key])
    for key in ("soc", "lock", "garage"):
        if value.get(key):
            car[key] = _entity(value[key])
    for key in ("image", "image_plugged", "image_charging"):
        if value.get(key):
            car[key] = picture(value[key])
    if value.get("cable"):
        car["cable"] = _svg_path(value["cable"])
    for key in ("port", "badge"):
        if value.get(key):
            car[key] = _point(value[key])
    for key in ("box", "garage_box"):
        if value.get(key):
            car[key] = _box(value[key])
    return car


def _garden(value: dict[str, Any], out: dict[str, Any]) -> None:
    """Where the occasions stand in front of the house (0.55), in the picture's pixels."""
    if value.get("flag"):
        flag = value["flag"]
        if not isinstance(flag, list) or len(flag) != 3:
            raise vol.Invalid("the flag is [x, y, height]")
        out["flag"] = [*_point(flag[:2]), _num(flag[2], 1)]
    if value.get("fire"):
        fire = value["fire"]
        if not isinstance(fire, list) or len(fire) not in (2, 3):
            raise vol.Invalid("the fire is [x, y] or [x, y, size]")
        out["fire"] = [*_point(fire[:2]), *([_num(fire[2], 0.1, 20)] if len(fire) == 3 else [])]
    for key, most in (("pumpkins", 4), ("flowers", 3)):
        spots = value.get(key) or []
        if not isinstance(spots, list) or len(spots) > 12:
            raise vol.Invalid(f"{key}: a list of at most 12")
        items = []
        for spot in spots:
            if not isinstance(spot, list) or not 3 <= len(spot) <= most:
                raise vol.Invalid(f"{key}: [x, y, width]")
            item = [*_point(spot[:2]), _num(spot[2], 1)]
            if len(spot) == 4:
                if not isinstance(spot[3], bool | int) or spot[3] not in (0, 1):
                    raise vol.Invalid("carved is true or false")
                item.append(1 if spot[3] else 0)
            items.append(item)
        if items:
            out[key] = items


def _husfront(value: Any) -> dict[str, Any]:
    """The front of the house: {day, dusk, night, winter: addresses, size: [w, h] (every point is in these pixels),
    snow: entity (on = the winter picture lies over), eave: [[x, y], [x, y]] (where garlands hang),
    layers: [{url, at: back|light|mid|front, when: [conditions], light?: entity (brightness), occasion?}],
    windows: [{room, box, path?, lamp?, sill?: false = something hides the sill, nothing stands on it}], cars: [...],
    spots: [{box, act, entities?, name?}], and where the occasions are put up in the garden (0.55): flag [x, y, height]
    (the flagpole's foot), fire [x, y, size?] (Sankt Hans), pumpkins [[x, y, width, carved?]], flowers [[x, y, width]]}.
    {} = none."""
    if not isinstance(value, dict):
        raise vol.Invalid("expected an object")
    out: dict[str, Any] = {key: picture(value.get(key)) for key in ("day", "dusk", "night", "winter")}
    size = value.get("size")
    if size not in (None, []):
        if not isinstance(size, list | tuple) or len(size) != 2:
            raise vol.Invalid("size is [width, height]")
        out["size"] = [int(_num(size[0], 1, 20_000)), int(_num(size[1], 1, 20_000))]
    if value.get("snow"):
        out["snow"] = _entity(value["snow"])
    if value.get("eave"):
        eave = value["eave"]
        if not isinstance(eave, list) or len(eave) != 2:
            raise vol.Invalid("the eave is two points")
        out["eave"] = [_point(p) for p in eave]
    out["layers"] = []
    for layer in _items(value.get("layers"), "layers"):
        item: dict[str, Any] = {"url": picture(layer.get("url")), "at": layer.get("at") or "mid"}
        if not item["url"] or item["at"] not in _LAYER_PLACES:
            raise vol.Invalid(f"a layer has a picture and a place ({', '.join(_LAYER_PLACES)})")
        when = layer.get("when") or []
        conditions = [_when(c) for c in (when if isinstance(when, list) else [when])]
        if len(conditions) > 6:
            raise vol.Invalid("at most 6 conditions")
        if conditions:
            item["when"] = conditions
        if layer.get("light"):
            item["light"] = _entity(layer["light"])
        if layer.get("occasion"):
            item["occasion"] = ident(layer["occasion"])
        out["layers"].append(item)
    out["windows"] = []
    for window in _items(value.get("windows"), "windows"):
        room = str(window.get("room") or "")
        if not _ROOM_KEY.match(room):
            raise vol.Invalid("a window has a room")
        item = {"room": room, "box": _box(window.get("box"))}
        if window.get("path"):
            item["path"] = _svg_path(window["path"])
        if window.get("lamp"):
            item["lamp"] = [max(0.0, min(1.0, v)) for v in _point(window["lamp"])]
        if window.get("sill") is False:
            item["sill"] = False
        out["windows"].append(item)
    out["cars"] = [_front_car(car) for car in _items(value.get("cars"), "cars", 4)]
    out["spots"] = []
    for spot in _items(value.get("spots"), "spots"):
        item = {"box": _box(spot.get("box")), "act": spot.get("act") or "toggle"}
        if item["act"] not in _SPOT_ACTS:
            raise vol.Invalid(f"a spot does one of {', '.join(_SPOT_ACTS)}")
        entities = spot.get("entities") or []
        if not isinstance(entities, list) or len(entities) > 12:
            raise vol.Invalid("at most 12 entities")
        if entities:
            item["entities"] = [_entity(e) for e in entities]
        elif item["act"] in ("toggle", "more"):
            raise vol.Invalid("a spot has entities")
        if spot.get("name"):
            item["name"] = str(spot["name"]).strip()[:60]
        out["spots"].append(item)
    _garden(value, out)
    if len(json.dumps(out, separators=(",", ":"))) > MAX_HUSFRONT_BYTES:
        raise vol.Invalid("the picture settings are too large")
    if not out["day"] and not out["night"]:
        return {}
    return out


# ---------------------------------------------------------------------- 3D-hus (0.38.0)
_KEY3 = re.compile(r"^[A-Za-z0-9:_.-]{1,80}$")
_REV3 = re.compile(r"^[a-f0-9]{16,40}$")
_ENT3 = re.compile(r"^[a-z_]+\.[a-z0-9_]{1,120}$")
_KIND3 = re.compile(r"^[a-z0-9_-]{1,24}$")


_HEX3 = re.compile(r"^#[0-9a-fA-F]{6}$")
# what a library piece may carry besides its place and size (0.39): numbers, colours, yes/no, words
_EXTRA_NUM3 = {
    "y": (-5, 20),
    "ctop": (0, 3),
    "ret": (0, 10),
    "rd": (0, 5),
    "side": (-1, 1),
    "seed": (0, 999),
    "coats": (0, 20),
    "long": (0, 3),
    "chaise": (0, 3),
    "rooms": (1, 8),
    "sink": (-10, 10),
    "basin": (-5, 5),
}
_EXTRA_HEX3 = ("col", "top", "frame", "tap", "bed", "art")
_EXTRA_BOOL3 = ("pin", "hung", "round", "canopy", "down", "clothes", "spin", "tower")
_EXTRA_WORD3 = ("fill", "kind", "own", "set")
_PL3 = ("Gulv", "Væg", "Loft", "På møbel")
_GROUP3 = ("mob", "app", "skab", "pynt")
_FLOOR3 = ("boards", "tiles", "epoxy")


def _key3(value: Any) -> str:
    text = str(value)
    if not _KEY3.match(text):
        raise vol.Invalid("a 3D key is letters, digits and : _ . -")
    return text


def _model3d(value: Any) -> dict[str, Any]:
    """The 3D house: {file: {size, at, kept, drawn}, rooms: {room: {rev, yaw, bytes, bv}}, things: {id: {show, dx, dz, turn}},
    extra: {room: [library items]}, lamps: {id: {ent}}}. The geometry itself is never in here (model3d.py)."""
    if value in (None, {}):
        return {}
    if not isinstance(value, dict):
        raise vol.Invalid("expected an object")
    if len(json.dumps(value, separators=(",", ":"))) > MAX_MODEL3D_BYTES:
        raise vol.Invalid("the 3D house settings are too large")
    out: dict[str, Any] = {"file": {}, "rooms": {}, "things": {}, "extra": {}, "lamps": {}}
    file = value.get("file") or {}
    if isinstance(file, dict):
        out["file"] = {
            "size": int(_num(file.get("size", 0), 0, 1e10, 0)),
            "at": str(file.get("at", ""))[:40],
            "kept": bool(file.get("kept", False)),
        }
        # 0.53: the file was made from Husbyggeren's drawing (no file of the family's own)
        if file.get("drawn"):
            out["file"]["drawn"] = True
    rooms = value.get("rooms") or {}
    if not isinstance(rooms, dict) or len(rooms) > MAX_MODEL3D_ROOMS:
        raise vol.Invalid(f"at most {MAX_MODEL3D_ROOMS} rooms")
    for key, room in rooms.items():
        if not isinstance(room, dict) or not _REV3.match(str(room.get("rev", ""))):
            raise vol.Invalid("a 3D room needs its file name")
        # the room's fixed angle in quarter turns (0.62.2: also between them, as the room page is dragged round)
        yaw = _num(room.get("yaw", 0), 0, 4, 3) % 4
        out["rooms"][_key3(key)] = {
            "rev": str(room["rev"]),
            "yaw": int(yaw) if yaw == int(yaw) else yaw,
            "bytes": int(_num(room.get("bytes", 0), 0, 1e9, 0)),
        }
        # the version of the builder that made the room (0.47): an older one is offered a rebuild
        bv = room.get("bv")
        if isinstance(bv, int) and not isinstance(bv, bool) and 0 <= bv <= 1000:
            out["rooms"][_key3(key)]["bv"] = bv
    things = value.get("things") or {}
    if not isinstance(things, dict) or len(things) > MAX_MODEL3D_THINGS:
        raise vol.Invalid(f"at most {MAX_MODEL3D_THINGS} pieces of furniture")
    for key, thing in things.items():
        if not isinstance(thing, dict):
            raise vol.Invalid("expected an object")
        item: dict[str, Any] = {"show": int(_num(thing.get("show", 0), 0, 2, 0))}
        for axis in ("dx", "dz", "turn", "dy"):
            if thing.get(axis):
                item[axis] = _num(thing[axis], -100, 100, 3)
        # the entity a thing of the file follows (0.44): a TV, a speaker, a built-in appliance
        if thing.get("ent"):
            if not _ENT3.match(str(thing["ent"])):
                raise vol.Invalid("not an entity id")
            item["ent"] = str(thing["ent"])
        out["things"][_key3(key)] = item
    extra = value.get("extra") or {}
    if not isinstance(extra, dict) or len(extra) > MAX_MODEL3D_ROOMS:
        raise vol.Invalid("expected an object")
    count = 0
    for key, items in extra.items():
        if not isinstance(items, list):
            raise vol.Invalid("expected a list")
        clean = []
        for item in items:
            count += 1
            if not isinstance(item, dict) or count > MAX_MODEL3D_THINGS:
                raise vol.Invalid("too many added things")
            one: dict[str, Any] = {"id": _key3(item.get("id", ""))}
            for kind in ("fk", "lk"):
                if item.get(kind):
                    if not _KIND3.match(str(item[kind])):
                        raise vol.Invalid("unknown kind")
                    one[kind] = str(item[kind])
            if "fk" not in one and "lk" not in one:
                raise vol.Invalid("an added thing is furniture (fk) or a lamp (lk)")
            for axis in ("x", "z", "turn"):
                one[axis] = _num(item.get(axis, 0), -_COORD, _COORD, 3)
            for axis in ("w", "d", "h"):
                one[axis] = _num(item.get(axis, 0.5), 0.02, 20, 3)
            if item.get("ent"):
                if not _ENT3.match(str(item["ent"])):
                    raise vol.Invalid("not an entity id")
                one["ent"] = str(item["ent"])
            if item.get("ent2"):
                if not _ENT3.match(str(item["ent2"])):
                    raise vol.Invalid("not an entity id")
                one["ent2"] = str(item["ent2"])
            if item.get("name"):
                one["name"] = str(item["name"]).strip()[:60]
            for key2, (low, high) in _EXTRA_NUM3.items():
                if item.get(key2) is not None and item.get(key2) is not False:
                    one[key2] = _num(item[key2], low, high, 3)
            for key2 in _EXTRA_HEX3:
                if item.get(key2):
                    if not _HEX3.match(str(item[key2])):
                        raise vol.Invalid("a colour is #rrggbb")
                    one[key2] = str(item[key2])
            for key2 in _EXTRA_BOOL3:
                if item.get(key2):
                    one[key2] = True
            for key2 in _EXTRA_WORD3:
                if item.get(key2):
                    if not _KIND3.match(str(item[key2])):
                        raise vol.Invalid("unknown kind")
                    one[key2] = str(item[key2])
            clean.append(one)
        out["extra"][_key3(key)] = clean
    lamps = value.get("lamps") or {}
    if not isinstance(lamps, dict) or len(lamps) > MAX_MODEL3D_THINGS:
        raise vol.Invalid("too many lamps")
    for key, lamp in lamps.items():
        if not isinstance(lamp, dict):
            raise vol.Invalid("expected an object")
        ent = str(lamp.get("ent") or "")
        if ent and not _ENT3.match(ent):
            raise vol.Invalid("not an entity id")
        out["lamps"][_key3(key)] = {"ent": ent, **({"skip": True} if lamp.get("skip") else {})}
    # how each room is made from the file (0.39): sides closed, tiled stretches, rooms drawn with it, the floor, and
    # the wall towards the viewer and its openings (0 vis, 1 gennemsigtig, 2 skjul)
    opts = value.get("opts") or {}
    if not isinstance(opts, dict) or len(opts) > MAX_MODEL3D_ROOMS:
        raise vol.Invalid("expected an object")
    out_opts: dict[str, Any] = {}
    for key, room in opts.items():
        if not isinstance(room, dict):
            raise vol.Invalid("expected an object")
        one = {}
        shut = room.get("shut") or []
        if not isinstance(shut, list) or len(shut) > 64:
            raise vol.Invalid("expected a list")
        if shut:
            one["shut"] = sorted({int(_num(v, 0, 63, 0)) for v in shut})
        tiles = room.get("tiles") or []
        if not isinstance(tiles, list) or len(tiles) > 64:
            raise vol.Invalid("expected a list")
        clean_t: list[Any] = []
        for t in tiles:
            if isinstance(t, list) and len(t) == 3:
                clean_t.append([int(_num(t[0], 0, 63, 0)), _num(t[1], 0, 100, 3), _num(t[2], 0, 100, 3)])
            else:
                clean_t.append(int(_num(t, 0, 63, 0)))
        if clean_t:
            one["tiles"] = clean_t
        joined = room.get("with") or []
        if not isinstance(joined, list) or len(joined) > 8:
            raise vol.Invalid("expected a list")
        if joined:
            one["with"] = [_key3(v) for v in joined]
        if room.get("floor"):
            if room["floor"] not in _FLOOR3:
                raise vol.Invalid("unknown floor")
            one["floor"] = room["floor"]
        for key2 in ("near", "nearOp"):
            if room.get(key2) is not None:
                one[key2] = int(_num(room[key2], 0, 2, 0))
        if one:
            out_opts[_key3(key)] = one
    if out_opts:
        out["opts"] = out_opts
    # the family's own models in the library (0.42): which stored model, its name, group, size and placement
    mine = value.get("mine") or []
    if not isinstance(mine, list) or len(mine) > MAX_MODEL3D_MINE:
        raise vol.Invalid(f"at most {MAX_MODEL3D_MINE} own models")
    clean_m = []
    for model in mine:
        if not isinstance(model, dict) or not _REV3.match(str(model.get("id", ""))):
            raise vol.Invalid("an own model needs its file name")
        size = model.get("s")
        if not isinstance(size, list) or len(size) != 3:
            raise vol.Invalid("an own model needs its size")
        clean_m.append(
            {
                "id": str(model["id"]),
                "n": str(model.get("n") or "").strip()[:60],
                "g": model.get("g") if model.get("g") in _GROUP3 else "mob",
                "s": [_num(v, 0.02, 20, 3) for v in size],
                "pl": model.get("pl") if model.get("pl") in _PL3 else "Gulv",
            }
        )
    if clean_m:
        out["mine"] = clean_m
    return out


# ---------------------------------------------------------------------- Planlæggeren (0.68.0)
# A plan is a document like a note: days (juleaften, julefrokost …) and blocks of text and smart lists (to-dos that
# show in Opgaver, shopping linked to real products, who brings what, a time plan, a packing list per person, a drive
# with charging stops). Templates are plans of kind "template"; an archived plan keeps its place in Arkiv.
def _num_or_none(value: Any, low: float, high: float) -> float | None:
    if value in (None, ""):
        return None
    try:
        number = float(str(value).replace(",", "."))
    except ValueError as err:
        raise vol.Invalid("expected a number") from err
    if not low <= number <= high:
        raise vol.Invalid("number out of range")
    return round(number, 2)


def _product(value: Any) -> dict[str, Any] | None:
    """A real product from the shop (Middagsro's search): its id, name, price and picture."""
    if value in (None, "", {}):
        return None
    if not isinstance(value, dict):
        raise vol.Invalid("expected a product")
    image = str(value.get("image") or "").strip()
    if image and (not image.startswith(("https://", "/")) or len(image) > 400 or re.search(r"[\s\"'<>()\\`]", image)):
        image = ""
    product: dict[str, Any] = {
        "id": text(40, 1)(str(value.get("id", ""))),
        "name": text(120, 1)(value.get("name", "")),
        "price": _num_or_none(value.get("price"), 0, 100_000),
        "image": image or None,
    }
    # the shop it was found in (Middagsro 3.1.5+), kept only when known
    if store := text(40)(str(value.get("store") or "")):
        product["store"] = store
    if entry := text(40)(str(value.get("entry") or value.get("entry_id") or "")):
        product["entry"] = entry
    return product


_URL = re.compile(r"^https?://[^\s\"'<>`\\]{3,490}$", re.IGNORECASE)


def _link(value: Any) -> str:
    """A web address on a line or a link block: http(s) only, no spaces or quotes."""
    url = str(value or "").strip()
    if not url:
        return ""
    if not _URL.match(url):
        raise vol.Invalid("expected a web address")
    return url


def _alt(value: Any) -> dict[str, Any] | None:
    """A budget line's second choice: a short text and a price."""
    if value in (None, "", {}):
        return None
    if not isinstance(value, dict):
        raise vol.Invalid("expected a choice")
    return {"text": text(120)(value.get("text", "")), "price": _num_or_none(value.get("price"), 0, 10_000_000)}


def _budget(value: Any) -> dict[str, Any] | None:
    """A budget block's people, days and (optional) limit; without them the plan's own count is used."""
    if value in (None, "", {}):
        return None
    if not isinstance(value, dict):
        raise vol.Invalid("expected a budget")

    def money(v: Any) -> float | None:
        # "8.000" and "8.000,50" are Danish thousands
        if isinstance(v, str) and re.fullmatch(r"\s*\d{1,3}(\.\d{3})+(,\d+)?\s*", v):
            v = v.replace(".", "")
        return _num_or_none(v, 0, 100_000_000)

    def count(v: Any, high: int) -> int | None:
        n = money(v)
        if n is None:
            return None
        if not 1 <= n <= high:
            raise vol.Invalid("number out of range")
        return round(n)

    return {
        "people": count(value.get("people"), 100),
        "days": count(value.get("days"), 366),
        "limit": money(value.get("limit")),
    }


def _table(value: Any) -> dict[str, Any] | None:
    """A small table: rows of cells (up to 30 rows and 8 columns), the first row is the heading."""
    if value in (None, "", {}):
        return None
    if not isinstance(value, dict):
        raise vol.Invalid("expected a table")
    rows = [
        [text(200)(str(cell if cell is not None else "")) for cell in list(row)[:8]]
        for row in list(value.get("rows") or [])[:30]
        if isinstance(row, list | tuple)
    ]
    width = max((len(r) for r in rows), default=0)
    return {"rows": [r + [""] * (width - len(r)) for r in rows]}


_IMAGE_ID = re.compile(r"^[a-f0-9]{20,40}$")


def _image(value: Any) -> dict[str, Any] | None:
    """A picture in a plan: the id of its private file and a caption."""
    if value in (None, "", {}):
        return None
    if not isinstance(value, dict) or not _IMAGE_ID.match(str(value.get("id", ""))):
        raise vol.Invalid("expected a picture")
    ratio = value.get("ratio")
    return {
        "id": str(value["id"]),
        "caption": text(200)(value.get("caption", "")),
        "ratio": _num(ratio, 0.1, 10, 3) if ratio not in (None, "") else None,
    }


def _linkcard(value: Any) -> dict[str, Any] | None:
    """A link block: the address, its title and site."""
    if value in (None, "", {}):
        return None
    if not isinstance(value, dict):
        raise vol.Invalid("expected a link")
    return {
        "url": _link(value.get("url", "")),
        "title": text(200)(value.get("title", "")),
        "site": text(80)(value.get("site", "")),
    }


def _edited(value: Any) -> dict[str, Any] | None:
    """Who changed the plan last, and when."""
    if value in (None, "", {}):
        return None
    if not isinstance(value, dict):
        raise vol.Invalid("expected who and when")
    return {"by": text(60)(value.get("by", "")), "at": text(40)(value.get("at", ""))}


def _fmt(value: Any) -> list[list[Any]]:
    """Formatting inside a line (0.73.0): [from, to, kind] with kind b, i, u, s, m, or [from, to, "a", address]."""
    if value is None:
        return []
    if not isinstance(value, list):
        raise vol.Invalid("expected formatting")
    out: list[list[Any]] = []
    for f in value[:60]:
        if not isinstance(f, (list, tuple)) or len(f) < 3 or f[2] not in ("b", "i", "u", "s", "m", "a"):
            continue
        a, b = int(f[0]), int(f[1])
        if not 0 <= a < b <= 4000:
            continue
        if f[2] == "a":
            href = str(f[3] if len(f) > 3 else "")
            if not re.match(r"^(https?://|mailto:|tel:)[^\s\"'<>]{1,500}$", href, re.I):
                continue
            out.append([a, b, "a", href])
        else:
            out.append([a, b, f[2]])
    return out


PL_ITEM = vol.Schema(
    {
        vol.Required("id"): ident,
        vol.Optional("text", default=""): text(300),
        vol.Optional("fmt"): _fmt,
        # a list line's step in (0 to 3)
        vol.Optional("lv"): vol.Any(None, vol.All(vol.Coerce(int), vol.Range(min=0, max=3))),
        vol.Optional("done", default=False): cv.boolean,
        # Who: a member's id, or a name of someone outside the family ("Mormor og morfar").
        vol.Optional("who", default=[]): vol.All(cv.ensure_list, [text(60, 1)], vol.Length(max=8)),
        vol.Optional("due", default=None): vol.Any(None, iso_date),
        vol.Optional("qty", default=1): vol.All(vol.Coerce(float), vol.Range(min=0, max=999)),
        vol.Optional("price", default=None): lambda v: _num_or_none(v, 0, 100_000),
        vol.Optional("product", default=None): _product,
        vol.Optional("time", default=None): vol.Any(None, hhmm),
        vol.Optional("list", default=None): vol.Any(None, ident),
        vol.Optional("value", default=""): text(40),
        # A time plan's line can be the day before (-1) or after (1) its day.
        vol.Optional("offset", default=0): vol.All(vol.Coerce(int), vol.Range(min=-7, max=7)),
        # Budget: the price is for all, per person, per day or per person per day; optional lines don't count; a
        # line may have a second choice (B) with its own price.
        vol.Optional("unit", default="total"): vol.In(PLAN_UNITS),
        vol.Optional("opt", default=False): cv.boolean,
        vol.Optional("link", default=""): _link,
        vol.Optional("alt", default=None): _alt,
        vol.Optional("pick", default="a"): vol.In(("a", "b")),
    }
)
PL_LIST = vol.Schema(
    {
        vol.Required("id"): ident,
        vol.Optional("name", default=""): text(40),
        vol.Optional("member", default=None): vol.Any(None, ident),
    }
)


def _drive(value: Any) -> dict[str, Any] | None:
    """A drive: where to, when, which car, and the last worked-out route (kept small: the line has 120 points)."""
    if value in (None, "", {}):
        return None
    if not isinstance(value, dict):
        raise vol.Invalid("expected a drive")
    if len(json.dumps(value)) > 40_000:
        raise vol.Invalid("the drive is too large")
    out: dict[str, Any] = {
        "to": text(200)(value.get("to", "")),
        "date": iso_date(value.get("date")),
        "arrive": hhmm(value.get("arrive")),
        "depart": hhmm(value.get("depart")),
        "car": text(80)(value.get("car", "")),
        "back": iso_date(value.get("back")),
        # charging at the place before the way home
        "charge": bool(value.get("charge")),
        # 0.71.0: another start than home, stops on the way, the place's point, there and back (or one way), and the
        # battery to start with when it is set by hand
        "from": _place(value.get("from")),
        "via": [p for p in (_place(v) for v in (value.get("via") or [])[:8]) if p],
        "dest": _place(value.get("dest")),
        "round": value.get("round") is not False,
        "soc": _soc(value.get("soc")),
        "route": None,
    }
    route = value.get("route")
    if isinstance(route, dict):
        line = [
            [_num(p[0], -180, 180, 5), _num(p[1], -90, 90, 5)]
            for p in (route.get("line") or [])[:120]
            if isinstance(p, list | tuple) and len(p) == 2
        ]
        out["route"] = {
            "to": text(200)(route.get("to", "")),
            "km": _num(route.get("km", 0), 0, 20_000, 1),
            "minutes": _num(route.get("minutes", 0), 0, 100_000, 0),
            "line": line,
            "chargers": [
                {
                    "name": text(120)(c.get("name", "")),
                    "operator": text(80)(c.get("operator", "")),
                    "km": _num(c.get("km", 0), 0, 20_000, 1),
                    "kw": _num(c.get("kw", 0), 0, 1000, 0),
                    "lat": _num(c.get("lat", 0), -90, 90, 5),
                    "lon": _num(c.get("lon", 0), -180, 180, 5),
                }
                for c in (route.get("chargers") or [])[:60]
                if isinstance(c, dict)
            ],
            "at": text(40)(route.get("at", "")),
            "nochg": bool(route.get("nochg")),
            "from": text(200)(route.get("from", "")),
            "legs": [
                {
                    "name": text(120)(leg.get("name", "")),
                    "km": _num(leg.get("km", 0), 0, 20_000, 1),
                    "minutes": _num(leg.get("minutes", 0), 0, 100_000, 0),
                }
                for leg in (route.get("legs") or [])[:8]
                if isinstance(leg, dict)
            ],
            "back": _back(route.get("back")),
        }
    return out


def _soc(value: Any) -> int | None:
    number = _num_or_none(value, 1, 100)
    return None if number is None else round(number)


def _place(value: Any) -> dict[str, Any] | None:
    """A place on the map: a name and its point (None when it has no point)."""
    if not isinstance(value, dict):
        return None
    try:
        lat, lon = _num(value.get("lat"), -90, 90, 5), _num(value.get("lon"), -180, 180, 5)
    except vol.Invalid:
        return None
    return {"name": text(200)(value.get("name", "")), "lat": lat, "lon": lon}


def _back(value: Any) -> dict[str, Any] | None:
    """The way back when it is not the same way (stops on the way out): km, minutes and the chargers along it."""
    if not isinstance(value, dict):
        return None
    return {
        "km": _num(value.get("km", 0), 0, 20_000, 1),
        "minutes": _num(value.get("minutes", 0), 0, 100_000, 0),
        "chargers": [
            {
                "name": text(120)(c.get("name", "")),
                "operator": text(80)(c.get("operator", "")),
                "km": _num(c.get("km", 0), 0, 20_000, 1),
                "kw": _num(c.get("kw", 0), 0, 1000, 0),
                "lat": _num(c.get("lat", 0), -90, 90, 5),
                "lon": _num(c.get("lon", 0), -180, 180, 5),
            }
            for c in (value.get("chargers") or [])[:60]
            if isinstance(c, dict)
        ],
    }


def _hhmm_required(value: Any) -> str:
    result = hhmm(value)
    if result is None:
        raise vol.Invalid("expected a time like 18:30")
    return result


def _party_image(value: Any) -> str | None:
    """A dish's picture: the id of a private plan picture."""
    if value in (None, ""):
        return None
    if not _IMAGE_ID.match(str(value)):
        raise vol.Invalid("expected a picture")
    return str(value)


# a picture in Home Assistant's own www folder (/local/…), such as the wifi's QR code
_LOCAL_IMAGE = re.compile(r"^/local/(?!.*\.\.)[A-Za-z0-9_\-./ ]{1,200}\.(png|jpe?g|webp|gif|svg)$", re.IGNORECASE)


def _party_wifi(value: Any) -> str | None:
    """The guests' wifi: a private plan picture, or a picture in the www folder (0.87.0)."""
    if value in (None, ""):
        return None
    if _LOCAL_IMAGE.match(str(value)):
        return str(value)
    return _party_image(value)


def _party_ai(ai: dict[str, Any]) -> dict[str, Any]:
    return {
        "tone": vol.In(PARTY_TONES)(ai.get("tone") or "hjertelig"),
        "len": vol.In(PARTY_LENGTHS)(ai.get("len") or "mellem"),
        "tts": optional_entity(ai.get("tts")),
        "voice": text(80)(ai.get("voice") or ""),
        "task": optional_entity(ai.get("task")),
        "where": vol.In(("kok", "stue", "alle"))(ai.get("where") or "stue"),
        "speakers": entity_list(ai.get("speakers") or []),
        # 0.91.14: the voice's own volume (a Sonos says an announcement at the room's volume without it)
        "vol": vol.All(vol.Coerce(int), vol.Range(min=0, max=100))(45 if ai.get("vol") is None else ai.get("vol")),
        # 0.91.15: the voice's volume per speaker
        "vols": party_vols(ai.get("vols")),
    }


def _course(value: Any) -> str:
    """A course: one of PARTY_COURSES, or the party's own (0.88.1), a short name."""
    name = " ".join(str(value or "").split())[:30]
    if not name:
        raise vol.Invalid("expected a course")
    return name


PARTY_STEP = vol.Schema(
    {
        vol.Required("id"): ident,
        vol.Required("t"): _hhmm_required,
        vol.Optional("title", default=""): text(60),
        vol.Optional("line", default=""): text(200),
        vol.Optional("scene", default="Hygge"): vol.In(PARTY_SCENES),
        # the AI says something when the step starts
        vol.Optional("say", default=False): cv.boolean,
        # what is served at this step (the menu's courses)
        vol.Optional("courses", default=[]): vol.All(cv.ensure_list, [_course], vol.Length(max=8)),
        # the music pauses (a speech on the TV, the countdown)
        vol.Optional("pause", default=False): cv.boolean,
        # the Godnat check comes up
        vol.Optional("check", default=False): cv.boolean,
    }
)
PARTY_DISH = vol.Schema(
    {
        vol.Required("id"): ident,
        vol.Optional("course", default="Hovedret"): _course,
        vol.Optional("name", default=""): text(80),
        vol.Optional("desc", default=""): text(240),
        vol.Optional("img", default=None): _party_image,
        # a drawn plate when there is no picture (0-11)
        vol.Optional("art", default=0): vol.All(vol.Coerce(int), vol.Range(min=0, max=11)),
    }
)
PARTY_LAMP = vol.Schema(
    {
        vol.Optional("on", default=True): cv.boolean,
        vol.Optional("bri", default=60): vol.All(vol.Coerce(int), vol.Range(min=1, max=100)),
        vol.Optional("c", default="2700"): vol.In(PARTY_LOOK_COLOURS),
        # 0.88.3: a colour picked on the wheel (hue 0-360, saturation 0-100) or a white (kelvin), over c
        vol.Optional("hs"): vol.All(
            [vol.Coerce(float)],
            vol.Length(min=2, max=2),
            lambda v: [round(min(360.0, max(0.0, v[0])), 1), round(min(100.0, max(0.0, v[1])), 1)],
        ),
        vol.Optional("k"): vol.All(vol.Coerce(int), vol.Range(min=1500, max=9000)),
    }
)


def party_look(value: Any) -> dict[str, Any] | None:
    """A scene built in Planlægger > Selskab (0.88.0): each lamp on or off, its brightness and colour. A lamp that is
    not in it is left as it is."""
    if value in (None, "", {}):
        return None
    if not isinstance(value, dict) or len(value) > 150:
        raise vol.Invalid("expected lamps")
    out: dict[str, Any] = {}
    for key, lamp in value.items():
        eid = cv.entity_id(key)
        if not eid.startswith("light."):
            raise vol.Invalid("expected a light")
        out[eid] = PARTY_LAMP(lamp if isinstance(lamp, dict) else {})
    return out


def party_vols(value: Any) -> dict[str, int] | None:
    """A scene's volume per speaker: {media_player: 0-100}."""
    if value in (None, "", {}):
        return None
    if not isinstance(value, dict) or len(value) > 20:
        raise vol.Invalid("expected speakers")
    out: dict[str, int] = {}
    for key, v in value.items():
        eid = cv.entity_id(key)
        if not eid.startswith("media_player."):
            raise vol.Invalid("expected a speaker")
        out[eid] = vol.All(vol.Coerce(int), vol.Range(min=0, max=100))(v)
    return out


PARTY_SCENE = vol.Schema(
    {
        vol.Optional("look", default=None): party_look,
        vol.Optional("scene", default=None): optional_entity,
        vol.Optional("uri", default=None): vol.Any(
            None, vol.All(cv.string, vol.Match(r"^spotify:[a-z]+:[A-Za-z0-9]{8,40}$"))
        ),
        vol.Optional("name", default=""): text(120),
        vol.Optional("account", default=""): vol.Any(None, text(80)),
        vol.Optional("vol", default=None): vol.Any(None, vol.All(vol.Coerce(int), vol.Range(min=0, max=100))),
        # 0.91.12: the volume per speaker (room); a speaker not in it gets vol, or is left as it is
        vol.Optional("vols", default=None): party_vols,
    }
)


def _party_end(value: Any) -> dict[str, Any] | None:
    """0.92.0: when the party ends: 3 hours after its last step (tail, the default), at a time, or when no music has
    played for a while after the last step (quiet)."""
    if not isinstance(value, dict):
        return None
    mode = vol.In(("tail", "time", "quiet"))(value.get("mode") or "tail")
    if mode == "tail":
        return None
    if mode == "time":
        at = hhmm(value.get("t"))
        return {"mode": "time", "t": at} if at else None
    return {"mode": "quiet"}


def _party_night(value: Any) -> dict[str, Any] | None:
    """0.92.0: Dæmp om natten: after a time (until 06:00) the music and the voice are this many percent lower."""
    if not isinstance(value, dict):
        return None
    return {
        "on": bool(value.get("on")),
        "at": hhmm(value.get("at")) or "23:00",
        "less": vol.All(vol.Coerce(int), vol.Range(min=0, max=80))(25 if value.get("less") is None else value["less"]),
    }


def _party(value: Any) -> dict[str, Any] | None:
    """Selskab (0.86.0): a party on the block's day. Its steps, scenes (a light scene and a playlist each), menu, the
    AI that presents it, the speakers and lamps, and the guests' wifi picture."""
    if value in (None, "", {}):
        return None
    if not isinstance(value, dict):
        raise vol.Invalid("expected a party")
    ai: dict[str, Any] = value["ai"] if isinstance(value.get("ai"), dict) else {}
    scenes: dict[str, Any] = value["scenes"] if isinstance(value.get("scenes"), dict) else {}
    return {
        "kind": vol.In(PARTY_KINDS)(value.get("kind") or "egen"),
        "start": hhmm(value.get("start")) or "18:00",
        "auto": value.get("auto") is not False,
        "guests": bool(value.get("guests")),
        "steps": vol.All(cv.ensure_list, [PARTY_STEP], vol.Length(max=30), _unique_ids)(value.get("steps") or []),
        # the party's own courses (0.88.1), beside PARTY_COURSES
        "courses": list(
            dict.fromkeys(
                c
                for c in vol.All(cv.ensure_list, [_course], vol.Length(max=12))(value.get("courses") or [])
                if c not in PARTY_COURSES
            )
        ),
        "scenes": {k: PARTY_SCENE(scenes[k]) for k in PARTY_SCENES if isinstance(scenes.get(k), dict)},
        "menu": vol.All(cv.ensure_list, [PARTY_DISH], vol.Length(max=20), _unique_ids)(value.get("menu") or []),
        "ai": _party_ai(ai),
        "music": entity_list(value.get("music") or []),
        "lights": entity_list(value.get("lights") or []),
        "wifi": _party_wifi(value.get("wifi")),
        **({"end": end} if (end := _party_end(value.get("end"))) else {}),
    }


def _party_settings(value: Any) -> dict[str, Any]:
    """Planlægger > Selskab (0.87.0): the scenes, speakers, lamps, AI and guest wifi every party uses. Only what has
    been set is kept: a party falls back on its own block for the rest (parties made before 0.87.0)."""
    if not isinstance(value, dict):
        return {}
    out: dict[str, Any] = {}
    scenes = value.get("scenes")
    if isinstance(scenes, dict):
        out["scenes"] = {k: PARTY_SCENE(scenes[k]) for k in PARTY_SCENES if isinstance(scenes.get(k), dict)}
    for key in ("music", "lights"):
        if key in value:
            out[key] = entity_list(value.get(key) or [])
    if isinstance(value.get("ai"), dict):
        out["ai"] = _party_ai(value["ai"])
    if "wifi" in value:
        out["wifi"] = _party_wifi(value.get("wifi"))
    if "white_off" in value:
        out["white_off"] = bool(value.get("white_off"))
    if isinstance(value.get("night"), dict):
        out["night"] = _party_night(value["night"])
    return out


PL_BLOCK = vol.Schema(
    {
        vol.Required("id"): ident,
        vol.Required("type"): vol.In(PLAN_BLOCKS),
        vol.Optional("day", default=None): vol.Any(None, ident),
        vol.Optional("title", default=""): text(80),
        vol.Optional("text", default=""): text(4000),
        vol.Optional("fmt"): _fmt,
        vol.Optional("lv"): vol.Any(None, vol.All(vol.Coerce(int), vol.Range(min=0, max=3))),
        vol.Optional("items", default=[]): vol.All(cv.ensure_list, [PL_ITEM], vol.Length(max=400), _unique_ids),
        vol.Optional("lists", default=[]): vol.All(cv.ensure_list, [PL_LIST], vol.Length(max=20), _unique_ids),
        vol.Optional("drive", default=None): _drive,
        vol.Optional("budget", default=None): _budget,
        vol.Optional("table", default=None): _table,
        vol.Optional("image", default=None): _image,
        vol.Optional("link", default=None): _linkcard,
        vol.Optional("party", default=None): _party,
    }
)
PL_DAY = vol.Schema(
    {
        vol.Required("id"): ident,
        vol.Optional("name", default=""): text(60),
        vol.Optional("date", default=None): vol.Any(None, iso_date),
        vol.Optional("from", default=None): vol.Any(None, hhmm),
        vol.Optional("to", default=None): vol.Any(None, hhmm),
        vol.Optional("place", default=""): text(120),
        vol.Optional("cal", default=None): optional_entity,
        vol.Optional("uid", default=None): vol.Any(None, text(300)),
    }
)
PL_PLAN = vol.Schema(
    {
        vol.Required("id"): ident,
        vol.Optional("title", default=""): text(120),
        vol.Optional("color", default="#8C6CFF"): hex_color,
        vol.Optional("kind", default="plan"): vol.In(("plan", "template")),
        vol.Optional("archived", default=False): cv.boolean,
        vol.Optional("created", default=None): vol.Any(None, iso_date),
        # Whose plan: none is the family's; a member's own plan is seen by them and the members it is shared with.
        vol.Optional("owner", default=None): vol.Any(None, ident),
        vol.Optional("shared", default=[]): vol.All(cv.ensure_list, [ident], vol.Length(max=20)),
        vol.Optional("edited", default=None): _edited,
        vol.Optional("days", default=[]): vol.All(cv.ensure_list, [PL_DAY], vol.Length(max=20), _unique_ids),
        vol.Optional("blocks", default=[]): vol.All(cv.ensure_list, [PL_BLOCK], vol.Length(max=150), _unique_ids),
    }
)


def validate_plan(value: Any) -> dict[str, Any]:
    """One plan (an edit or a new plan from the panel)."""
    result: dict[str, Any] = PL_PLAN(value)
    return result


def _planner(value: Any) -> dict[str, Any]:
    """Planlæggeren: the plans and the products the family chose for words ("appelsiner" → that bag)."""
    value = value if isinstance(value, dict) else {}
    if len(json.dumps(value)) > MAX_PLANNER_BYTES:
        raise vol.Invalid("the plans are too large")
    plans = vol.All(cv.ensure_list, [PL_PLAN], vol.Length(max=MAX_PLANS_STORED), _unique_ids)(value.get("plans") or [])
    products: dict[str, Any] = {}
    for word, product in list((value.get("products") or {}).items())[:500]:
        clean = _product(product)
        if clean:
            products[text(80, 1)(str(word).lower())] = clean
    return {"plans": plans, "products": products}


SECTION_SCHEMAS: dict[str, Any] = {
    "family": vol.All(cv.ensure_list, [MEMBER], vol.Length(max=MAX_MEMBERS), _unique_ids),
    "modules": vol.Schema({vol.In(MODULES): cv.boolean}),
    "settings": SETTINGS,
    "missions": vol.All(cv.ensure_list, [MISSION], vol.Length(max=MAX_MISSIONS), _unique_ids),
    "rewards": vol.All(cv.ensure_list, [REWARD], vol.Length(max=MAX_REWARDS), _unique_ids),
    "house": _house,
    "appliances": vol.All(cv.ensure_list, [APPLIANCE], vol.Length(max=80), _unique_ids),
    "quick": vol.All(cv.ensure_list, [QUICK], vol.Length(max=MAX_QUICK), _unique_ids),
    "routines": _routines,
    "pins": PINS,
    "husbillede": _husbillede,
    "husfront": _husfront,
    "model3d": _model3d,
    "planner": _planner,
}


def validate_section(section: str, value: Any) -> Any:
    """Validate one section; raises vol.Invalid with a readable message."""
    return SECTION_SCHEMAS[section](value)


# ---------------------------------------------------------------------- planned starts (Kør billigst, 0.32.0)
# How a planned start is carried out: Home Connect's own delayed start, Hverdagsro switching the plug on, or a message.
# 0.90.0: "leave" = the robot vacuum starts when the last one has left the house
PLAN_MODES = ("hc", "plug", "remind", "leave")
# A plan is never further ahead than this (the prices reach tomorrow night at the most).
PLAN_HORIZON_HOURS = 36
MAX_PLANS = 40


def iso_moment(value: Any) -> str:
    """A moment with its time zone (ISO 8601), stored in UTC."""
    moment = dt_util.parse_datetime(str(value)) if value not in (None, "") else None
    if moment is None or moment.tzinfo is None:
        raise vol.Invalid("expected a time like 2026-12-08T22:45:00+01:00")
    return dt_util.as_utc(moment).isoformat()


def _plan_order(value: dict[str, Any]) -> dict[str, Any]:
    start, end = dt_util.parse_datetime(value["start"]), dt_util.parse_datetime(value["end"])
    if start is None or end is None or start >= end:
        raise vol.Invalid("a plan ends after it starts")
    return value


PLAN = vol.All(
    vol.Schema(
        {
            vol.Required("start"): iso_moment,
            vol.Required("end"): iso_moment,
            vol.Optional("program", default=""): vol.All(vol.Any(None, cv.string), lambda v: str(v or "")[:120]),
            vol.Optional("label", default=""): vol.All(vol.Any(None, cv.string), lambda v: str(v or "")[:80]),
            vol.Required("mode"): vol.In(PLAN_MODES),
            vol.Optional("by", default=None): vol.Any(None, ident),
            vol.Optional("created", default=None): vol.Any(None, iso_moment),
            # Set by the planner: the plug was switched on / the message sent (plug, remind); the machine took it (hc).
            vol.Optional("done", default=False): cv.boolean,
            vol.Optional("seen", default=False): cv.boolean,
        }
    ),
    _plan_order,
)
PLAN_KEYS = ("start", "end", "program", "label", "mode", "by", "created", "done", "seen")


def validate_plans(value: Any) -> dict[str, dict[str, Any]]:
    """The stored plans ({appliance id: plan}); broken ones are dropped instead of failing the whole family."""
    out: dict[str, dict[str, Any]] = {}
    if not isinstance(value, dict):
        return out
    for key, plan in list(value.items())[:MAX_PLANS]:
        if not isinstance(plan, dict):
            continue
        try:
            out[ident(key)] = PLAN({k: v for k, v in plan.items() if k in PLAN_KEYS})
        except vol.Invalid:
            continue
    return out


def validate_learned(value: Any) -> dict[str, dict[str, dict[str, int]]]:
    """What Hverdagsro learned about programme lengths: {appliance id: {programme: {min, n}}}; nonsense is dropped."""
    out: dict[str, dict[str, dict[str, int]]] = {}
    if not isinstance(value, dict):
        return out
    for key, programs in list(value.items())[:80]:
        if not isinstance(programs, dict):
            continue
        try:
            appliance = ident(key)
        except vol.Invalid:
            continue
        for program, item in list(programs.items())[:40]:
            try:
                minutes, runs = int(item["min"]), int(item.get("n", 1))
            except (KeyError, TypeError, ValueError):
                continue
            if 1 <= minutes <= 1440 and runs >= 1:
                out.setdefault(appliance, {})[str(program)[:120]] = {"min": minutes, "n": runs}
    return out


# How the household's scenes look (looks.py): {scene: {"L": {lamp: {on, bri, ct | rgb}}, "at": activation}}.
MAX_SCENE_LOOKS = 240
MAX_LOOK_LAMPS = 40
_SCENE = re.compile(r"^scene\.[a-z0-9_]{1,120}$")
_LAMP = re.compile(r"^(light|switch)\.[a-z0-9_]{1,120}$")


def _lamp(value: Any) -> dict[str, Any] | None:
    if not isinstance(value, dict) or not isinstance(value.get("on"), bool):
        return None
    if not value["on"]:
        return {"on": False}
    out: dict[str, Any] = {"on": True}
    bri, ct, rgb = value.get("bri"), value.get("ct"), value.get("rgb")
    if isinstance(bri, int) and not isinstance(bri, bool) and 1 <= bri <= 100:
        out["bri"] = bri
    if isinstance(rgb, list) and len(rgb) == 3 and all(isinstance(v, int) and 0 <= v <= 255 for v in rgb):
        out["rgb"] = list(rgb)
    elif isinstance(ct, int) and not isinstance(ct, bool) and 1000 <= ct <= 12000:
        out["ct"] = ct
    return out


def validate_looks(value: Any) -> dict[str, dict[str, Any]]:
    """The scenes' looks as stored; nonsense is dropped and only the most recent MAX_SCENE_LOOKS are kept."""
    out: dict[str, dict[str, Any]] = {}
    if not isinstance(value, dict):
        return out
    for scene, item in value.items():
        if not isinstance(scene, str) or not _SCENE.match(scene) or not isinstance(item, dict):
            continue
        at = item.get("at")
        if not isinstance(at, str) or dt_util.parse_datetime(at) is None or not isinstance(item.get("L"), dict):
            continue
        lamps: dict[str, dict[str, Any]] = {}
        for lamp, look in item["L"].items():
            clean = _lamp(look) if isinstance(lamp, str) and _LAMP.match(lamp) else None
            if clean is not None and len(lamps) < MAX_LOOK_LAMPS:
                lamps[lamp] = clean
        if lamps:
            out[scene] = {"L": lamps, "at": at}
    if len(out) > MAX_SCENE_LOOKS:
        keep = sorted(out, key=lambda k: str(out[k]["at"]), reverse=True)[:MAX_SCENE_LOOKS]
        out = {k: out[k] for k in keep}
    return out
