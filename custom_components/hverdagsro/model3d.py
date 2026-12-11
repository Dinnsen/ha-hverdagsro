"""3D-hus (0.38.0): the household's own 3D file of the house, kept privately.

The original .glb and the rooms made from it (one small binary per room, built in the browser) are stored under
.storage/hverdagsro/ - never in www, so nothing can be fetched without signing in. The panel reaches them through
these views only (requires_auth); writing needs a parent or an administrator, the original only an administrator.
What the panel needs to draw the rooms (which binary, which way round, what is hidden) is in the "model3d" section of
Hverdagsro's own storage, like Husbyggeren. Logging never names rooms, furniture or entities.

The family's own models in the library (0.42) are read from their model files in the browser and kept here the same
way: one small binary each ("HVLB"), under lib/, named by its content.
"""

from __future__ import annotations

import asyncio
import gzip
from http import HTTPStatus
import logging
import os
from pathlib import Path
import re
import shutil
import struct
from typing import Any

from aiohttp import web
from homeassistant.components.http import KEY_HASS, KEY_HASS_USER, HomeAssistantView
from homeassistant.core import HomeAssistant

from .const import DOMAIN, MAX_GLB_BYTES, MAX_LIB3D_BYTES, MAX_ROOM3D_BYTES, MODEL3D_DIR

_LOGGER = logging.getLogger(__name__)

GLB_NAME = "house.glb"
ROOMS_DIR = "rooms"
LIB_DIR = "lib"
_REV = re.compile(r"^[a-f0-9]{16,40}$")
_CHUNK = 1 << 20
# glTF binary: "glTF", version, total length (little endian)
_GLB_MAGIC = 0x46546C67

URL_GLB = "/api/hverdagsro/model3d/glb"
URL_ROOM = "/api/hverdagsro/model3d/room/{rev}"
URL_LIB = "/api/hverdagsro/model3d/lib/{rev}"


def base_dir(hass: HomeAssistant) -> Path:
    return Path(hass.config.path(".storage", MODEL3D_DIR))


def glb_path(hass: HomeAssistant) -> Path:
    return base_dir(hass) / GLB_NAME


def room_path(hass: HomeAssistant, rev: str) -> Path:
    return base_dir(hass) / ROOMS_DIR / f"{rev}.bin.gz"


def lib_path(hass: HomeAssistant, rev: str) -> Path:
    return base_dir(hass) / LIB_DIR / f"{rev}.bin.gz"


def check_header(head: bytes) -> str | None:
    """Why the first 12 bytes are not a glTF 2 binary, or None when they are."""
    if len(head) < 12:
        return "not_glb"
    magic, version, length = struct.unpack("<III", head[:12])
    if magic != _GLB_MAGIC:
        return "not_glb"
    if version != 2:
        return "version"
    if length > MAX_GLB_BYTES:
        return "too_large"
    return None


def _family(hass: HomeAssistant) -> Any:
    entries = hass.config_entries.async_loaded_entries(DOMAIN)
    return entries[0].runtime_data if entries else None


def _err(code: str, status: HTTPStatus) -> web.Response:
    return web.json_response({"error": code}, status=status)


def _allowed(request: web.Request, need: str) -> bool:
    """need: "view" (anyone signed in who may open the panel, a shared tablet too), "manage" (a parent or an
    administrator), "admin" (an administrator)."""
    hass = request.app[KEY_HASS]
    user = request.get(KEY_HASS_USER)
    if user is None:
        return False
    if user.is_admin or need == "view":
        return True
    if need == "admin":
        return False
    family = _family(hass)
    if family is None:
        return False
    return bool(family.can_manage(user))


def glb_info(hass: HomeAssistant) -> dict[str, Any]:
    """Whether the original is kept, and how big it is (blocking: run in the executor)."""
    path = glb_path(hass)
    return {"kept": path.is_file(), "size": path.stat().st_size if path.is_file() else 0}


def remove_unused(hass: HomeAssistant, keep: set[str]) -> int:
    """Remove the room binaries no stored version refers to (blocking). Returns how many went."""
    folder = base_dir(hass) / ROOMS_DIR
    if not folder.is_dir():
        return 0
    gone = 0
    for file in folder.iterdir():
        rev = file.name.removesuffix(".bin.gz")
        if file.is_file() and rev not in keep:
            file.unlink(missing_ok=True)
            gone += 1
    return gone


def remove_all(hass: HomeAssistant) -> None:
    """Everything of the 3D house (blocking): the integration is removed."""
    shutil.rmtree(base_dir(hass), ignore_errors=True)


class GlbView(HomeAssistantView):
    """The original 3D file: upload (administrators), fetch (parents), delete (administrators)."""

    url = URL_GLB
    name = "api:hverdagsro:model3d:glb"
    requires_auth = True

    async def put(self, request: web.Request) -> web.Response:
        hass = request.app[KEY_HASS]
        if not _allowed(request, "admin"):
            return _err("not_allowed", HTTPStatus.FORBIDDEN)
        if request.content_length is not None and request.content_length > MAX_GLB_BYTES:
            return _err("too_large", HTTPStatus.REQUEST_ENTITY_TOO_LARGE)
        try:
            head = await request.content.readexactly(12)
        except asyncio.IncompleteReadError as err:
            head = err.partial
        why = check_header(head)
        if why:
            return _err(why, HTTPStatus.BAD_REQUEST)
        folder = base_dir(hass)
        tmp = folder / (GLB_NAME + ".part")
        await hass.async_add_executor_job(lambda: folder.mkdir(parents=True, exist_ok=True))
        handle = await hass.async_add_executor_job(tmp.open, "wb")
        size = len(head)
        try:
            await hass.async_add_executor_job(handle.write, head)
            async for chunk in request.content.iter_chunked(_CHUNK):
                size += len(chunk)
                if size > MAX_GLB_BYTES:
                    raise ValueError("too_large")
                await hass.async_add_executor_job(handle.write, chunk)
        except ValueError:
            await hass.async_add_executor_job(handle.close)
            await hass.async_add_executor_job(tmp.unlink, True)
            return _err("too_large", HTTPStatus.REQUEST_ENTITY_TOO_LARGE)
        except Exception:
            await hass.async_add_executor_job(handle.close)
            await hass.async_add_executor_job(tmp.unlink, True)
            raise
        await hass.async_add_executor_job(handle.close)
        await hass.async_add_executor_job(os.replace, tmp, glb_path(hass))
        _LOGGER.info("A 3D house was uploaded (%d MB)", size >> 20)
        return web.json_response({"size": size})

    async def get(self, request: web.Request) -> web.StreamResponse:
        hass = request.app[KEY_HASS]
        if not _allowed(request, "manage"):
            return _err("not_allowed", HTTPStatus.FORBIDDEN)
        path = glb_path(hass)
        if not await hass.async_add_executor_job(path.is_file):
            return _err("not_found", HTTPStatus.NOT_FOUND)
        return web.FileResponse(path, headers={"Content-Type": "model/gltf-binary", "Cache-Control": "no-store"})

    async def delete(self, request: web.Request) -> web.Response:
        hass = request.app[KEY_HASS]
        if not _allowed(request, "admin"):
            return _err("not_allowed", HTTPStatus.FORBIDDEN)
        await hass.async_add_executor_job(lambda: glb_path(hass).unlink(missing_ok=True))
        return web.json_response({"kept": False})


class RoomView(HomeAssistantView):
    """One room made from the 3D file (a small binary built in the browser): store (parents), fetch (signed in)."""

    url = URL_ROOM
    name = "api:hverdagsro:model3d:room"
    requires_auth = True

    async def put(self, request: web.Request, rev: str) -> web.Response:
        hass = request.app[KEY_HASS]
        if not _allowed(request, "manage"):
            return _err("not_allowed", HTTPStatus.FORBIDDEN)
        if not _REV.match(rev):
            return _err("bad_name", HTTPStatus.BAD_REQUEST)
        if request.content_length is not None and request.content_length > MAX_ROOM3D_BYTES:
            return _err("too_large", HTTPStatus.REQUEST_ENTITY_TOO_LARGE)
        body = bytearray()
        async for chunk in request.content.iter_chunked(_CHUNK):
            body += chunk
            if len(body) > MAX_ROOM3D_BYTES:
                return _err("too_large", HTTPStatus.REQUEST_ENTITY_TOO_LARGE)
        if body[:4] != b"HV3D":
            return _err("not_room", HTTPStatus.BAD_REQUEST)
        path = room_path(hass, rev)

        def write() -> None:
            path.parent.mkdir(parents=True, exist_ok=True)
            tmp = path.with_suffix(".part")
            tmp.write_bytes(gzip.compress(bytes(body), 6))
            os.replace(tmp, path)

        await hass.async_add_executor_job(write)
        return web.json_response({"rev": rev, "size": len(body)})

    async def get(self, request: web.Request, rev: str) -> web.StreamResponse:
        hass = request.app[KEY_HASS]
        if not _allowed(request, "view"):
            return _err("not_allowed", HTTPStatus.FORBIDDEN)
        if not _REV.match(rev):
            return _err("bad_name", HTTPStatus.BAD_REQUEST)
        path = room_path(hass, rev)
        if not await hass.async_add_executor_job(path.is_file):
            return _err("not_found", HTTPStatus.NOT_FOUND)
        data = await hass.async_add_executor_job(path.read_bytes)
        # the name is its content's hash: it never changes, so the browser may keep it (privately)
        return web.Response(
            body=data,
            headers={
                "Content-Type": "application/octet-stream",
                "Content-Encoding": "gzip",
                "Cache-Control": "private, max-age=31536000, immutable",
            },
        )


class LibView(HomeAssistantView):
    """One of the family's own models in the library: store and delete (parents), fetch (signed in)."""

    url = URL_LIB
    name = "api:hverdagsro:model3d:lib"
    requires_auth = True

    async def put(self, request: web.Request, rev: str) -> web.Response:
        hass = request.app[KEY_HASS]
        if not _allowed(request, "manage"):
            return _err("not_allowed", HTTPStatus.FORBIDDEN)
        if not _REV.match(rev):
            return _err("bad_name", HTTPStatus.BAD_REQUEST)
        if request.content_length is not None and request.content_length > MAX_LIB3D_BYTES:
            return _err("too_large", HTTPStatus.REQUEST_ENTITY_TOO_LARGE)
        body = bytearray()
        async for chunk in request.content.iter_chunked(_CHUNK):
            body += chunk
            if len(body) > MAX_LIB3D_BYTES:
                return _err("too_large", HTTPStatus.REQUEST_ENTITY_TOO_LARGE)
        if body[:4] != b"HVLB":
            return _err("not_model", HTTPStatus.BAD_REQUEST)
        path = lib_path(hass, rev)

        def write() -> None:
            path.parent.mkdir(parents=True, exist_ok=True)
            tmp = path.with_suffix(".part")
            tmp.write_bytes(gzip.compress(bytes(body), 6))
            os.replace(tmp, path)

        await hass.async_add_executor_job(write)
        _LOGGER.info("A model was added to the library (%d kB)", len(body) >> 10)
        return web.json_response({"rev": rev, "size": len(body)})

    async def get(self, request: web.Request, rev: str) -> web.StreamResponse:
        hass = request.app[KEY_HASS]
        if not _allowed(request, "view"):
            return _err("not_allowed", HTTPStatus.FORBIDDEN)
        if not _REV.match(rev):
            return _err("bad_name", HTTPStatus.BAD_REQUEST)
        path = lib_path(hass, rev)
        if not await hass.async_add_executor_job(path.is_file):
            return _err("not_found", HTTPStatus.NOT_FOUND)
        data = await hass.async_add_executor_job(path.read_bytes)
        return web.Response(
            body=data,
            headers={
                "Content-Type": "application/octet-stream",
                "Content-Encoding": "gzip",
                "Cache-Control": "private, max-age=31536000, immutable",
            },
        )

    async def delete(self, request: web.Request, rev: str) -> web.Response:
        hass = request.app[KEY_HASS]
        if not _allowed(request, "manage"):
            return _err("not_allowed", HTTPStatus.FORBIDDEN)
        if not _REV.match(rev):
            return _err("bad_name", HTTPStatus.BAD_REQUEST)
        await hass.async_add_executor_job(lambda: lib_path(hass, rev).unlink(missing_ok=True))
        return web.json_response({"rev": rev, "gone": True})


def async_register_views(hass: HomeAssistant) -> None:
    if getattr(hass, "http", None) is None:
        return
    hass.http.register_view(GlbView())
    hass.http.register_view(RoomView())
    hass.http.register_view(LibView())
