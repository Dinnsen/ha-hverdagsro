"""Diagnostics for Hverdagsro. Names, birthdays and people are redacted."""

from __future__ import annotations

from typing import Any

from homeassistant.components.diagnostics import async_redact_data
from homeassistant.core import HomeAssistant

from .const import REDACT_KEYS
from .family import HverdagsroConfigEntry


async def async_get_config_entry_diagnostics(hass: HomeAssistant, entry: HverdagsroConfigEntry) -> dict[str, Any]:
    family = entry.runtime_data
    data = family.data
    return {
        "options": dict(entry.options),
        "setup_done": data["setup_done"],
        "modules": data["modules"],
        "family": async_redact_data(data["family"], REDACT_KEYS),
        "settings": async_redact_data(data["settings"], ("anniversaries",)),
        "missions": len(data["missions"]),
        "rewards": len(data["rewards"]),
        "requests": len(family.requests),
        "house": {key: len(data["house"].get(key, [])) for key in ("rooms", "walls", "areas", "items")},
        # The whole drawing (rooms, walls, items with their entities) so a household can share it for support
        # without opening the browser console; names stay as the family typed them, people are not in it.
        # What came from the 3D file (m3) is left out: only how many (the 3D house below).
        "house_drawing": async_redact_data(
            {
                **data["house"],
                "rooms": [room for room in data["house"].get("rooms", []) if not room.get("m3")],
                "items": [item for item in data["house"].get("items", []) if not item.get("m3")],
            },
            ("photo", "img", "person", "user_id", "token", "email"),
        ),
        "appliances": len(data["appliances"]),
        "appliance_list": [
            {key: appliance.get(key) for key in ("id", "entity", "kind", "room", "start")}
            for appliance in data["appliances"]
        ],
        "plans": {
            "count": len(data.get("plans", {})),
            "modes": sorted({plan.get("mode", "") for plan in data.get("plans", {}).values()}),
        },
        # How many scenes Hverdagsro has seen and keeps the look of (looks.py); which lamps, not who.
        "scene_looks": len(data.get("looks", {})),
        # Planlæggeren: only how many (never titles, items or places)
        "planner": {
            "plans": len(data.get("planner", {}).get("plans", [])),
            "blocks": sum(len(p.get("blocks", [])) for p in data.get("planner", {}).get("plans", [])),
            "products": len(data.get("planner", {}).get("products", {})),
            "own": sum(1 for p in data.get("planner", {}).get("plans", []) if p.get("owner")),
            "shared": sum(1 for p in data.get("planner", {}).get("plans", []) if p.get("shared")),
            "open_now": len(entry.runtime_data.hub.presence),
        },
        # The picture of the house (0.34.0): whether it is there and how much is mapped; not the addresses.
        "husbillede": {
            "picture": bool(data.get("husbillede", {}).get("day") or data.get("husbillede", {}).get("night")),
            "fitted": bool(data.get("husbillede", {}).get("affine")),
            "rooms": len(data.get("husbillede", {}).get("rooms", {})),
            "lights": len(data.get("husbillede", {}).get("lights", [])),
        },
        # The front of the house (0.35.0): likewise, how much is set up.
        "husfront": {
            "picture": bool(data.get("husfront", {}).get("day") or data.get("husfront", {}).get("night")),
            "layers": len(data.get("husfront", {}).get("layers", [])),
            "windows": len(data.get("husfront", {}).get("windows", [])),
            "cars": len(data.get("husfront", {}).get("cars", [])),
        },
        # The 3D house (0.38.0): only how many; never names, places, geometry, entities or the file.
        "model3d": {
            "rooms": len((data.get("model3d") or {}).get("rooms", {})),
            "furniture": sum(
                1 for item in data["house"].get("items", []) if item.get("m3") and item.get("type") == "furn"
            ),
            "lamps": sum(
                1 for item in data["house"].get("items", []) if item.get("m3") and item.get("type") == "light"
            ),
            "added": sum(len(items) for items in (data.get("model3d") or {}).get("extra", {}).values()),
            "own_models": len((data.get("model3d") or {}).get("mine", [])),
            "file_bytes": (data.get("model3d") or {}).get("file", {}).get("size", 0),
            "file_kept": bool((data.get("model3d") or {}).get("file", {}).get("kept")),
            "undo": bool(data.get("model3d_undo")),
        },
        "learned_programs": sum(len(programs) for programs in data.get("appl_learn", {}).values()),
        "days_with_completions": len(data["completions"]),
        # Beskedcentralen (0.93.0): how many, of which kinds, never the texts.
        "messages": {
            "open": sorted(m.get("kind", "") for m in (data.get("msgs") or {}).get("open", {}).values()),
            "pending": len((data.get("msgs") or {}).get("pending", {})),
            "held": sum(len(v) for v in (data.get("msgs") or {}).get("held", {}).values()),
            "log": [{k: e.get(k) for k in ("at", "k", "st")} for e in (data.get("msgs") or {}).get("log", [])[-30:]],
        },
    }
