"""The map under a route in Kørsel (0.72.0).

The map's tiles are OpenStreetMap's. The panel never asks OpenStreetMap itself: it asks this view (requires_auth),
which fetches a tile once with Hverdagsro's own User-Agent and keeps it in Home Assistant's cache folder for 30 days
(not part of backups), as OpenStreetMap's tile policy asks. Only the tile's number is sent, never where the family is
going.
"""

from __future__ import annotations

import asyncio
import contextlib
from http import HTTPStatus
import logging
import os
from pathlib import Path
import time

import aiohttp
from aiohttp import web
from homeassistant.components.http import KEY_HASS, KEY_HASS_USER, HomeAssistantView
from homeassistant.core import HomeAssistant
from homeassistant.helpers.aiohttp_client import async_get_clientsession

from .const import DOMAIN

_LOGGER = logging.getLogger(__name__)

TILES = "https://tile.openstreetmap.org/{z}/{x}/{y}.png"
URL_TILE = "/api/hverdagsro/planner/tile/{z}/{x}/{y}"
MAX_ZOOM = 18
KEEP_S = 30 * 86400
MAX_FILES = 3000
MAX_BYTES = 1_000_000
TIMEOUT = aiohttp.ClientTimeout(total=10)
_PNG = b"\x89PNG"
_BUSY: dict[str, asyncio.Future[bytes]] = {}


def tile_dir(hass: HomeAssistant) -> Path:
    cache = getattr(hass.config, "cache_path", None)
    return Path(cache(DOMAIN, "tiles") if cache else hass.config.path(".cache", DOMAIN, "tiles"))


def remove_all(hass: HomeAssistant) -> None:
    import shutil

    shutil.rmtree(tile_dir(hass), ignore_errors=True)


def valid(z: str, x: str, y: str) -> tuple[int, int, int] | None:
    """The tile's numbers, or None when they are not a tile."""
    if not (z.isdigit() and x.isdigit() and y.isdigit()) or max(len(z), len(x), len(y)) > 6:
        return None
    zi, xi, yi = int(z), int(x), int(y)
    if zi > MAX_ZOOM or xi >= 2**zi or yi >= 2**zi:
        return None
    return zi, xi, yi


def _read(path: Path) -> bytes | None:
    try:
        if time.time() - path.stat().st_mtime < KEEP_S:
            return path.read_bytes()
    except OSError:
        pass
    return None


def _write(folder: Path, path: Path, data: bytes) -> None:
    folder.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix(".tmp")
    tmp.write_bytes(data)
    os.replace(tmp, path)
    files = sorted(folder.glob("*.png"), key=lambda p: p.stat().st_mtime)
    for old in files[: max(0, len(files) - MAX_FILES)]:
        with contextlib.suppress(OSError):
            old.unlink()


async def _fetch(hass: HomeAssistant, z: int, x: int, y: int) -> bytes:
    session = async_get_clientsession(hass)
    headers = {"User-Agent": "Hverdagsro (+https://github.com/Dinnsen/ha-hverdagsro)"}
    async with session.get(TILES.format(z=z, x=x, y=y), headers=headers, timeout=TIMEOUT) as res:
        if res.status != 200:
            raise ValueError(f"status {res.status}")
        data = await res.read()
    if len(data) > MAX_BYTES or not data.startswith(_PNG):
        raise ValueError("not a tile")
    return data


async def get_tile(hass: HomeAssistant, z: int, x: int, y: int) -> bytes:
    """A tile from the cache, or fetched once (two asking at the same time share the fetch)."""
    folder = tile_dir(hass)
    path = folder / f"{z}-{x}-{y}.png"
    data = await hass.async_add_executor_job(_read, path)
    if data:
        return data
    key = path.name
    busy = _BUSY.get(key)
    if busy:
        shared: bytes = await asyncio.shield(busy)
        return shared
    fut: asyncio.Future[bytes] = hass.loop.create_future()
    _BUSY[key] = fut
    try:
        data = await _fetch(hass, z, x, y)
        await hass.async_add_executor_job(_write, folder, path, data)
        fut.set_result(data)
        return data
    except Exception as err:  # every failure is a missing tile
        fut.set_exception(err)
        fut.exception()  # read, so a future nobody waited for does not warn
        raise
    finally:
        _BUSY.pop(key, None)


class MapTileView(HomeAssistantView):
    """One map tile for the route map, for anyone signed in."""

    url = URL_TILE
    name = "api:hverdagsro:planner:tile"
    requires_auth = True

    async def get(self, request: web.Request, z: str, x: str, y: str) -> web.StreamResponse:
        hass = request.app[KEY_HASS]
        n = valid(z, x, y)
        if request.get(KEY_HASS_USER) is None or n is None:
            return web.json_response({"error": "not_found"}, status=HTTPStatus.NOT_FOUND)
        try:
            data = await get_tile(hass, *n)
        except Exception as err:
            _LOGGER.debug("Map tile %s/%s/%s could not be fetched: %s", *n, err)
            return web.json_response({"error": "no_tile"}, status=HTTPStatus.BAD_GATEWAY)
        return web.Response(body=data, content_type="image/png", headers={"Cache-Control": "private, max-age=604800"})


def async_register_views(hass: HomeAssistant) -> None:
    if getattr(hass, "http", None) is None:
        return
    hass.http.register_view(MapTileView())
