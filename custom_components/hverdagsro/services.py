"""Actions for Hverdagsro."""

from __future__ import annotations

from typing import Any

from homeassistant.core import HomeAssistant, ServiceCall, ServiceResponse, SupportsResponse, callback
from homeassistant.helpers import config_validation as cv, service

from .const import (
    ATTR_CONFIG_ENTRY_ID,
    ATTR_DATE,
    ATTR_MEMBER,
    ATTR_MISSION,
    ATTR_PLAN,
    ATTR_POINTS,
    ATTR_REASON,
    DOMAIN,
    SERVICE_ADD_PLAN,
    SERVICE_ADD_POINTS,
    SERVICE_CLEAR,
    SERVICE_COMPLETE_MISSION,
    SERVICE_SEND,
)
from .family import Family, HverdagsroConfigEntry
from .msgkinds import LEVELS, SENDABLE
from .schema import vol

POINTS_SCHEMA = vol.Schema(
    {
        vol.Optional(ATTR_CONFIG_ENTRY_ID): cv.string,
        vol.Required(ATTR_MEMBER): cv.string,
        vol.Required(ATTR_POINTS): vol.All(vol.Coerce(int), vol.Range(min=-100000, max=100000)),
        vol.Optional(ATTR_REASON, default=""): cv.string,
    }
)
MISSION_SCHEMA = vol.Schema(
    {
        vol.Optional(ATTR_CONFIG_ENTRY_ID): cv.string,
        vol.Required(ATTR_MISSION): cv.string,
        vol.Required(ATTR_MEMBER): cv.string,
        vol.Optional(ATTR_DATE): cv.date,
    }
)

PLAN_SCHEMA = vol.Schema({vol.Optional(ATTR_CONFIG_ENTRY_ID): cv.string, vol.Required(ATTR_PLAN): dict})


ACTION_DO = ("dismiss", "done", "snooze", "close", "alarm", "lights", "script", "service", "url", "event")
ACTION_SCHEMA = vol.Schema(
    {
        vol.Required("title"): vol.All(cv.string, vol.Length(max=30)),
        vol.Optional("do", default="dismiss"): vol.In(ACTION_DO),
        vol.Optional("minutes"): vol.All(vol.Coerce(float), vol.Range(min=1, max=1440)),
        vol.Optional("days"): vol.All(vol.Coerce(float), vol.Range(min=0, max=365)),
        vol.Optional("entity"): cv.entity_id,
        vol.Optional("service"): cv.service,
        vol.Optional("data"): dict,
        vol.Optional("target"): dict,
        vol.Optional("uri"): vol.All(cv.string, vol.Length(max=500)),
        vol.Optional("id"): vol.All(cv.string, vol.Length(max=60)),
        vol.Optional("mode"): vol.In(("disarm", "arm_away", "arm_home", "arm_night")),
        vol.Optional("auth", default=False): cv.boolean,
        vol.Optional("red", default=False): cv.boolean,
    }
)
UNTIL_SCHEMA = vol.Schema(
    {
        vol.Required("entity"): cv.entity_ids,
        vol.Required("state"): vol.All(cv.ensure_list, [cv.string]),
        vol.Optional("not", default=False): cv.boolean,
    }
)
SEND_SCHEMA = vol.Schema(
    {
        vol.Optional(ATTR_CONFIG_ENTRY_ID): cv.string,
        vol.Optional("kind", default="custom"): vol.In(SENDABLE),
        vol.Optional("to"): vol.Any(
            vol.In(("parents", "home", "awake", "away", "all")), vol.All(cv.ensure_list, [cv.string])
        ),
        vol.Optional("title"): vol.All(cv.string, vol.Length(max=80)),
        vol.Optional("message"): vol.All(cv.string, vol.Length(max=400)),
        vol.Optional("level"): vol.In(LEVELS),
        vol.Optional("tag"): vol.All(cv.string, vol.Length(max=60)),
        vol.Optional("icon"): vol.Match(r"^mdi:[a-z0-9-]{1,60}$"),
        vol.Optional("color"): vol.Match(r"^#[0-9A-Fa-f]{6}$"),
        vol.Optional("image"): vol.All(cv.string, vol.Length(max=500)),
        vol.Optional("camera"): cv.entity_id,
        vol.Optional("data", default=dict): dict,
        vol.Optional("actions"): vol.All(cv.ensure_list, [ACTION_SCHEMA], vol.Length(max=3)),
        vol.Optional("delay"): vol.All(vol.Coerce(float), vol.Range(min=0, max=1440)),
        vol.Optional("escalate"): vol.All(vol.Coerce(float), vol.Range(min=1, max=240)),
        vol.Optional("until"): UNTIL_SCHEMA,
    }
)
CLEAR_SCHEMA = vol.Schema(
    {vol.Optional(ATTR_CONFIG_ENTRY_ID): cv.string, vol.Required("tag"): vol.All(cv.string, vol.Length(max=60))}
)


def _family(call: ServiceCall) -> Family:
    entry: HverdagsroConfigEntry = service.async_get_config_entry(
        call.hass, DOMAIN, call.data.get(ATTR_CONFIG_ENTRY_ID)
    )
    return entry.runtime_data


async def _async_add_points(call: ServiceCall) -> None:
    await _family(call).async_add_points(call.data[ATTR_MEMBER], call.data[ATTR_POINTS], call.data[ATTR_REASON])


async def _async_complete_mission(call: ServiceCall) -> None:
    family = _family(call)
    member = family.require_member(call.data[ATTR_MEMBER])
    await family.async_set_mission_done(call.data[ATTR_MISSION], member["id"], True, None, call.data.get(ATTR_DATE))


async def _async_add_plan(call: ServiceCall) -> None:
    """Planlæggeren: a plan as data, as the panel makes it (days and blocks); it gets a new id if it has one already."""
    await _family(call).async_add_plan(call.data[ATTR_PLAN])


def _action(a: dict[str, Any]) -> dict[str, Any]:
    """The action's words (as hverdagsro.send takes them) in the message centre's own short form."""
    out: dict[str, Any] = {"t": a["title"], "do": a["do"], "auth": a["auth"], "red": a["red"]}
    if "minutes" in a:
        out["min"] = a["minutes"]
    if "days" in a:
        out["again"] = a["days"]
    for key in ("entity", "service", "data", "target", "uri", "id", "mode"):
        if key in a:
            out[key] = a[key]
    return out


async def _async_send(call: ServiceCall) -> ServiceResponse:
    """Beskedcentralen: a message of a kind, with its facts; Hverdagsro decides who, when and how."""
    notifier = _family(call).notifier
    d = call.data
    data = dict(d["data"])
    if d.get("camera"):
        data.setdefault("camera_entity", d["camera"])
    if d["kind"] == "morning":
        return await notifier.async_morning(
            notifier._member_of(d["to"][0]) if isinstance(d.get("to"), list) and d["to"] else None, data.get("lines")
        )
    result = notifier.post(
        d["kind"],
        to=d.get("to"),
        data=data,
        title=d.get("title"),
        message=d.get("message"),
        level=d.get("level"),
        tag=d.get("tag"),
        icon=d.get("icon"),
        color=d.get("color"),
        image=d.get("image"),
        camera=d.get("camera"),
        actions=[_action(a) for a in d["actions"]] if "actions" in d else None,
        delay=d.get("delay"),
        escalate=d.get("escalate"),
        until=d.get("until"),
    )
    return result if call.return_response else None


async def _async_clear(call: ServiceCall) -> None:
    _family(call).notifier.clear(call.data["tag"], "ryddet")


@callback
def async_setup_services(hass: HomeAssistant) -> None:
    hass.services.async_register(DOMAIN, SERVICE_ADD_POINTS, _async_add_points, schema=POINTS_SCHEMA)
    hass.services.async_register(DOMAIN, SERVICE_COMPLETE_MISSION, _async_complete_mission, schema=MISSION_SCHEMA)
    hass.services.async_register(DOMAIN, SERVICE_ADD_PLAN, _async_add_plan, schema=PLAN_SCHEMA)
    hass.services.async_register(
        DOMAIN, SERVICE_SEND, _async_send, schema=SEND_SCHEMA, supports_response=SupportsResponse.OPTIONAL
    )
    hass.services.async_register(DOMAIN, SERVICE_CLEAR, _async_clear, schema=CLEAR_SCHEMA)
