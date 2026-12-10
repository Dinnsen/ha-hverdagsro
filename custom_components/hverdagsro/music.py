"""Music that goes on by itself, and the album pictures of a queue.

A song picked in Musik plays, and the rest of its list or album and then more from the same artist are put in the
speaker's own queue at once, so the music also goes on when the app is closed. The songs that were added this way are
remembered for each speaker, so they can be taken out again.
"""

from __future__ import annotations

import asyncio
from collections.abc import Iterable
import logging
import re
from typing import Any
from urllib.parse import unquote

from homeassistant.core import Context, HomeAssistant
from homeassistant.exceptions import HomeAssistantError
from homeassistant.helpers import entity_registry as er

from .const import DOMAIN
from .spotify import SpotifyError, spotify

_LOGGER = logging.getLogger(__name__)

DATA_KEY = f"{DOMAIN}_music"
FOLLOW = ("album", "artist", "stop")
MAX_FOLLOW = 25  # songs added after the one picked: an hour or more
MAX_REST = 50  # ... and of the rest of a list
ENQUEUE = 2097152  # MediaPlayerEntityFeature.MEDIA_ENQUEUE
ADD_TIMEOUT = 60
URI = r"^spotify:(track|episode|album|artist|playlist|show):[A-Za-z0-9]{1,40}$"
TRACK_URI = r"^spotify:(track|episode):[A-Za-z0-9]{1,40}$"
_TRACK = re.compile(r"spotify:track:([A-Za-z0-9]+)")


def track_id(content_id: Any) -> str | None:
    """The Spotify id of a song in a speaker's media_content_id (Sonos wraps and quotes it)."""
    found = _TRACK.search(unquote(str(content_id or "")))
    return found.group(1) if found else None


class Music:
    """What goes on after a song, for every speaker."""

    def __init__(self, hass: HomeAssistant) -> None:
        self.hass = hass
        self._jobs: dict[str, asyncio.Task[None]] = {}
        self._added: dict[str, list[str]] = {}

    def _platform(self, entity_id: str) -> str | None:
        entry = er.async_get(self.hass).async_get(entity_id)
        return entry.platform if entry else None

    def can_follow(self, entity_id: str) -> bool:
        """Whether songs can be put in this speaker's queue."""
        state = self.hass.states.get(entity_id)
        features = int(state.attributes.get("supported_features") or 0) if state else 0
        return bool(features & ENQUEUE) and self._platform(entity_id) in ("sonos", "music_assistant", "spotify")

    def _cancel(self, entity_id: str) -> None:
        job = self._jobs.pop(entity_id, None)
        if job and not job.done():
            job.cancel()

    async def _play(
        self, account: str, entity_id: str, uri: str, context: Context | None, enqueue: str | None = None
    ) -> None:
        """As Home Assistant's media browser plays a Spotify item on this kind of speaker."""
        kind = uri.split(":")[1]
        platform = self._platform(entity_id)
        data: dict[str, Any] = {"entity_id": entity_id}
        if platform == "spotify":
            data.update(media_content_id=uri, media_content_type=kind)
        elif platform == "music_assistant":
            kinds = {"show": "podcast", "episode": "podcast_episode"}
            data.update(media_content_id=uri, media_content_type=kinds.get(kind, kind))
        else:
            data.update(media_content_id=f"spotify://{account}/{uri}", media_content_type=f"spotify://{kind}")
        if enqueue:
            data["enqueue"] = enqueue
        async with asyncio.timeout(ADD_TIMEOUT):
            await self.hass.services.async_call("media_player", "play_media", data, blocking=True, context=context)

    async def play(
        self,
        account: str,
        entity_id: str,
        uri: str,
        mode: str,
        rest: list[str] | None = None,
        context: Context | None = None,
    ) -> int:
        """Play it, and let more follow. The number of songs that follow is returned."""
        self._cancel(entity_id)
        self._added.pop(entity_id, None)
        await self._play(account, entity_id, uri, context)
        if mode == "stop" or not uri.startswith("spotify:track:") or not self.can_follow(entity_id):
            return 0
        return await self._follow(account, entity_id, uri, mode, rest, context)

    async def extend(self, account: str, entity_id: str, uri: str, mode: str, context: Context | None = None) -> int:
        """More songs after the last one in the queue."""
        if mode == "stop" or not uri.startswith("spotify:track:") or not self.can_follow(entity_id):
            return 0
        self._cancel(entity_id)
        have = [i for i in (track_id(x.get("media_content_id")) for x in await self._queue(entity_id)) if i]
        return await self._follow(account, entity_id, uri, mode, None, context, have)

    async def _follow(
        self,
        account: str,
        entity_id: str,
        uri: str,
        mode: str,
        rest: list[str] | None,
        context: Context | None,
        have: Iterable[str] = (),
    ) -> int:
        seen = {uri, *(f"spotify:track:{i}" for i in have)}
        try:
            more = rest[:MAX_REST] if rest else await spotify(self.hass).after(account, uri, mode, MAX_FOLLOW)
        except SpotifyError as err:
            _LOGGER.debug("Nothing to follow %s: %s", uri, err)
            return 0
        uris = [u for u in dict.fromkeys(more) if u not in seen]
        if not uris:
            return 0
        self._added[entity_id] = [u.rsplit(":", 1)[-1] for u in uris]
        # The songs the speaker may be on while the rest is added: anything else, and somebody has put on other music.
        ours = {u.rsplit(":", 1)[-1] for u in (*seen, *uris)}
        self._jobs[entity_id] = self.hass.async_create_background_task(
            self._fill(account, entity_id, uris, ours, context), f"{DOMAIN} music {entity_id}"
        )
        return len(uris)

    async def _fill(
        self, account: str, entity_id: str, uris: list[str], ours: set[str], context: Context | None
    ) -> None:
        try:
            for n, uri in enumerate(uris):
                state = self.hass.states.get(entity_id)
                now = track_id(state.attributes.get("media_content_id")) if state else None
                # The first moments the speaker may still show the song before.
                if n >= 3 and now and now not in ours:
                    break
                await self._play(account, entity_id, uri, context, "add")
        except (HomeAssistantError, TimeoutError, ValueError) as err:
            _LOGGER.debug("The queue of %s was not filled: %s", entity_id, err)

    def following(self, entity_id: str) -> dict[str, Any]:
        job = self._jobs.get(entity_id)
        return {"ids": list(self._added.get(entity_id, ())), "busy": bool(job and not job.done())}

    async def _queue(self, entity_id: str) -> list[dict[str, Any]]:
        if self._platform(entity_id) != "sonos":
            return []
        res = await self.hass.services.async_call(
            "sonos", "get_queue", {"entity_id": entity_id}, blocking=True, return_response=True
        )
        items = (res or {}).get(entity_id)
        return [i for i in items if isinstance(i, dict)] if isinstance(items, list) else []

    async def stop(self, entity_id: str, context: Context | None = None) -> int:
        """Take the added songs that have not been played yet out of the queue again."""
        self._cancel(entity_id)
        added = set(self._added.pop(entity_id, ()))
        if not added or self._platform(entity_id) != "sonos":
            return 0
        state = self.hass.states.get(entity_id)
        at = int(state.attributes.get("queue_position") or 0) if state else 0
        items = await self._queue(entity_id)
        # From the end, so the places before do not move; never the song that plays.
        gone = [i for i in range(len(items) - 1, at - 1, -1) if track_id(items[i].get("media_content_id")) in added]
        for pos in gone:
            await self.hass.services.async_call(
                "sonos",
                "remove_from_queue",
                {"entity_id": entity_id, "queue_position": pos},
                blocking=True,
                context=context,
            )
        return len(gone)


def music(hass: HomeAssistant) -> Music:
    """The one music helper of this Home Assistant."""
    helper: Music | None = hass.data.get(DATA_KEY)
    if helper is None:
        helper = hass.data[DATA_KEY] = Music(hass)
    return helper
