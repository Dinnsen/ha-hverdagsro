"""Pictures and links in plans (0.69.0).

A picture put in a plan is kept under .storage/hverdagsro/planner/ (never in www): the panel uploads it and fetches it
through these views (requires_auth), and a picture is only served to someone who may see a plan that has it. Pictures
no plan uses any more are removed a little later.

A link block gets the page's title and site: the page is fetched once, from Home Assistant, and only if it is on the
internet (an address on the home network is never fetched).
"""

from __future__ import annotations

import asyncio
import html
from http import HTTPStatus
import ipaddress
import logging
from pathlib import Path
import re
import secrets
import time
from typing import Any
from urllib.parse import urljoin, urlsplit

import aiohttp
from aiohttp import web
from homeassistant.components.http import KEY_HASS, KEY_HASS_USER, HomeAssistantView
from homeassistant.core import HomeAssistant
from homeassistant.helpers.aiohttp_client import async_get_clientsession

from .const import DOMAIN, MAX_PLAN_IMAGE_BYTES, PLAN_IMAGE_DIR

_LOGGER = logging.getLogger(__name__)

URL_UPLOAD = "/api/hverdagsro/planner/image"
URL_IMAGE = "/api/hverdagsro/planner/image/{image_id}"
_ID = re.compile(r"^[a-f0-9]{24}$")
_KINDS = {"jpg": "image/jpeg", "png": "image/png", "webp": "image/webp", "gif": "image/gif"}
_CHUNK = 1 << 16
KEEP_NEW = 3600  # a picture not in a plan yet is kept this long (it was just uploaded)
LINK_TIMEOUT = aiohttp.ClientTimeout(total=8)
LINK_MAX = 400_000


def image_dir(hass: HomeAssistant) -> Path:
    return Path(hass.config.path(".storage", PLAN_IMAGE_DIR))


def kind_of(head: bytes) -> str | None:
    """The picture's kind from its first bytes (jpg, png, webp, gif), or None when it is not a picture."""
    if head.startswith(b"\xff\xd8\xff"):
        return "jpg"
    if head.startswith(b"\x89PNG\r\n\x1a\n"):
        return "png"
    if len(head) >= 12 and head[:4] == b"RIFF" and head[8:12] == b"WEBP":
        return "webp"
    if head.startswith((b"GIF87a", b"GIF89a")):
        return "gif"
    return None


def used_images(plans: list[dict[str, Any]], central: dict[str, Any] | None = None) -> set[str]:
    used = {
        str(b["image"]["id"])
        for p in plans
        for b in p.get("blocks", [])
        if isinstance(b.get("image"), dict) and b["image"].get("id")
    }
    # 0.86.0: a party's dishes and the guests' wifi picture
    for p in plans:
        for b in p.get("blocks", []):
            party = b.get("party")
            if isinstance(party, dict):
                used.update(str(d["img"]) for d in party.get("menu") or [] if isinstance(d, dict) and d.get("img"))
                if party.get("wifi"):
                    used.add(str(party["wifi"]))
    # 0.87.0: Planlægger > Selskab's guest wifi picture
    if central and central.get("wifi"):
        used.add(str(central["wifi"]))
    return used


def find_file(hass: HomeAssistant, image_id: str) -> Path | None:
    """The picture's file (blocking)."""
    folder = image_dir(hass)
    for ext in _KINDS:
        path = folder / f"{image_id}.{ext}"
        if path.is_file():
            return path
    return None


def cleanup(hass: HomeAssistant, keep: set[str]) -> int:
    """Remove the pictures no plan uses (blocking); ones uploaded in the last hour stay. Returns how many went."""
    folder = image_dir(hass)
    if not folder.is_dir():
        return 0
    gone = 0
    now = time.time()
    for file in folder.iterdir():
        image_id = file.name.split(".")[0]
        if file.is_file() and image_id not in keep and now - file.stat().st_mtime > KEEP_NEW:
            file.unlink(missing_ok=True)
            gone += 1
    return gone


def remove_all(hass: HomeAssistant) -> None:
    import shutil

    shutil.rmtree(image_dir(hass), ignore_errors=True)


def _family(hass: HomeAssistant) -> Any:
    entries = hass.config_entries.async_loaded_entries(DOMAIN)
    return entries[0].runtime_data if entries else None


def _err(code: str, status: HTTPStatus) -> web.Response:
    return web.json_response({"error": code}, status=status)


class PlanImageUploadView(HomeAssistantView):
    """Upload a picture for a plan (members and administrators)."""

    url = URL_UPLOAD
    name = "api:hverdagsro:planner:image:upload"
    requires_auth = True

    async def post(self, request: web.Request) -> web.Response:
        hass = request.app[KEY_HASS]
        user = request.get(KEY_HASS_USER)
        family = _family(hass)
        if user is None or family is None or (family.member_for_user(user) is None and not user.is_admin):
            return _err("not_allowed", HTTPStatus.FORBIDDEN)
        if request.content_length is not None and request.content_length > MAX_PLAN_IMAGE_BYTES:
            return _err("too_large", HTTPStatus.REQUEST_ENTITY_TOO_LARGE)
        data = bytearray()
        async for chunk in request.content.iter_chunked(_CHUNK):
            data.extend(chunk)
            if len(data) > MAX_PLAN_IMAGE_BYTES:
                return _err("too_large", HTTPStatus.REQUEST_ENTITY_TOO_LARGE)
        kind = kind_of(bytes(data[:16]))
        if kind is None:
            return _err("not_image", HTTPStatus.BAD_REQUEST)
        image_id = secrets.token_hex(12)
        folder = image_dir(hass)

        def write() -> None:
            folder.mkdir(parents=True, exist_ok=True)
            (folder / f"{image_id}.{kind}").write_bytes(bytes(data))

        await hass.async_add_executor_job(write)
        _LOGGER.debug("A picture was added to a plan (%d kB)", len(data) >> 10)
        return web.json_response({"id": image_id, "size": len(data)})


class PlanImageView(HomeAssistantView):
    """A picture in a plan, for those who may see a plan that has it."""

    url = URL_IMAGE
    name = "api:hverdagsro:planner:image"
    requires_auth = True

    async def get(self, request: web.Request, image_id: str) -> web.StreamResponse:
        hass = request.app[KEY_HASS]
        user = request.get(KEY_HASS_USER)
        family = _family(hass)
        if user is None or family is None or not _ID.match(image_id):
            return _err("not_found", HTTPStatus.NOT_FOUND)
        hub = getattr(family, "hub", None)
        plans = [p for p in family.data["planner"]["plans"] if hub is None or hub.can_see(user, p)]
        if image_id not in used_images(plans, family.data.get("settings", {}).get("party")):
            return _err("not_found", HTTPStatus.NOT_FOUND)
        path = await hass.async_add_executor_job(find_file, hass, image_id)
        if path is None:
            return _err("not_found", HTTPStatus.NOT_FOUND)
        kind = path.suffix.lstrip(".")
        return web.FileResponse(
            path,
            headers={
                "Content-Type": _KINDS.get(kind, "application/octet-stream"),
                "Cache-Control": "private, max-age=86400",
            },
        )


def async_register_views(hass: HomeAssistant) -> None:
    if getattr(hass, "http", None) is None:
        return
    hass.http.register_view(PlanImageUploadView())
    hass.http.register_view(PlanImageView())


# ---------------------------------------------------------------------------------------------------- links
class LinkError(Exception):
    """The page could not be read (a short Danish reason)."""


async def _public(hass: HomeAssistant, host: str, port: int) -> None:
    """Raise unless every address the host has is on the internet (no home network, no localhost)."""
    try:
        infos = await asyncio.get_running_loop().getaddrinfo(host, port, type=0)
    except OSError as err:
        raise LinkError("Siden findes ikke") from err
    if not infos:
        raise LinkError("Siden findes ikke")
    for info in infos:
        address = ipaddress.ip_address(info[4][0])
        if not address.is_global:
            raise LinkError("Adresser på hjemmenettet hentes ikke")


_META = re.compile(r"<meta\s[^>]*>", re.IGNORECASE)
_ATTR = re.compile(r"""([a-zA-Z:_-]+)\s*=\s*("([^"]*)"|'([^']*)')""")
_TITLE = re.compile(r"<title[^>]*>(.*?)</title>", re.IGNORECASE | re.DOTALL)


def read_card(page: str, host: str) -> dict[str, str]:
    """The title and site of a page from its HTML (og:title, og:site_name, <title>)."""
    meta: dict[str, str] = {}
    for tag in _META.findall(page[:200_000]):
        attrs = {m[0].lower(): (m[2] or m[3]) for m in _ATTR.findall(tag)}
        key = (attrs.get("property") or attrs.get("name") or "").lower()
        if key and "content" in attrs and key not in meta:
            meta[key] = attrs["content"]
    title = meta.get("og:title") or meta.get("twitter:title") or ""
    if not title:
        found = _TITLE.search(page)
        title = found.group(1) if found else ""
    title = re.sub(r"\s+", " ", html.unescape(title)).strip()
    site = re.sub(r"\s+", " ", html.unescape(meta.get("og:site_name") or "")).strip() or host.removeprefix("www.")
    return {"title": title[:200], "site": site[:80]}


async def link_card(hass: HomeAssistant, url: str) -> dict[str, str]:
    """A page's title and site, for a link block."""
    page, host = await fetch_page(hass, url)
    if page is None:
        return {"title": "", "site": host.removeprefix("www.")}
    return read_card(page, host)


async def fetch_page(hass: HomeAssistant, url: str) -> tuple[str | None, str]:
    """A page on the internet (its HTML, or None when it is not HTML) and its host."""
    session = async_get_clientsession(hass)
    headers = {
        "User-Agent": "Mozilla/5.0 (compatible; Hverdagsro link card)",
        "Accept": "text/html",
        "Accept-Language": "da,en",
    }
    current = url
    for _hop in range(4):
        parts = urlsplit(current)
        if parts.scheme not in ("http", "https") or not parts.hostname:
            raise LinkError("Kun almindelige webadresser")
        await _public(hass, parts.hostname, parts.port or (443 if parts.scheme == "https" else 80))
        try:
            async with session.get(current, headers=headers, timeout=LINK_TIMEOUT, allow_redirects=False) as resp:
                if resp.status in (301, 302, 303, 307, 308) and resp.headers.get("Location"):
                    current = urljoin(current, resp.headers["Location"])
                    continue
                if resp.status >= 400:
                    raise LinkError("Siden kunne ikke hentes")
                if "html" not in resp.headers.get("Content-Type", "html"):
                    return None, parts.hostname
                body = await resp.content.read(LINK_MAX)
                page = body.decode(resp.charset or "utf-8", errors="replace")
        except (aiohttp.ClientError, TimeoutError, LookupError) as err:
            raise LinkError("Siden kunne ikke hentes") from err
        return page, parts.hostname
    raise LinkError("Siden sender videre for mange gange")
