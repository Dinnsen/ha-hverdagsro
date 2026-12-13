"""The icons of the apps a TV lists (Apple TV and others give only a name and a bundle id).

Musik > Udforsk shows a TV's apps. Home Assistant hands them over without pictures, so their icons are looked up in
Apple's public App Store lookup by bundle id: one request for all of them, then again for the TV-only apps. An app
that is not in the store (the TV's own: Settings, Arcade, …) has no icon and the panel draws its tile. Results are
kept in memory for a week; nothing is stored about the household.
"""

from __future__ import annotations

import asyncio
import logging
import time
from typing import Any

import aiohttp
from homeassistant.core import HomeAssistant
from homeassistant.helpers.aiohttp_client import async_get_clientsession

_LOGGER = logging.getLogger(__name__)

LOOKUP = "https://itunes.apple.com/lookup"
KEEP = 7 * 86400  # an icon found
MISS = 86400  # an app not in the store is asked again after a day
DATA_KEY = "hverdagsro_appicons"


def _icon(result: dict[str, Any]) -> str | None:
    url = result.get("artworkUrl512") or result.get("artworkUrl100") or result.get("artworkUrl60")
    return url if isinstance(url, str) and url.startswith("https://") else None


async def _lookup(hass: HomeAssistant, ids: list[str], country: str, tv: bool) -> dict[str, str] | None:
    """The icons found, or None when the store could not be asked (then nothing is remembered)."""
    params = {"bundleId": ",".join(ids), "country": country, "limit": "200"}
    if tv:
        params["entity"] = "tvSoftware"
    try:
        async with asyncio.timeout(10):
            resp = await async_get_clientsession(hass).get(LOOKUP, params=params)
            resp.raise_for_status()
            data = await resp.json(content_type=None)
    except (TimeoutError, aiohttp.ClientError, ValueError) as err:
        _LOGGER.debug("App icons: the App Store did not answer: %s", err)
        return None
    found: dict[str, str] = {}
    wanted = {i.lower(): i for i in ids}
    for result in data.get("results") or []:
        bundle = str(result.get("bundleId") or "").lower()
        url = _icon(result)
        if bundle in wanted and url:
            found[wanted[bundle]] = url
    return found


async def app_icons(hass: HomeAssistant, ids: list[str]) -> dict[str, str]:
    """{bundle id: icon url} for the apps the store knows."""
    cache: dict[str, tuple[float, str | None]] = hass.data.setdefault(DATA_KEY, {})
    now = time.monotonic()
    ask = [i for i in dict.fromkeys(ids) if i not in cache or cache[i][0] < now]
    if ask:
        country = (hass.config.country or "us").lower()
        found = await _lookup(hass, ask, country, False)
        if found is None:
            return {i: url for i in ids if (url := cache.get(i, (0, None))[1])}
        rest = [i for i in ask if i not in found]
        if rest and (tv := await _lookup(hass, rest, country, True)) is not None:
            found |= tv
        for i in ask:
            cache[i] = (now + KEEP, found[i]) if i in found else (now + MISS, None)
    return {i: url for i in ids if (url := cache.get(i, (0, None))[1])}
