"""Constants for Hverdagsro."""

from __future__ import annotations

from typing import Final

from homeassistant.const import Platform

DOMAIN: Final = "hverdagsro"
DEFAULT_NAME: Final = "Hverdagsro"
MANUFACTURER: Final = "Hverdagsro"
DOCS_URL: Final = "https://github.com/Dinnsen/ha-hverdagsro"
PLATFORMS: list[Platform] = [Platform.BINARY_SENSOR, Platform.SENSOR, Platform.TODO]

STORAGE_KEY: Final = "hverdagsro.{entry_id}"
STORAGE_VERSION: Final = 1
SAVE_DELAY: Final = 1.0

# Options
CONF_PANEL_TITLE: Final = "panel_title"
CONF_PANEL_ICON: Final = "panel_icon"
CONF_REQUIRE_ADMIN: Final = "require_admin"
DEFAULT_PANEL_ICON: Final = "mdi:home-heart"

# Family
ROLE_PARENT: Final = "parent"
ROLE_CHILD: Final = "child"
ROLES: Final = (ROLE_PARENT, ROLE_CHILD)
EVERYONE: Final = "all"
INSTITUTIONS: Final = ("none", "dagpleje", "vuggestue", "bornehave", "skole")
SKINS: Final = ("standard", "nordlys", "hav", "skov", "sand", "rosa", "rummet", "kontrast")
SKIN_MODES: Final = ("auto", "light", "dark")
# The look of the whole panel (colours, type and shapes), as in EV Planner and Middagsro: Theme Studio only when it is installed.
LOOKS: Final = ("hverdag", "frisk", "studio")
# The house in the header: EV Planner's house from the front (2D) or its clay house (3D).
TOPS: Final = ("2d", "3d")
MAX_MEMBERS: Final = 16

# The panel's modules (Funktioner). A module that is off is hidden for the whole family.
MODULES: Final = (
    "missions",
    "points",
    "shop",
    "board",
    "rooms",
    "music",
    "appliances",
    "security",
    "house",
    "decor",
    "pet",
    "wish",
    "skema",
    "read",
    "meals",
    "energy",
    "alarm",
    "waste",
    "quick",
    "lists",
    "calendar",
)
DEFAULT_MODULES: Final = dict.fromkeys(MODULES, True)

# What each child has (Moduler pr. barn).
KID_FEATURES: Final = ("room", "board", "missions", "points", "shop", "pet", "read", "skema", "wish")
DEFAULT_KID_FEATURES: Final = {feature: feature not in ("board", "read") for feature in KID_FEATURES}
PET_KINDS: Final = ("hund", "kat", "drage")
# The routine board's three parts of the day.
BOARD_SLOTS: Final = ("morgen", "eftermiddag", "aften")
# After a + button routine: what the alarm does.
QUICK_THEN: Final = ("", "disarm", "armed_home", "armed_away", "armed_night", "armed_vacation", "armed_custom_bypass")
# Messages a parent or child can turn off (Beskeder til mig).
MESSAGES_PARENT: Final = ("shop", "mission", "goal", "calendar", "pickup", "waste", "appliance")
MESSAGES_KID: Final = ("points", "next", "school", "pin")

# Limits that keep the stored file small.
MAX_MISSIONS: Final = 300
MAX_REWARDS: Final = 150
MAX_LEDGER: Final = 300
MAX_HOUSE_BYTES: Final = 600_000
# Husbillede (0.34.0): the household's own picture of the house for the room picker: picture addresses, the fit of
# Husbyggeren's rooms onto it, room outlines and cut-outs, and a light layer per lamp.
MAX_HUSBILLEDE_BYTES: Final = 120_000
MAX_HUSBILLEDE_ROOMS: Final = 80
MAX_HUSBILLEDE_LIGHTS: Final = 160
MAX_HUSBILLEDE_POINTS: Final = 64
# Husfront (0.35.0): the house seen from the front on the home page: its pictures, the layers that follow Home Assistant,
# the windows that light up with their rooms, the cars in the drive and what can be tapped.
MAX_HUSFRONT_BYTES: Final = 80_000
MAX_HUSFRONT_ITEMS: Final = 40
# 3D-hus (0.38.0): the household's own 3D file of the house (.glb), split per room in the browser. The original and the
# rooms are kept privately under .storage (never in www); only what is needed to draw them is in the stored file.
MODEL3D_DIR: Final = "hverdagsro"
MAX_GLB_BYTES: Final = 400 * 1024 * 1024
MAX_ROOM3D_BYTES: Final = 24 * 1024 * 1024
MAX_MODEL3D_BYTES: Final = 400_000
MAX_MODEL3D_ROOMS: Final = 80
MAX_MODEL3D_THINGS: Final = 1500
# The family's own models in the library (0.42): read from a model file in the browser and stored small ("HVLB"),
# privately like the rooms.
MAX_LIB3D_BYTES: Final = 4 * 1024 * 1024
MAX_MODEL3D_MINE: Final = 80
KEEP_COMPLETIONS_DAYS: Final = 45

# Sections the panel can save, and who may save them.
SECTIONS: Final = (
    "family",
    "modules",
    "settings",
    "missions",
    "rewards",
    "house",
    "appliances",
    "quick",
    "routines",
    "pins",
    "husbillede",
    "husfront",
    "model3d",
    "planner",
)
MAX_QUICK: Final = 40
# Planlæggeren (0.68.0): the family's plans (jul og nytår, a packing list …), each a document of days and blocks.
MAX_PLANNER_BYTES: Final = 1_200_000
MAX_PLANS_STORED: Final = 80
PLAN_BLOCKS: Final = (
    "t",
    "h1",
    "h2",
    "p",
    "todo",
    "shop",
    "bring",
    "time",
    "pack",
    "num",
    "list",
    "bullet",
    "counts",
    "drive",
    "budget",
    "table",
    "image",
    "link",
    "party",
)
# Selskab (0.86.0): the scenes a party's step can have, the kinds of party (the starters), what the AI can say, its
# tones and lengths, the party light's modes and the course names of a menu.
PARTY_SCENES: Final = ("Middag", "Hygge", "Fest", "Nytar", "Jul")
PARTY_KINDS: Final = ("nytar", "jul", "julefrokost", "middag", "fest", "fodselsdag", "egen")
PARTY_SAY: Final = ("velkomst", "plan", "ret", "skaal", "nedtaelling", "tak")
PARTY_TONES: Final = ("sjov", "hjertelig", "formel", "rim")
PARTY_LENGTHS: Final = ("kort", "mellem", "lang")
PARTY_LIGHTS: Final = ("fra", "glod", "bolge", "puls", "takt", "beat")
# 0.88.1: more courses; a party can add its own (validation: any short name)
PARTY_COURSES: Final = ("Snacks", "Appetizer", "Forret", "Mellemret", "Hovedret", "Dessert", "Kaffe og kage", "Natmad")
# 0.88.0: a scene built in Planlægger > Selskab: each lamp's colour (three whites, six colours)
PARTY_LOOK_COLOURS: Final = ("2200", "2700", "4000", "guld", "rod", "gron", "lilla", "pink", "bla")
# A budget line's price is for the whole thing, per person, per day or per person per day.
PLAN_UNITS: Final = ("total", "person", "day", "person_day")
# Pictures in plans (kept under .storage/hverdagsro/planner, never in www) and the ops of one save.
PLAN_IMAGE_DIR: Final = "hverdagsro/planner"
MAX_PLAN_IMAGE_BYTES: Final = 8 * 1024 * 1024
MAX_PLAN_OPS: Final = 200
# Messages about a shared plan wait this long for more changes, so a burst of typing is one message.
PLAN_NOTIFY_WAIT: Final = 120
MAX_ROUTINES_BYTES: Final = 120_000
MAX_PLAYROOM_BYTES: Final = 200_000
MAX_ROOM_PREFS_BYTES: Final = 20_000

SIGNAL_UPDATED: Final = "hverdagsro_updated_{entry_id}"

# Actions
SERVICE_ADD_POINTS: Final = "add_points"
SERVICE_COMPLETE_MISSION: Final = "complete_mission"
SERVICE_ADD_PLAN: Final = "add_plan"
SERVICE_SEND: Final = "send"
SERVICE_CLEAR: Final = "clear"
ATTR_PLAN: Final = "plan"
ATTR_CONFIG_ENTRY_ID: Final = "config_entry_id"
ATTR_MEMBER: Final = "member"
ATTR_POINTS: Final = "points"
ATTR_REASON: Final = "reason"
ATTR_MISSION: Final = "mission"
ATTR_DATE: Final = "date"

REDACT_KEYS: Final = ("name", "birthday", "person", "user_id", "title", "pin", "photo", "notify", "token", "email")
