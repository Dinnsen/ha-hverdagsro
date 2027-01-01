"""Websocket commands used by the Hverdagsro panel."""

from __future__ import annotations

import base64
from collections.abc import Awaitable, Callable
from datetime import date
import functools
import html
import logging
import re
import time
from typing import Any

from homeassistant.components import websocket_api
from homeassistant.core import HomeAssistant, callback
from homeassistant.exceptions import HomeAssistantError
from homeassistant.helpers import config_validation as cv
from homeassistant.helpers.dispatcher import async_dispatcher_connect, async_dispatcher_send
from homeassistant.util import dt as dt_util

from . import funplay, model3d, planfiles, trips
from .appicons import app_icons
from .const import BOARD_SLOTS, DOMAIN, PARTY_LIGHTS, PARTY_SAY, PARTY_SCENES, ROLE_PARENT, SECTIONS, SKIN_MODES, SKINS
from .family import MAX_UNLOCK, Family
from .music import FOLLOW, TRACK_URI, URI, music
from .party import MAX_MENU_FILE, wifi_pictures
from .schema import vol
from .spotify import BROWSE_KINDS, spotify
from .validation import PLAN_MODES, iso_date, party_look

_LOGGER = logging.getLogger(__name__)

type Handler = Callable[[HomeAssistant, websocket_api.ActiveConnection, dict[str, Any], Family], Awaitable[None]]


def _family(hass: HomeAssistant) -> Family | None:
    entries = hass.config_entries.async_loaded_entries(DOMAIN)
    if not entries:
        return None
    family: Family = entries[0].runtime_data
    return family


def _with_family(func: Handler) -> Callable[[HomeAssistant, websocket_api.ActiveConnection, dict[str, Any]], Any]:
    """Look up the family, and turn errors into websocket errors."""

    @functools.wraps(func)
    async def wrapper(hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any]) -> None:
        family = _family(hass)
        if family is None:
            connection.send_error(msg["id"], "not_loaded", "Hverdagsro is not set up")
            return
        try:
            await func(hass, connection, msg, family)
        except vol.Invalid as err:
            connection.send_error(msg["id"], "invalid_format", str(err))
        except HomeAssistantError as err:
            connection.send_error(msg["id"], err.translation_key or "error", str(err))

    return wrapper


def _require_manager(connection: websocket_api.ActiveConnection, family: Family) -> None:
    if not family.can_manage(connection.user):
        raise HomeAssistantError(translation_domain=DOMAIN, translation_key="not_allowed")


@websocket_api.websocket_command({vol.Required("type"): "hverdagsro/state"})
@websocket_api.async_response
@_with_family
async def ws_state(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any], family: Family
) -> None:
    connection.send_result(msg["id"], family.panel_state(connection.user))


@websocket_api.websocket_command({vol.Required("type"): "hverdagsro/subscribe"})
@websocket_api.async_response
@_with_family
async def ws_subscribe(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any], family: Family
) -> None:
    """Send the state now and again every time it changes."""

    @callback
    def send() -> None:
        # Looked up each time: saving the family reloads the entry with a new Family object.
        current = _family(hass)
        if current is not None:
            connection.send_message(websocket_api.event_message(msg["id"], current.panel_state(connection.user)))

    connection.subscriptions[msg["id"]] = family.subscribe(send)
    connection.send_result(msg["id"])
    send()


@websocket_api.websocket_command(
    {vol.Required("type"): "hverdagsro/save", vol.Required("section"): vol.In(SECTIONS), vol.Required("value"): object}
)
@websocket_api.async_response
@_with_family
async def ws_save(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any], family: Family
) -> None:
    _require_manager(connection, family)
    children = [(m["id"], m["name"]) for m in family.children]
    incoming = msg["value"]
    if msg["section"] == "planner":
        # a panel only has the plans its user may see: the others are kept as they are
        incoming = family.hub.merge_saved(connection.user, incoming)
    value = await family.async_save_section(msg["section"], incoming)
    if msg["section"] == "family" and children != [(m["id"], m["name"]) for m in family.children]:
        # New, renamed or removed children get or lose their entities.
        hass.config_entries.async_schedule_reload(family.entry.entry_id)
    connection.send_result(msg["id"], {"value": value})


@websocket_api.websocket_command(
    {vol.Required("type"): "hverdagsro/model3d_commit", vol.Required("house"): object, vol.Required("model3d"): object}
)
@websocket_api.async_response
@_with_family
async def ws_model3d_commit(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any], family: Family
) -> None:
    """A new 3D house: the house and the 3D house are saved together; the room files nothing refers to go."""
    _require_manager(connection, family)
    value = await family.async_commit_model3d(msg["house"], msg["model3d"])
    await hass.async_add_executor_job(model3d.remove_unused, hass, family.model3d_revs())
    connection.send_result(msg["id"], value)


@websocket_api.websocket_command(
    {vol.Required("type"): "hverdagsro/model3d_undo", vol.Optional("clear", default=False): bool}
)
@websocket_api.async_response
@_with_family
async def ws_model3d_undo(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any], family: Family
) -> None:
    """Back to the house before the last import (clear: no 3D house at all, the original file goes too)."""
    _require_manager(connection, family)
    if msg["clear"]:
        mine = (family.data.get("model3d") or {}).get("mine")
        await family.async_save_section("model3d", {"mine": mine} if mine else {})
        family.data["model3d_undo"] = {}
        await hass.async_add_executor_job(model3d.remove_unused, hass, set())
        if connection.user and connection.user.is_admin:
            await hass.async_add_executor_job(lambda: model3d.glb_path(hass).unlink(missing_ok=True))
        connection.send_result(msg["id"], {"done": True})
        return
    done = await family.async_undo_model3d()
    await hass.async_add_executor_job(model3d.remove_unused, hass, family.model3d_revs())
    connection.send_result(msg["id"], {"done": done})


@websocket_api.websocket_command({vol.Required("type"): "hverdagsro/model3d_file"})
@websocket_api.async_response
@_with_family
async def ws_model3d_file(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any], family: Family
) -> None:
    """Whether the original 3D file is kept, and its size."""
    _require_manager(connection, family)
    connection.send_result(msg["id"], await hass.async_add_executor_job(model3d.glb_info, hass))


@websocket_api.websocket_command({vol.Required("type"): "hverdagsro/setup_done"})
@websocket_api.async_response
@_with_family
async def ws_setup_done(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any], family: Family
) -> None:
    _require_manager(connection, family)
    family.async_finish_setup()
    connection.send_result(msg["id"])


@websocket_api.websocket_command(
    {vol.Required("type"): "hverdagsro/client_log", vol.Required("data"): vol.All(cv.string, vol.Length(max=3000))}
)
@callback
def ws_client_log(hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any]) -> None:
    """Fejlsøgning af berøring (settings.debug_touch): a panel describes a gesture - element classes and numbers only,
    no names or texts - and it goes to the log, so a phone's touch problems can be read without the phone."""
    if msg["data"].startswith("sky "):
        # 0.90.1: the kitchen screen tells once how its living sky draws (the sky's own numbers, no names)
        _LOGGER.info("Hverdagsro sky on a screen: %s", msg["data"][4:])
    elif msg["data"].startswith("pic "):
        # 0.90.2: the kitchen screen hid a picture that could not be fetched (its path without query, its place);
        # 0.90.3: it also tells once what lies in its top corner (element classes only)
        if msg["data"].startswith('pic {"broken":[]'):
            _LOGGER.info("Hverdagsro screen corner: %s", msg["data"][4:])
        else:
            _LOGGER.warning("Hverdagsro hid a broken picture on a screen: %s", msg["data"][4:])
    elif _any_debug(hass):
        _LOGGER.warning("Hverdagsro touch: %s", msg["data"])
    connection.send_result(msg["id"])


def _any_debug(hass: HomeAssistant) -> bool:
    return any(
        entry.runtime_data.data["settings"].get("debug_touch")
        for entry in hass.config_entries.async_loaded_entries(DOMAIN)
    )


@websocket_api.websocket_command(
    {
        vol.Required("type"): "hverdagsro/mission",
        vol.Required("mission"): cv.string,
        vol.Required("member"): cv.string,
        vol.Required("done"): cv.boolean,
        vol.Optional("date"): iso_date,
    }
)
@websocket_api.async_response
@_with_family
async def ws_mission(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any], family: Family
) -> None:
    day = date.fromisoformat(msg["date"]) if msg.get("date") else None
    done = await family.async_set_mission_done(msg["mission"], msg["member"], msg["done"], connection.user, day)
    connection.send_result(
        msg["id"], {"done": done, "points": family.points(family.require_member(msg["member"])["id"])}
    )


@websocket_api.websocket_command(
    {
        vol.Required("type"): "hverdagsro/points",
        vol.Required("member"): cv.string,
        vol.Required("delta"): vol.All(vol.Coerce(int), vol.Range(min=-100000, max=100000)),
        vol.Optional("reason", default=""): cv.string,
    }
)
@websocket_api.async_response
@_with_family
async def ws_points(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any], family: Family
) -> None:
    points = await family.async_add_points(msg["member"], msg["delta"], msg["reason"], connection.user)
    connection.send_result(msg["id"], {"points": points})


@websocket_api.websocket_command(
    {
        vol.Required("type"): "hverdagsro/reward/request",
        vol.Required("member"): cv.string,
        vol.Required("reward"): cv.string,
    }
)
@websocket_api.async_response
@_with_family
async def ws_reward_request(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any], family: Family
) -> None:
    request = await family.async_request_reward(msg["member"], msg["reward"], connection.user)
    connection.send_result(msg["id"], request)


@websocket_api.websocket_command(
    {
        vol.Required("type"): "hverdagsro/reward/decide",
        vol.Required("request"): cv.string,
        vol.Required("approve"): cv.boolean,
    }
)
@websocket_api.async_response
@_with_family
async def ws_reward_decide(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any], family: Family
) -> None:
    await family.async_decide(msg["request"], msg["approve"], connection.user)
    connection.send_result(msg["id"])


@websocket_api.websocket_command(
    {
        vol.Required("type"): "hverdagsro/theme",
        vol.Required("member"): cv.string,
        vol.Required("skin"): vol.In(SKINS),
        vol.Required("mode"): vol.In(SKIN_MODES),
    }
)
@websocket_api.async_response
@_with_family
async def ws_theme(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any], family: Family
) -> None:
    await family.async_set_theme(connection.user, msg["member"], msg["skin"], msg["mode"])
    connection.send_result(msg["id"])


@websocket_api.websocket_command(
    {vol.Required("type"): "hverdagsro/prefs", vol.Required("member"): cv.string, vol.Required("prefs"): dict}
)
@websocket_api.async_response
@_with_family
async def ws_prefs(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any], family: Family
) -> None:
    """A member's own + menu, messages and picture."""
    await family.async_set_prefs(connection.user, msg["member"], msg["prefs"])
    connection.send_result(msg["id"])


@websocket_api.websocket_command(
    {vol.Required("type"): "hverdagsro/pin", vol.Required("member"): cv.string, vol.Required("pin"): cv.string}
)
@websocket_api.async_response
@_with_family
async def ws_pin(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any], family: Family
) -> None:
    connection.send_result(msg["id"], {"ok": family.check_pin(msg["member"], msg["pin"])})


@websocket_api.websocket_command(
    {
        vol.Required("type"): "hverdagsro/board",
        vol.Required("member"): cv.string,
        vol.Required("slot"): vol.In(BOARD_SLOTS),
        vol.Required("index"): vol.All(vol.Coerce(int), vol.Range(min=0, max=60)),
        vol.Required("done"): cv.boolean,
    }
)
@websocket_api.async_response
@_with_family
async def ws_board(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any], family: Family
) -> None:
    done = await family.async_set_board(msg["member"], msg["slot"], msg["index"], msg["done"], connection.user)
    connection.send_result(msg["id"], {"done": done})


@websocket_api.websocket_command(
    {
        vol.Required("type"): "hverdagsro/game",
        vol.Required("member"): cv.string,
        vol.Required("action"): vol.In(("daily", "unlock")),
        vol.Optional("items", default=[]): vol.All(
            cv.ensure_list, [vol.All(cv.string, vol.Length(min=1, max=40))], vol.Length(max=MAX_UNLOCK)
        ),
        vol.Optional("cost", default=0): vol.All(vol.Coerce(int), vol.Range(min=0, max=5000)),
        vol.Optional("pack", default=""): vol.All(cv.string, vol.Length(max=60)),
    }
)
@websocket_api.async_response
@_with_family
async def ws_game(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any], family: Family
) -> None:
    """Mit værelse: the daily coin, or unlocking things for coins."""
    state = await family.async_game(
        msg["member"], msg["action"], msg["items"], msg["cost"], connection.user, msg["pack"]
    )
    connection.send_result(msg["id"], state)


@websocket_api.websocket_command(
    {
        vol.Required("type"): "hverdagsro/game_admin",
        vol.Required("action"): vol.In(("grant", "revoke", "coins", "xp", "config")),
        vol.Optional("member", default=""): cv.string,
        vol.Optional("items", default=[]): vol.All(
            cv.ensure_list, [vol.All(cv.string, vol.Length(min=1, max=60))], vol.Length(max=600)
        ),
        vol.Optional("amount", default=0): vol.All(vol.Coerce(int), vol.Range(min=-100000, max=100000)),
        vol.Optional("config", default=None): vol.Any(
            None,
            vol.Schema(
                {
                    vol.Optional("mult", default=100): vol.All(vol.Coerce(int), vol.Range(min=0, max=500)),
                    vol.Optional("prices", default=dict): vol.All(
                        {
                            vol.All(cv.string, vol.Length(min=1, max=60)): vol.All(
                                vol.Coerce(int), vol.Range(min=0, max=5000)
                            )
                        },
                        vol.Length(max=700),
                    ),
                    vol.Optional("locked", default=list): vol.All(
                        cv.ensure_list, [vol.All(cv.string, vol.Length(min=1, max=60))], vol.Length(max=700)
                    ),
                }
            ),
        ),
    }
)
@websocket_api.async_response
@_with_family
async def ws_game_admin(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any], family: Family
) -> None:
    """Mit værelse for the grown-ups: unlock or lock things, give coins, set prices."""
    result = await family.async_game_admin(
        msg["action"], msg["member"], msg["items"], msg["amount"], msg["config"], connection.user
    )
    connection.send_result(msg["id"], result)


# ---------------------------------------------------------------------- playing together (Mit værelse, live)
# Where each child is in the game, kept in memory only (never stored) and passed on to the others who play.
PLAY_SIGNAL = f"{DOMAIN}_play"
PLAY_TTL = 60.0


def _players(hass: HomeAssistant) -> dict[str, dict[str, Any]]:
    players: dict[str, dict[str, Any]] = hass.data.setdefault(PLAY_SIGNAL, {})
    now = time.monotonic()
    for key in [key for key, player in players.items() if now - player["_at"] > PLAY_TTL]:
        del players[key]
    return players


def _public(player: dict[str, Any]) -> dict[str, Any]:
    return {key: value for key, value in player.items() if not key.startswith("_")}


def _look(value: Any) -> dict[str, str | int]:
    """The avatar to show the others: a few short words, numbers (which piece of clothing, which face) and colours, nothing else."""
    if not isinstance(value, dict):
        return {}
    return {
        str(k)[:12]: (v if isinstance(v, int) and not isinstance(v, bool) and abs(v) < 100000 else str(v)[:24])
        for k, v in list(value.items())[:48]
        if isinstance(v, str) or (isinstance(v, int) and not isinstance(v, bool))
    }


# ------------------------------------------------------------------ the 3D house being built (0.58)
BUILD_SIGNAL = "hverdagsro_build"
BUILD_KEY = "hverdagsro_build"
_ROOM = vol.All(cv.string, vol.Length(max=40))


@websocket_api.websocket_command(
    {
        vol.Required("type"): "hverdagsro/build_progress",
        vol.Required("progress"): vol.Any(
            None,
            {
                vol.Required("ids"): vol.All([_ROOM], vol.Length(max=80)),
                vol.Optional("done", default=list): vol.All([_ROOM], vol.Length(max=80)),
                vol.Optional("now", default=None): vol.Any(None, _ROOM),
                vol.Required("phase"): vol.In(("fetch", "read", "room", "done", "failed", "stopped")),
                vol.Optional("pct", default=0): vol.All(vol.Coerce(float), vol.Range(min=0, max=1)),
            },
        ),
    }
)
@websocket_api.async_response
@_with_family
async def ws_build_progress(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any], family: Family
) -> None:
    """A computer building the rooms tells how far it is; every open Hverdagsro can follow it. Kept in memory only."""
    _require_manager(connection, family)
    progress = msg["progress"]
    if progress is not None:
        who = connection.user.name if connection.user else ""
        progress = {**progress, "by": who or "", "at": time.time()}
    hass.data[BUILD_KEY] = progress
    async_dispatcher_send(hass, BUILD_SIGNAL, progress)
    connection.send_result(msg["id"])


@websocket_api.websocket_command({vol.Required("type"): "hverdagsro/build_subscribe"})
@websocket_api.async_response
@_with_family
async def ws_build_subscribe(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any], family: Family
) -> None:
    """How far the rooms are built, now and whenever it changes (None: nothing is being built)."""

    @callback
    def forward(progress: dict[str, Any] | None) -> None:
        connection.send_message(websocket_api.event_message(msg["id"], {"progress": progress}))

    connection.subscriptions[msg["id"]] = async_dispatcher_connect(hass, BUILD_SIGNAL, forward)
    connection.send_result(msg["id"])
    connection.send_message(websocket_api.event_message(msg["id"], {"progress": hass.data.get(BUILD_KEY)}))


@websocket_api.websocket_command({vol.Required("type"): "hverdagsro/play_subscribe"})
@websocket_api.async_response
@_with_family
async def ws_play_subscribe(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any], family: Family
) -> None:
    """Who is playing where, now and whenever it changes."""

    @callback
    def forward(player: dict[str, Any]) -> None:
        connection.send_message(websocket_api.event_message(msg["id"], {"player": player}))

    connection.subscriptions[msg["id"]] = async_dispatcher_connect(hass, PLAY_SIGNAL, forward)
    connection.send_result(msg["id"])
    connection.send_message(
        websocket_api.event_message(msg["id"], {"players": [_public(p) for p in _players(hass).values()]})
    )


@websocket_api.websocket_command(
    {
        vol.Required("type"): "hverdagsro/play",
        vol.Required("member"): cv.string,
        vol.Required("space"): vol.All(cv.string, vol.Length(max=80)),
        vol.Optional("x", default=500): vol.All(vol.Coerce(int), vol.Range(min=0, max=1000)),
        vol.Optional("y", default=560): vol.All(vol.Coerce(int), vol.Range(min=0, max=1000)),
        vol.Optional("me", default=None): vol.Any(None, dict),
        vol.Optional("emote", default=None): vol.Any(
            None, vol.In(("wave", "jump", "heart", "hug", "highfive", "invite"))
        ),
        vol.Optional("to", default=None): vol.Any(None, vol.All(cv.string, vol.Length(max=40))),
        # what the figure is doing now, for the others to see: an expression ("x:laughter") and a dance ("2")
        vol.Optional("mood", default=""): vol.All(cv.string, vol.Length(max=24)),
        vol.Optional("dance", default=""): vol.All(cv.string, vol.Length(max=12)),
    }
)
@websocket_api.async_response
@_with_family
async def ws_play(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any], family: Family
) -> None:
    """A child moved, went somewhere, waved, or stopped playing (empty space)."""
    family.check_member_access(connection.user, msg["member"])
    member = family.require_member(msg["member"])
    players = _players(hass)
    if not msg["space"]:
        players.pop(member["id"], None)
        player: dict[str, Any] = {"member": member["id"], "space": ""}
    else:
        player = {
            "member": member["id"],
            "space": msg["space"],
            "x": msg["x"],
            "y": msg["y"],
            "me": _look(msg["me"]) or players.get(member["id"], {}).get("me", {}),
            "mood": msg["mood"],
            "dance": msg["dance"],
            "_at": time.monotonic(),
        }
        players[member["id"]] = player
        player = _public(player)
        if msg["emote"]:
            player = {**player, "emote": msg["emote"], "to": msg["to"]}
    async_dispatcher_send(hass, PLAY_SIGNAL, player)
    connection.send_result(msg["id"])


# ---------------------------------------------------------------------- Familieleg (the whole family plays together)
_SHORT = vol.All(cv.string, vol.Length(max=80))


@websocket_api.websocket_command(
    {
        vol.Required("type"): "hverdagsro/fun",
        vol.Required("action"): vol.In(
            (
                "event",
                "task_add",
                "task_done",
                "task_approve",
                "task_remove",
                "hunt_start",
                "hunt_find",
                "hunt_stop",
                "hide",
                "seek",
                "hide_stop",
                "help_ask",
                "help_ok",
                "vote",
                "tick",
            )
        ),
        vol.Optional("member"): vol.All(cv.string, vol.Length(max=40)),
        vol.Optional("approver"): vol.All(cv.string, vol.Length(max=40)),
        vol.Optional("kind"): vol.In(("wave", "visit", "talk", "meet", "build", "hug", "star")),
        vol.Optional("key"): _SHORT,
        vol.Optional("task"): vol.All(cv.string, vol.Length(max=120)),
        vol.Optional("helped"): vol.All(cv.string, vol.Length(max=40)),
        vol.Optional("title"): vol.All(cv.string, vol.Strip, vol.Length(min=1, max=80)),
        vol.Optional("emoji"): vol.All(cv.string, vol.Length(max=8)),
        vol.Optional("for"): vol.All(cv.ensure_list, [vol.All(cv.string, vol.Length(max=40))], vol.Length(max=12)),
        vol.Optional("coins"): vol.All(vol.Coerce(int), vol.Range(min=0, max=50)),
        vol.Optional("real"): cv.boolean,
        vol.Optional("spaces"): vol.All(cv.ensure_list, [_SHORT], vol.Length(max=40)),
        vol.Optional("who"): vol.All(cv.ensure_list, [vol.All(cv.string, vol.Length(max=40))], vol.Length(max=12)),
        vol.Optional("n"): vol.All(vol.Coerce(int), vol.Range(min=3, max=12)),
        vol.Optional("star"): vol.All(cv.string, vol.Length(max=6)),
        vol.Optional("space"): _SHORT,
        vol.Optional("x"): vol.All(vol.Coerce(int), vol.Range(min=0, max=1000)),
        vol.Optional("y"): vol.All(vol.Coerce(int), vol.Range(min=0, max=1000)),
        vol.Optional("thing"): vol.All(cv.string, vol.Length(max=40)),
        vol.Optional("help"): vol.All(cv.string, vol.Length(max=12)),
        vol.Optional("dish"): vol.All(cv.string, vol.Strip, vol.Length(min=1, max=40)),
    }
)
@websocket_api.async_response
@_with_family
async def ws_fun(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any], family: Family
) -> None:
    """Familieleg: missions, star hunts, hide and seek and fun tasks for the whole family."""
    state = await funplay.async_fun(family, connection.user, msg["action"], msg)
    connection.send_result(msg["id"], state)


def _require_parent_account(connection: websocket_api.ActiveConnection, family: Family, member_id: str) -> None:
    """Only a parent logs in to Ønskeskyen, and only as themselves (or an administrator for them)."""
    _require_manager(connection, family)
    member = family.require_member(member_id)
    me = family.member_for_user(connection.user)
    if member["role"] != ROLE_PARENT or (me is not None and me["id"] != member["id"]):
        raise HomeAssistantError(translation_domain=DOMAIN, translation_key="not_allowed")


@websocket_api.websocket_command(
    {
        vol.Required("type"): "hverdagsro/osky/login",
        vol.Required("member"): cv.string,
        vol.Required("email"): cv.string,
        vol.Required("password"): cv.string,
    }
)
@websocket_api.async_response
@_with_family
async def ws_osky_login(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any], family: Family
) -> None:
    _require_parent_account(connection, family, msg["member"])
    await family.osky.async_login(family.require_member(msg["member"])["id"], msg["email"], msg["password"])
    connection.send_result(msg["id"])


@websocket_api.websocket_command({vol.Required("type"): "hverdagsro/osky/logout", vol.Required("member"): cv.string})
@websocket_api.async_response
@_with_family
async def ws_osky_logout(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any], family: Family
) -> None:
    _require_parent_account(connection, family, msg["member"])
    await family.osky.async_logout(family.require_member(msg["member"])["id"])
    connection.send_result(msg["id"])


@websocket_api.websocket_command({vol.Required("type"): "hverdagsro/osky/refresh"})
@websocket_api.async_response
@_with_family
async def ws_osky_refresh(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any], family: Family
) -> None:
    await family.osky.async_refresh()
    connection.send_result(msg["id"])


@websocket_api.websocket_command(
    {
        vol.Required("type"): "hverdagsro/osky/wish",
        vol.Required("list"): cv.string,
        vol.Required("title"): vol.All(cv.string, vol.Length(min=1, max=200)),
        vol.Optional("price"): vol.Any(None, vol.Coerce(float)),
        vol.Optional("url"): vol.Any(None, cv.url),
    }
)
@websocket_api.async_response
@_with_family
async def ws_osky_wish(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any], family: Family
) -> None:
    """Parents add to any list; a child only to the list that is theirs."""
    if not family.can_manage(connection.user):
        me = family.member_for_user(connection.user)
        owner = family.osky.target(msg["list"], family.data["settings"], family.data.get("family", []))
        if me is None or owner != me["id"]:
            raise HomeAssistantError(translation_domain=DOMAIN, translation_key="not_allowed")
    await family.osky.async_add_wish(msg["list"], msg["title"], msg.get("price"), msg.get("url"))
    connection.send_result(msg["id"])


# ------------------------------------------------------------------ Spotify (Musik > Udforsk)


@websocket_api.websocket_command({vol.Required("type"): "hverdagsro/spotify/accounts"})
@websocket_api.async_response
@_with_family
async def ws_spotify_accounts(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any], family: Family
) -> None:
    """The Spotify accounts in Home Assistant (one Spotify integration entry each)."""
    connection.send_result(msg["id"], {"accounts": await spotify(hass).accounts()})


@websocket_api.websocket_command(
    {
        vol.Required("type"): "hverdagsro/spotify/browse",
        vol.Required("account"): cv.string,
        vol.Required("kind"): vol.In(BROWSE_KINDS),
        vol.Optional("item"): vol.All(cv.string, vol.Length(max=120)),
        vol.Optional("offset", default=0): vol.All(vol.Coerce(int), vol.Range(min=0, max=10000)),
    }
)
@websocket_api.async_response
@_with_family
async def ws_spotify_browse(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any], family: Family
) -> None:
    """A page of the account's library, a playlist, an album, an artist or a podcast."""
    result = await spotify(hass).browse(msg["account"], msg["kind"], msg.get("item"), msg["offset"])
    connection.send_result(msg["id"], result)


@websocket_api.websocket_command(
    {
        vol.Required("type"): "hverdagsro/spotify/search",
        vol.Required("account"): cv.string,
        vol.Required("query"): vol.All(cv.string, vol.Length(min=1, max=100)),
    }
)
@websocket_api.async_response
@_with_family
async def ws_spotify_search(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any], family: Family
) -> None:
    """Search all of Spotify, and inside the account's own playlists and liked songs."""
    connection.send_result(msg["id"], await spotify(hass).search(msg["account"], msg["query"]))


# ------------------------------------------------------------------ music that goes on by itself

_PLAYER = cv.entity_domain("media_player")
_FOLLOW: dict[Any, Any] = {
    vol.Required("account"): cv.string,
    vol.Required("entity_id"): _PLAYER,
    vol.Required("uri"): vol.All(cv.string, vol.Match(URI)),
    vol.Optional("mode", default="album"): vol.In(FOLLOW),
}


@websocket_api.websocket_command(
    {
        vol.Required("type"): "hverdagsro/music/play",
        **_FOLLOW,
        vol.Optional("rest"): vol.All([vol.All(cv.string, vol.Match(TRACK_URI))], vol.Length(max=100)),
    }
)
@websocket_api.async_response
@_with_family
async def ws_music_play(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any], family: Family
) -> None:
    """Play something from Spotify on a speaker, and let more follow it."""
    follow = await music(hass).play(
        msg["account"], msg["entity_id"], msg["uri"], msg["mode"], msg.get("rest"), connection.context(msg)
    )
    connection.send_result(msg["id"], {"follow": follow})


@websocket_api.websocket_command({vol.Required("type"): "hverdagsro/music/extend", **_FOLLOW})
@websocket_api.async_response
@_with_family
async def ws_music_extend(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any], family: Family
) -> None:
    """Let more follow the last song in a speaker's queue."""
    follow = await music(hass).extend(
        msg["account"], msg["entity_id"], msg["uri"], msg["mode"], connection.context(msg)
    )
    connection.send_result(msg["id"], {"follow": follow})


@websocket_api.websocket_command({vol.Required("type"): "hverdagsro/music/follow", vol.Required("entity_id"): _PLAYER})
@websocket_api.async_response
@_with_family
async def ws_music_follow(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any], family: Family
) -> None:
    """The songs Hverdagsro has added to a speaker's queue."""
    connection.send_result(msg["id"], music(hass).following(msg["entity_id"]))


@websocket_api.websocket_command({vol.Required("type"): "hverdagsro/music/stop", vol.Required("entity_id"): _PLAYER})
@websocket_api.async_response
@_with_family
async def ws_music_stop(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any], family: Family
) -> None:
    """Take those songs out of the queue again."""
    removed = await music(hass).stop(msg["entity_id"], connection.context(msg))
    connection.send_result(msg["id"], {"removed": removed})


@websocket_api.websocket_command(
    {
        vol.Required("type"): "hverdagsro/music/covers",
        vol.Required("ids"): vol.All([vol.All(cv.string, vol.Match(r"^[A-Za-z0-9]{1,40}$"))], vol.Length(max=100)),
    }
)
@websocket_api.async_response
@_with_family
async def ws_music_covers(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any], family: Family
) -> None:
    """The album pictures of the songs in a queue."""
    connection.send_result(msg["id"], {"covers": await spotify(hass).covers(msg["ids"])})


@websocket_api.websocket_command(
    {
        vol.Required("type"): "hverdagsro/music/app_icons",
        vol.Required("ids"): vol.All([vol.All(cv.string, vol.Match(r"^[A-Za-z0-9._-]{1,120}$"))], vol.Length(max=100)),
    }
)
@websocket_api.async_response
@_with_family
async def ws_music_app_icons(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any], family: Family
) -> None:
    """The icons of a TV's apps, by bundle id (Musik > Udforsk)."""
    connection.send_result(msg["id"], {"icons": await app_icons(hass, msg["ids"])})


# ------------------------------------------------------------------ Kør billigst: planned starts


@websocket_api.websocket_command(
    {
        vol.Required("type"): "hverdagsro/appliance/plan",
        vol.Required("appliance"): vol.All(cv.string, vol.Length(min=1, max=48)),
        vol.Required("start"): cv.datetime,
        vol.Required("end"): cv.datetime,
        vol.Optional("program", default=""): vol.All(cv.string, vol.Length(max=120)),
        vol.Optional("label", default=""): vol.All(cv.string, vol.Length(max=80)),
        vol.Required("mode"): vol.In(PLAN_MODES),
    }
)
@websocket_api.async_response
@_with_family
async def ws_appliance_plan(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any], family: Family
) -> None:
    """Remember a planned start (parents and a shared tablet; children may not)."""
    start, end = msg["start"], msg["end"]
    if start.tzinfo is None or end.tzinfo is None:
        start, end = dt_util.as_utc(dt_util.as_local(start)), dt_util.as_utc(dt_util.as_local(end))
    plan = await family.async_plan(
        connection.user, msg["appliance"], start, end, msg["program"], msg["label"], msg["mode"]
    )
    connection.send_result(msg["id"], {"plan": plan})


@websocket_api.websocket_command(
    {
        vol.Required("type"): "hverdagsro/appliance/plan_cancel",
        vol.Required("appliance"): vol.All(cv.string, vol.Length(min=1, max=48)),
    }
)
@websocket_api.async_response
@_with_family
async def ws_appliance_plan_cancel(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any], family: Family
) -> None:
    await family.async_plan_cancel(connection.user, msg["appliance"])
    connection.send_result(msg["id"])


# ------------------------------------------------------------------ Roomba: single rooms (0.64.0)


@websocket_api.websocket_command({vol.Required("type"): "hverdagsro/roomba/info"})
@websocket_api.async_response
@_with_family
async def ws_roomba_info(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any], family: Family
) -> None:
    """Each iRobot robot's map and the room numbers it has shown."""
    connection.send_result(msg["id"], {"robots": family.roomba.info()})


@websocket_api.websocket_command(
    {
        vol.Required("type"): "hverdagsro/roomba/clean",
        vol.Required("entity_id"): cv.entity_id,
        vol.Required("regions"): vol.All(
            cv.ensure_list, [vol.All(cv.string, vol.Match(r"^[A-Za-z0-9_-]{1,12}$"))], vol.Length(min=1, max=20)
        ),
        vol.Optional("ordered", default=True): cv.boolean,
    }
)
@websocket_api.async_response
@_with_family
async def ws_roomba_clean(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any], family: Family
) -> None:
    """Start a robot on some rooms (grown-ups only)."""
    _require_manager(connection, family)
    try:
        await family.roomba.async_clean(msg["entity_id"], msg["regions"], msg["ordered"])
    except ValueError as err:
        connection.send_error(msg["id"], "no_map", str(err))
        return
    connection.send_result(msg["id"])


@websocket_api.websocket_command(
    {
        vol.Required("type"): "hverdagsro/roomba/queue",
        vol.Optional("entity_id"): cv.entity_id,
        vol.Optional("rooms"): vol.All(
            cv.ensure_list, [vol.All(cv.string, vol.Length(min=1, max=60))], vol.Length(max=20)
        ),
    }
)
@websocket_api.async_response
@_with_family
async def ws_roomba_queue(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any], family: Family
) -> None:
    """The rooms each robot cleans when its trip is over; with entity_id and rooms: set them (grown-ups only)."""
    if "entity_id" in msg and "rooms" in msg:
        _require_manager(connection, family)
        family.robot_queue.set(msg["entity_id"], msg["rooms"])
    connection.send_result(msg["id"], {"queue": family.robot_queue.queue})


@websocket_api.websocket_command(
    {
        vol.Required("type"): "hverdagsro/planner/check",
        vol.Required("plan"): vol.All(cv.string, vol.Length(min=1, max=48)),
        vol.Required("item"): vol.All(cv.string, vol.Length(min=1, max=48)),
        vol.Required("done"): cv.boolean,
        vol.Optional("client", default=""): vol.All(cv.string, vol.Length(max=40)),
    }
)
@websocket_api.async_response
@_with_family
async def ws_planner_check(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any], family: Family
) -> None:
    """Planlæggeren: tick an item (every member; the rest of a plan is edited by grown-ups with save)."""
    await family.async_planner_check(connection.user, msg["plan"], msg["item"], msg["done"], msg["client"])
    connection.send_result(msg["id"], {"done": msg["done"]})


_PLACE = vol.Schema(
    {
        vol.Optional("name", default=""): vol.All(cv.string, vol.Length(max=200)),
        vol.Required("lat"): vol.All(vol.Coerce(float), vol.Range(min=-90, max=90)),
        vol.Required("lon"): vol.All(vol.Coerce(float), vol.Range(min=-180, max=180)),
    }
)


@websocket_api.websocket_command(
    {
        vol.Required("type"): "hverdagsro/planner/route",
        vol.Required("to"): vol.All(cv.string, vol.Length(min=2, max=200)),
        vol.Optional("lat"): vol.All(vol.Coerce(float), vol.Range(min=-90, max=90)),
        vol.Optional("lon"): vol.All(vol.Coerce(float), vol.Range(min=-180, max=180)),
        # 0.71.0: another start than home, and stops on the way
        vol.Optional("from"): _PLACE,
        vol.Optional("via"): vol.All(cv.ensure_list, [_PLACE], vol.Length(max=8)),
    }
)
@websocket_api.async_response
@_with_family
async def ws_planner_route(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any], family: Family
) -> None:
    """Planlæggeren's Kørsel: the route from home to a place and the fast chargers along it (members)."""
    _require_member(connection, family)
    dest = (msg["lat"], msg["lon"]) if "lat" in msg and "lon" in msg else None
    try:
        found = await trips.find_route(hass, msg["to"], dest, msg.get("from"), msg.get("via"))
    except trips.TripError as err:
        connection.send_error(msg["id"], "no_route", str(err))
        return
    connection.send_result(msg["id"], found)


def _require_member(connection: websocket_api.ActiveConnection, family: Family) -> None:
    """A member of the family (or an administrator)."""
    if family.member_for_user(connection.user) is None and not family.can_manage(connection.user):
        raise HomeAssistantError(translation_domain=DOMAIN, translation_key="not_allowed")


_CLIENT = vol.All(cv.string, vol.Length(min=4, max=40))


@websocket_api.websocket_command(
    {vol.Required("type"): "hverdagsro/planner/subscribe", vol.Required("client"): _CLIENT}
)
@websocket_api.async_response
@_with_family
async def ws_planner_subscribe(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any], family: Family
) -> None:
    """Planlæggeren live: the plans as they are changed, and who is in which plan."""

    @callback
    def send(payload: dict[str, Any]) -> None:
        connection.send_message(websocket_api.event_message(msg["id"], payload))

    connection.send_result(msg["id"])
    connection.subscriptions[msg["id"]] = family.hub.subscribe(connection.user, msg["client"], send)


@websocket_api.websocket_command(
    {
        vol.Required("type"): "hverdagsro/planner/ops",
        vol.Required("plan"): cv.string,
        vol.Required("ops"): vol.All(cv.ensure_list, [dict], vol.Length(max=200)),
        vol.Optional("client", default=""): vol.All(cv.string, vol.Length(max=40)),
    }
)
@websocket_api.async_response
@_with_family
async def ws_planner_ops(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any], family: Family
) -> None:
    """Small edits of a plan (a line's text, a new line, a moved block …) by those who may edit it."""
    result = await family.hub.async_ops(connection.user, msg["plan"], msg["ops"], msg["client"])
    connection.send_result(msg["id"], {"edited": result["plan"].get("edited")})


@websocket_api.websocket_command(
    {
        vol.Required("type"): "hverdagsro/planner/create",
        vol.Required("plan"): dict,
        vol.Optional("client", default=""): vol.All(cv.string, vol.Length(max=40)),
    }
)
@websocket_api.async_response
@_with_family
async def ws_planner_create(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any], family: Family
) -> None:
    """A new plan: the family's (grown-ups) or a member's own."""
    result = await family.hub.async_create(connection.user, msg["plan"], msg["client"])
    connection.send_result(msg["id"], {"id": result["plan"]["id"]})


@websocket_api.websocket_command({vol.Required("type"): "hverdagsro/planner/delete", vol.Required("plan"): cv.string})
@websocket_api.async_response
@_with_family
async def ws_planner_delete(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any], family: Family
) -> None:
    await family.hub.async_delete(connection.user, msg["plan"])
    connection.send_result(msg["id"])


@websocket_api.websocket_command(
    {
        vol.Required("type"): "hverdagsro/planner/product",
        vol.Required("word"): vol.All(cv.string, vol.Length(min=1, max=80)),
        vol.Optional("product"): vol.Any(None, dict),
    }
)
@websocket_api.async_response
@_with_family
async def ws_planner_product(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any], family: Family
) -> None:
    """The product chosen for a word, remembered for the next time it is written."""
    await family.hub.async_product(connection.user, msg["word"], msg.get("product"))
    connection.send_result(msg["id"])


@websocket_api.websocket_command(
    {
        vol.Required("type"): "hverdagsro/planner/presence",
        vol.Required("client"): _CLIENT,
        vol.Optional("plan"): vol.Any(None, vol.All(cv.string, vol.Length(max=48))),
        vol.Optional("line"): vol.Any(None, vol.All(cv.string, vol.Length(max=48))),
    }
)
@websocket_api.async_response
@_with_family
async def ws_planner_presence(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any], family: Family
) -> None:
    """Where the user is: which plan, which line (shown to the others in the plan)."""
    family.hub.set_presence(connection.user, msg["client"], msg.get("plan"), msg.get("line"))
    connection.send_result(msg["id"])


@websocket_api.websocket_command(
    {
        vol.Required("type"): "hverdagsro/planner/places",
        vol.Required("q"): vol.All(cv.string, vol.Length(min=2, max=120)),
    }
)
@websocket_api.async_response
@_with_family
async def ws_planner_places(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any], family: Family
) -> None:
    """Hvorhen?: places for what is typed so far."""
    _require_member(connection, family)
    try:
        found = await trips.places(hass, msg["q"])
    except trips.TripError as err:
        connection.send_error(msg["id"], "no_places", str(err))
        return
    connection.send_result(msg["id"], found)


@websocket_api.websocket_command(
    {
        vol.Required("type"): "hverdagsro/planner/link",
        vol.Required("url"): vol.All(cv.string, vol.Length(min=8, max=500)),
    }
)
@websocket_api.async_response
@_with_family
async def ws_planner_link(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any], family: Family
) -> None:
    """A link block: the page's title and site."""
    _require_member(connection, family)
    try:
        card = await planfiles.link_card(hass, msg["url"])
    except planfiles.LinkError as err:
        connection.send_error(msg["id"], "no_link", str(err))
        return
    connection.send_result(msg["id"], card)


# ------------------------------------------------------------------------------------------- Selskab (0.86.0)
def _party_plan(connection: websocket_api.ActiveConnection, family: Family, plan_id: str, edit: bool = False) -> None:
    """The user may see (or edit) the plan the party is in."""
    plan = next((p for p in family.data["planner"]["plans"] if p["id"] == plan_id), None)
    allowed = plan is not None and (
        family.hub.can_edit(connection.user, plan) if edit else family.hub.can_see(connection.user, plan)
    )
    if not allowed:
        raise HomeAssistantError(translation_domain=DOMAIN, translation_key="not_allowed")


def _who(connection: websocket_api.ActiveConnection) -> str | None:
    """0.92.0: who pressed it, for the party's log."""
    return (connection.user.name or None) if connection.user else None


def _running(connection: websocket_api.ActiveConnection, family: Family) -> None:
    if not family.party.data["active"] and not family.party.data.get("ended"):
        raise HomeAssistantError("no party")
    _party_plan(connection, family, family.party.data["plan"])


@websocket_api.websocket_command(
    {vol.Required("type"): "hverdagsro/party/start", vol.Required("plan"): cv.string, vol.Required("block"): cv.string}
)
@websocket_api.async_response
@_with_family
async def ws_party_start(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any], family: Family
) -> None:
    """Start a party now (from the screens or Planlægger)."""
    _party_plan(connection, family, msg["plan"])
    await family.party.async_begin(msg["plan"], msg["block"], who=_who(connection))
    connection.send_result(msg["id"], family.party.state())


@websocket_api.websocket_command(
    {
        vol.Required("type"): "hverdagsro/party/preview",
        vol.Required("plan"): cv.string,
        vol.Required("block"): cv.string,
        vol.Optional("step"): vol.Any(None, cv.string),
        vol.Optional("music", default=True): cv.boolean,
        vol.Optional("ai", default=True): cv.boolean,
        vol.Optional("light", default=True): cv.boolean,
    }
)
@websocket_api.async_response
@_with_family
async def ws_party_preview(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any], family: Family
) -> None:
    """Forhåndsvisning (0.89.0): run the party now, step by step, on the real lamps, speakers and screens."""
    _party_plan(connection, family, msg["plan"])
    await family.party.async_preview(msg["plan"], msg["block"], msg.get("step"), msg["music"], msg["ai"], msg["light"])
    connection.send_result(msg["id"], family.party.state())


@websocket_api.websocket_command(
    {vol.Required("type"): "hverdagsro/party/stop", vol.Optional("sleep", default=False): cv.boolean}
)
@websocket_api.async_response
@_with_family
async def ws_party_stop(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any], family: Family
) -> None:
    """End the party (Godnat: and pause the music)."""
    _running(connection, family)
    await family.party.async_end(msg["sleep"], who=_who(connection))
    connection.send_result(msg["id"], family.party.state())


@websocket_api.websocket_command({vol.Required("type"): "hverdagsro/party/resume"})
@websocket_api.async_response
@_with_family
async def ws_party_resume(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any], family: Family
) -> None:
    """Fortryd: take a party that just ended back."""
    _running(connection, family)
    ok = await family.party.async_resume(_who(connection))
    connection.send_result(msg["id"], {"ok": ok, **family.party.state()})


@websocket_api.websocket_command(
    {
        vol.Required("type"): "hverdagsro/party/set",
        vol.Optional("step"): vol.Any(None, cv.string),
        vol.Optional("scene"): vol.In(PARTY_SCENES),
        vol.Optional("mode"): vol.In(("auto", "on", "off")),
        vol.Optional("light"): vol.In(PARTY_LIGHTS),
        vol.Optional("godnat"): cv.boolean,
        vol.Optional("hold"): cv.boolean,
    }
)
@websocket_api.async_response
@_with_family
async def ws_party_set(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any], family: Family
) -> None:
    """A step or scene chosen by hand, party mode, the party light, the Godnat check."""
    # 0.91.1: Party on Musik works without a party too (the desk instead of the record player); only the mode and
    # (0.91.2) the party light
    if set(msg) - {"id", "type", "mode", "light"} or (family.party.data["active"] or family.party.data.get("ended")):
        _running(connection, family)
    changes = {k: msg[k] for k in ("step", "scene", "mode", "light", "godnat", "hold") if k in msg}
    await family.party.async_set(who=_who(connection), **changes)
    connection.send_result(msg["id"], family.party.state())


@websocket_api.websocket_command(
    {
        vol.Required("type"): "hverdagsro/party/say",
        vol.Optional("kind", default="velkomst"): vol.In(PARTY_SAY),
        vol.Optional("dish"): vol.Any(None, cv.string),
        vol.Optional("again", default=False): cv.boolean,
        vol.Optional("plan"): cv.string,
        vol.Optional("block"): cv.string,
    }
)
@websocket_api.async_response
@_with_family
async def ws_party_say(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any], family: Family
) -> None:
    """Let the AI say something now (Præsentér, Ny tekst, Hør den in Planlægger)."""
    if msg.get("plan"):
        _party_plan(connection, family, msg["plan"])
    else:
        _running(connection, family)
    text = await family.party.async_say(
        msg["kind"], msg.get("dish"), msg["again"], msg.get("plan"), msg.get("block"), who=_who(connection)
    )
    connection.send_result(msg["id"], {"text": text})


@websocket_api.websocket_command(
    {
        vol.Required("type"): "hverdagsro/say",
        vol.Required("text"): vol.All(cv.string, vol.Strip, vol.Length(min=1, max=300)),
        vol.Required("speakers"): vol.All(cv.ensure_list, [cv.entity_id], vol.Length(min=1, max=12)),
    }
)
@websocket_api.async_response
@_with_family
async def ws_say(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any], family: Family
) -> None:
    """0.91.9: a spoken message on chosen speakers, from the + sheet ("sig aftensmaden er klar i køkkenet")."""
    used = await family.party.async_announce(msg["text"], msg["speakers"])
    connection.send_result(msg["id"], {"speakers": used})


@websocket_api.websocket_command({vol.Required("type"): "hverdagsro/party/voicetest"})
@websocket_api.async_response
@_with_family
async def ws_party_voicetest(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any], family: Family
) -> None:
    """0.92.0: Prøv stemmen (Planlægger > Selskab): a short sentence at the voice's volume."""
    used = await family.party.async_voicetest(_who(connection))
    connection.send_result(msg["id"], {"speakers": used})


@websocket_api.websocket_command(
    {
        vol.Required("type"): "hverdagsro/msgs/act",
        vol.Required("msg"): vol.All(str, vol.Length(max=20)),
        vol.Required("i"): vol.All(int, vol.Range(min=0, max=5)),
    }
)
@websocket_api.async_response
@_with_family
async def ws_msgs_act(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any], family: Family
) -> None:
    """0.93.0: a button on a house message pressed on the kitchen screen (or any panel)."""
    done = await family.notifier.async_act(msg["msg"], msg["i"], family.member_for_user(connection.user))
    connection.send_result(msg["id"], {"done": done})


@websocket_api.websocket_command(
    {vol.Required("type"): "hverdagsro/msgs/test", vol.Required("member"): vol.All(str, vol.Length(max=40))}
)
@websocket_api.async_response
@_with_family
async def ws_msgs_test(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any], family: Family
) -> None:
    """0.93.0: Prøv: a test message to a member's phone (through the quiet hours)."""
    member = family.require_member(msg["member"])
    me = family.member_for_user(connection.user)
    if not family.can_manage(connection.user) and (me is None or me["id"] != member["id"]):
        raise HomeAssistantError(translation_domain=DOMAIN, translation_key="not_allowed")
    connection.send_result(msg["id"], family.notifier.post("test", to=[member]))


@websocket_api.websocket_command(
    {vol.Required("type"): "hverdagsro/msgs/try", vol.Required("kind"): vol.In(("night", "morning"))}
)
@websocket_api.async_response
@_with_family
async def ws_msgs_try(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any], family: Family
) -> None:
    """0.93.0: send the evening or the morning message now (to see it), to the one who asks."""
    _require_manager(connection, family)
    me = family.member_for_user(connection.user)
    if msg["kind"] == "night":
        result = family.notifier.night_check()
    else:
        sent = family.notifier.data["day"].get("morning") or []
        family.notifier.data["day"]["morning"] = [x for x in sent if me is not None and x != me["id"]]
        result = await family.notifier.async_morning(me)
    connection.send_result(msg["id"], result)


@websocket_api.websocket_command({vol.Required("type"): "hverdagsro/msgs/clearlog"})
@websocket_api.async_response
@_with_family
async def ws_msgs_clearlog(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any], family: Family
) -> None:
    """0.93.0: empty Beskedloggen."""
    _require_manager(connection, family)
    family.notifier.data["log"] = []
    family.changed()
    connection.send_result(msg["id"], {})


@websocket_api.websocket_command({vol.Required("type"): "hverdagsro/party/hush"})
@websocket_api.async_response
@_with_family
async def ws_party_hush(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any], family: Family
) -> None:
    """Stop the AI's speech (the banner's Stop)."""
    _running(connection, family)
    await family.party.async_hush(_who(connection))
    connection.send_result(msg["id"], family.party.state())


@websocket_api.websocket_command({vol.Required("type"): "hverdagsro/party/try", vol.Required("look"): dict})
@websocket_api.async_response
@_with_family
async def ws_party_try(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any], family: Family
) -> None:
    """Planlægger > Selskab's Prøv på lamperne: a scene being built, on the lamps now."""
    _require_manager(connection, family)
    try:
        look = party_look(msg["look"])
    except vol.Invalid as err:
        connection.send_error(msg["id"], "invalid_format", str(err))
        return
    await family.party.async_look(look or {})
    connection.send_result(msg["id"], {"ok": True})


@websocket_api.websocket_command({vol.Required("type"): "hverdagsro/party/wifi"})
@websocket_api.async_response
@_with_family
async def ws_party_wifi(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any], family: Family
) -> None:
    """Pictures in the www folder that look like a wifi QR code, for Planlægger > Selskab's Gæste-wifi."""
    _require_manager(connection, family)
    found = await hass.async_add_executor_job(wifi_pictures, hass.config.path("www"))
    connection.send_result(msg["id"], {"files": found})


@websocket_api.websocket_command(
    {
        vol.Required("type"): "hverdagsro/party/menu",
        vol.Required("plan"): cv.string,
        vol.Exclusive("url", "src"): vol.All(cv.string, vol.Length(max=2000)),
        vol.Exclusive("data", "src"): vol.All(cv.string, vol.Length(max=MAX_MENU_FILE * 4 // 3 + 8)),
        vol.Optional("mime"): vol.In(("image/jpeg", "image/png", "image/webp", "application/pdf")),
    }
)
@websocket_api.async_response
@_with_family
async def ws_party_menu(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any], family: Family
) -> None:
    """A menu's dishes read by the AI from a page or an uploaded picture or PDF (nothing is saved)."""
    _party_plan(connection, family, msg["plan"], edit=True)
    if msg.get("url"):
        try:
            page, _host = await planfiles.fetch_page(hass, msg["url"])
        except planfiles.LinkError as err:
            raise HomeAssistantError(str(err)) from err
        text = re.sub(r"<(script|style)[^>]*>.*?</\1>", " ", page or "", flags=re.DOTALL | re.IGNORECASE)
        text = re.sub(r"\s+", " ", re.sub(r"<[^>]+>", " ", text))
        dishes = await family.party.async_menu(html.unescape(text), None, None)
    elif msg.get("data"):
        dishes = await family.party.async_menu_file(base64.b64decode(msg["data"]), msg.get("mime") or "image/jpeg")
    else:
        raise vol.Invalid("url or data")
    connection.send_result(msg["id"], {"dishes": dishes})


@callback
def async_register_websocket(hass: HomeAssistant) -> None:
    for command in (
        ws_state,
        ws_subscribe,
        ws_save,
        ws_model3d_commit,
        ws_model3d_undo,
        ws_model3d_file,
        ws_setup_done,
        ws_client_log,
        ws_mission,
        ws_points,
        ws_reward_request,
        ws_reward_decide,
        ws_theme,
        ws_prefs,
        ws_pin,
        ws_board,
        ws_game,
        ws_game_admin,
        ws_play,
        ws_play_subscribe,
        ws_build_progress,
        ws_build_subscribe,
        ws_fun,
        ws_osky_login,
        ws_osky_logout,
        ws_osky_refresh,
        ws_osky_wish,
        ws_spotify_accounts,
        ws_spotify_browse,
        ws_spotify_search,
        ws_music_play,
        ws_music_extend,
        ws_music_follow,
        ws_music_stop,
        ws_music_covers,
        ws_music_app_icons,
        ws_appliance_plan,
        ws_appliance_plan_cancel,
        ws_roomba_info,
        ws_roomba_clean,
        ws_roomba_queue,
        ws_planner_check,
        ws_planner_route,
        ws_planner_subscribe,
        ws_planner_ops,
        ws_planner_create,
        ws_planner_delete,
        ws_planner_product,
        ws_planner_presence,
        ws_planner_places,
        ws_planner_link,
        ws_party_start,
        ws_party_preview,
        ws_party_stop,
        ws_party_resume,
        ws_party_set,
        ws_party_say,
        ws_party_hush,
        ws_party_voicetest,
        ws_msgs_act,
        ws_msgs_test,
        ws_msgs_try,
        ws_msgs_clearlog,
        ws_say,
        ws_party_wifi,
        ws_party_try,
        ws_party_menu,
    ):
        websocket_api.async_register_command(hass, command)
