"""Spotify: browse and search the family's whole Spotify on Musik.

Home Assistant's Spotify integration holds the sign-in, one config entry per account, so a second account is added
with Home Assistant's own "Add integration" flow. Hverdagsro borrows that entry's OAuth session and asks Spotify's
Web API itself, which lets Musik search all of Spotify (tracks, artists, albums, playlists, podcasts), page through
whole playlists and the library, and search inside the account's own playlists and liked songs.

To search inside the playlists, the names and tracks of the account's own playlists and its liked songs are kept in
a small index in .storage. A playlist is fetched again only when Spotify says it changed (its snapshot), so a search
costs Spotify two calls. Spotify returns the items of a playlist only to its owner and collaborators (since February
2026); other playlists are still shown and played, but cannot be opened or searched inside.
"""

from __future__ import annotations

import asyncio
import logging
import time
from typing import Any
import unicodedata

import aiohttp
from homeassistant.config_entries import ConfigEntry, ConfigEntryState
from homeassistant.core import HomeAssistant
from homeassistant.exceptions import HomeAssistantError
from homeassistant.helpers import config_entry_oauth2_flow
from homeassistant.helpers.aiohttp_client import async_get_clientsession
from homeassistant.helpers.storage import Store

from .const import DOMAIN

_LOGGER = logging.getLogger(__name__)

API = "https://api.spotify.com/v1"
SPOTIFY = "spotify"
TIMEOUT = aiohttp.ClientTimeout(total=20)
PAGE = 50
SEARCH_TYPES = "track,artist,album,playlist,show"
# The index: at most this many of the account's own playlists, tracks per playlist and liked songs.
MAX_PLAYLISTS = 200
MAX_PLAYLIST_TRACKS = 1000
MAX_LIKED = 2000
LIKED_AGE = 6 * 3600
INDEX_WAIT = 6.0
MAX_COVERS = 2000
DATA_KEY = f"{DOMAIN}_spotify"

BROWSE_KINDS = (
    "playlists",
    "liked",
    "albums",
    "artists",
    "shows",
    "recent",
    "top_tracks",
    "top_artists",
    "playlist",
    "album",
    "artist",
    "show",
)


class SpotifyError(HomeAssistantError):
    """Spotify said no, or the account is not there."""


def _fold(text: str) -> str:
    """Lower case without accents, so "beyonce" finds "Beyoncé" (æ, ø and å are kept)."""
    out = []
    for ch in text.lower():
        if ch in "æøå":
            out.append(ch)
            continue
        out.extend(c for c in unicodedata.normalize("NFKD", ch) if not unicodedata.combining(c))
    return "".join(out)


def _image(images: Any, small: bool = True) -> str | None:
    """The smallest picture that is at least 160 px (Spotify lists them largest first)."""
    if not isinstance(images, list) or not images:
        return None
    good = [i for i in images if isinstance(i, dict) and i.get("url")]
    if not good:
        return None
    if not small:
        return str(good[0]["url"])
    fit = [i for i in good if (i.get("width") or 0) >= 160]
    return str((fit[-1] if fit else good[0])["url"])


def _d(x: Any) -> dict[str, Any]:
    return x if isinstance(x, dict) else {}


def _artists(obj: dict[str, Any]) -> str:
    return ", ".join(str(a.get("name") or "") for a in obj.get("artists") or [] if isinstance(a, dict))


def _track(t: Any, album_image: str | None = None) -> dict[str, Any] | None:
    if not isinstance(t, dict) or not t.get("uri") or t.get("is_local"):
        return None
    kind = "episode" if t.get("type") == "episode" else "track"
    album = _d(t.get("album"))
    show = _d(t.get("show"))
    sub = _artists(t) if kind == "track" else str(show.get("name") or t.get("release_date") or "")
    return {
        "kind": kind,
        "uri": t["uri"],
        "name": t.get("name") or "",
        "sub": sub,
        "album": album.get("name") or "",
        "image": _image(album.get("images") or t.get("images")) or album_image,
        "ms": t.get("duration_ms") or 0,
    }


def _playlist(p: Any, me: str | None) -> dict[str, Any] | None:
    if not isinstance(p, dict) or not p.get("uri"):
        return None
    owner = _d(p.get("owner"))
    items = _d(p.get("items")) or _d(p.get("tracks"))
    return {
        "kind": "playlist",
        "uri": p["uri"],
        "id": p.get("id"),
        "name": p.get("name") or "",
        "sub": owner.get("display_name") or owner.get("id") or "",
        "image": _image(p.get("images")),
        "count": items.get("total"),
        "own": bool(me) and (owner.get("id") == me or bool(p.get("collaborative"))),
    }


def _album(a: Any) -> dict[str, Any] | None:
    if not isinstance(a, dict) or not a.get("uri"):
        return None
    return {
        "kind": "album",
        "uri": a["uri"],
        "id": a.get("id"),
        "name": a.get("name") or "",
        "sub": _artists(a),
        "image": _image(a.get("images")),
        "year": str(a.get("release_date") or "")[:4],
    }


def _artist(a: Any) -> dict[str, Any] | None:
    if not isinstance(a, dict) or not a.get("uri"):
        return None
    return {
        "kind": "artist",
        "uri": a["uri"],
        "id": a.get("id"),
        "name": a.get("name") or "",
        "sub": "",
        "image": _image(a.get("images")),
    }


def _show(s: Any) -> dict[str, Any] | None:
    if not isinstance(s, dict) or not s.get("uri"):
        return None
    return {
        "kind": "show",
        "uri": s["uri"],
        "id": s.get("id"),
        "name": s.get("name") or "",
        "sub": s.get("publisher") or "",
        "image": _image(s.get("images")),
    }


def _clean(items: list[dict[str, Any] | None]) -> list[dict[str, Any]]:
    return [i for i in items if i]


class Spotify:
    """The Spotify accounts in Home Assistant, and their index for searching inside playlists."""

    def __init__(self, hass: HomeAssistant) -> None:
        self.hass = hass
        self._sessions: dict[str, config_entry_oauth2_flow.OAuth2Session] = {}
        self._me: dict[str, dict[str, Any]] = {}
        self._index: dict[str, dict[str, Any]] = {}
        self._stores: dict[str, Store[dict[str, Any]]] = {}
        self._building: dict[str, asyncio.Task[None]] = {}
        self._covers: dict[str, str | None] = {}
        self._sem = asyncio.Semaphore(2)

    # ------------------------------------------------------------------ accounts and the API

    def entries(self) -> list[ConfigEntry]:
        return [e for e in self.hass.config_entries.async_entries(SPOTIFY) if e.state is ConfigEntryState.LOADED]

    def _entry(self, account: str) -> ConfigEntry:
        entry = self.hass.config_entries.async_get_entry(account)
        if entry is None or entry.domain != SPOTIFY or entry.state is not ConfigEntryState.LOADED:
            raise SpotifyError(translation_domain=DOMAIN, translation_key="spotify_missing")
        return entry

    async def _session(self, entry: ConfigEntry) -> config_entry_oauth2_flow.OAuth2Session:
        # The Spotify integration's own session (it refreshes the token); a new one on the same entry otherwise.
        own = getattr(getattr(entry, "runtime_data", None), "session", None)
        if isinstance(own, config_entry_oauth2_flow.OAuth2Session):
            return own
        session = self._sessions.get(entry.entry_id)
        if session is None:
            impl = await config_entry_oauth2_flow.async_get_config_entry_implementation(self.hass, entry)
            session = self._sessions[entry.entry_id] = config_entry_oauth2_flow.OAuth2Session(self.hass, entry, impl)
        return session

    async def _get(self, entry: ConfigEntry, path: str, params: dict[str, Any] | None = None) -> dict[str, Any]:
        """GET a path of the Web API; a new token once on 401, and a short wait once on 429."""
        session = await self._session(entry)
        http = async_get_clientsession(self.hass)
        url = path if path.startswith("http") else f"{API}{path}"
        for attempt in range(3):
            async with self._sem:
                await session.async_ensure_token_valid()
                headers = {"Authorization": f"Bearer {session.token['access_token']}", "Accept": "application/json"}
                try:
                    async with http.get(url, params=params, headers=headers, timeout=TIMEOUT) as resp:
                        if resp.status == 401 and attempt == 0:
                            await session.async_ensure_token_valid()
                            continue
                        if resp.status == 429 and attempt < 2:
                            wait = float(resp.headers.get("Retry-After") or 2)
                            if wait > 10:
                                raise SpotifyError(translation_domain=DOMAIN, translation_key="spotify_busy")
                            await asyncio.sleep(wait)
                            continue
                        if resp.status == 204:
                            return {}
                        if resp.status >= 400:
                            text = (await resp.text())[:200]
                            _LOGGER.debug("Spotify %s %s: %s", path, resp.status, text)
                            raise SpotifyError(
                                translation_domain=DOMAIN,
                                translation_key="spotify_error",
                                translation_placeholders={"status": str(resp.status)},
                            )
                        data = await resp.json(content_type=None)
                        return data if isinstance(data, dict) else {}
                except (TimeoutError, aiohttp.ClientError) as err:
                    raise SpotifyError(
                        translation_domain=DOMAIN,
                        translation_key="spotify_error",
                        translation_placeholders={"status": type(err).__name__},
                    ) from err
        raise SpotifyError(translation_domain=DOMAIN, translation_key="spotify_busy")

    async def _me_of(self, entry: ConfigEntry) -> dict[str, Any]:
        me = self._me.get(entry.entry_id)
        if me is None or time.time() - me.get("_at", 0) > 86400:
            data = await self._get(entry, "/me")
            me = self._me[entry.entry_id] = {
                "id": data.get("id"),
                "name": data.get("display_name") or entry.title,
                "image": _image(data.get("images")),
                "_at": time.time(),
            }
        return me

    async def accounts(self) -> list[dict[str, Any]]:
        out = []
        for entry in self.entries():
            item: dict[str, Any] = {"id": entry.entry_id, "title": entry.title, "name": entry.title, "image": None}
            try:
                me = await self._me_of(entry)
                item.update(name=me["name"], image=me["image"])
            except SpotifyError:
                item["error"] = True
            out.append(item)
        return out

    # ------------------------------------------------------------------ browsing

    async def _items(self, entry: ConfigEntry, path: str, params: dict[str, Any]) -> dict[str, Any]:
        """A page of a list; with a smaller page when Spotify does not allow 50."""
        try:
            return await self._get(entry, path, {**params, "limit": PAGE})
        except SpotifyError as err:
            if "400" not in str(err.translation_placeholders or {}):
                raise
            return await self._get(entry, path, {**params, "limit": 20})

    async def _playlist_page(self, entry: ConfigEntry, pid: str, offset: int) -> dict[str, Any]:
        # GET /playlists/{id}/items since February 2026; /tracks before.
        try:
            return await self._items(entry, f"/playlists/{pid}/items", {"offset": offset})
        except SpotifyError:
            return await self._items(entry, f"/playlists/{pid}/tracks", {"offset": offset})

    @staticmethod
    def _next(page: dict[str, Any], offset: int, count: int) -> int | None:
        if page.get("next") and count:
            return offset + count
        return None

    async def browse(self, account: str, kind: str, item_id: str | None = None, offset: int = 0) -> dict[str, Any]:
        entry = self._entry(account)
        me = (await self._me_of(entry)).get("id")
        out: dict[str, Any] = {"kind": kind, "title": "", "items": [], "next": None, "total": None}
        if kind == "playlists":
            page = await self._items(entry, "/me/playlists", {"offset": offset})
            out["items"] = _clean([_playlist(p, me) for p in page.get("items") or []])
        elif kind == "liked":
            page = await self._items(entry, "/me/tracks", {"offset": offset})
            out["items"] = _clean([_track(i.get("track")) for i in page.get("items") or [] if isinstance(i, dict)])
        elif kind == "albums":
            page = await self._items(entry, "/me/albums", {"offset": offset})
            out["items"] = _clean([_album(i.get("album")) for i in page.get("items") or [] if isinstance(i, dict)])
        elif kind == "shows":
            page = await self._items(entry, "/me/shows", {"offset": offset})
            out["items"] = _clean([_show(i.get("show")) for i in page.get("items") or [] if isinstance(i, dict)])
        elif kind == "artists":
            # Followed artists are paged with a cursor: the last artist's id.
            params: dict[str, Any] = {"type": "artist"}
            if item_id:
                params["after"] = item_id
            data = await self._items(entry, "/me/following", params)
            page = data.get("artists") or {}
            out["items"] = _clean([_artist(a) for a in page.get("items") or []])
            after = (page.get("cursors") or {}).get("after")
            out["cursor"] = after if page.get("next") and after else None
            out["total"] = page.get("total")
            return out
        elif kind == "recent":
            page = await self._get(entry, "/me/player/recently-played", {"limit": PAGE})
            seen: set[str] = set()
            items = []
            for i in page.get("items") or []:
                t = _track((i or {}).get("track"))
                if t and t["uri"] not in seen:
                    seen.add(t["uri"])
                    items.append(t)
            out["items"] = items
            return out
        elif kind == "top_tracks":
            page = await self._items(entry, "/me/top/tracks", {"offset": offset, "time_range": "medium_term"})
            out["items"] = _clean([_track(t) for t in page.get("items") or []])
        elif kind == "top_artists":
            page = await self._items(entry, "/me/top/artists", {"offset": offset, "time_range": "medium_term"})
            out["items"] = _clean([_artist(a) for a in page.get("items") or []])
        elif kind == "playlist" and item_id:
            if offset == 0:
                head = await self._get(
                    entry, f"/playlists/{item_id}", {"fields": "name,uri,id,images,owner,collaborative,description"}
                )
                info = _playlist(head, me) or {}
                out.update(
                    title=info.get("name", ""),
                    sub=info.get("sub", ""),
                    image=_image(head.get("images"), small=False),
                    play=info.get("uri"),
                    own=info.get("own"),
                )
            try:
                page = await self._playlist_page(entry, item_id, offset)
            except SpotifyError:
                # Spotify shares a playlist's items only with its owner: the playlist can still be played whole.
                out["locked"] = True
                return out
            out["items"] = _clean(
                [_track((i or {}).get("item") or (i or {}).get("track")) for i in page.get("items") or []]
            )
        elif kind == "album" and item_id:
            head = await self._get(entry, f"/albums/{item_id}") if offset == 0 else {}
            img = _image(head.get("images")) if head else None
            if head:
                out.update(
                    title=head.get("name") or "",
                    sub=_artists(head),
                    image=_image(head.get("images"), small=False),
                    play=head.get("uri"),
                )
            page = await self._items(entry, f"/albums/{item_id}/tracks", {"offset": offset})
            out["items"] = _clean([_track(t, img) for t in page.get("items") or []])
        elif kind == "artist" and item_id:
            if offset == 0:
                try:
                    head = await self._get(entry, f"/artists/{item_id}")
                    out.update(
                        title=head.get("name") or "",
                        image=_image(head.get("images"), small=False),
                        play=head.get("uri"),
                    )
                except SpotifyError:
                    out["play"] = f"spotify:artist:{item_id}"
            page = await self._items(
                entry, f"/artists/{item_id}/albums", {"offset": offset, "include_groups": "album,single,compilation"}
            )
            out["items"] = _clean([_album(a) for a in page.get("items") or []])
        elif kind == "show" and item_id:
            page = await self._items(entry, f"/shows/{item_id}/episodes", {"offset": offset})
            out["items"] = _clean(
                [_track({**e, "type": "episode"}) for e in page.get("items") or [] if isinstance(e, dict)]
            )
            out["play"] = f"spotify:show:{item_id}"
        else:
            raise SpotifyError(
                translation_domain=DOMAIN, translation_key="spotify_error", translation_placeholders={"status": kind}
            )
        out["total"] = page.get("total")
        out["next"] = self._next(page, offset, len(page.get("items") or []))
        return out

    # ------------------------------------------------------------------ what follows a song, and its picture

    async def after(self, account: str, uri: str, mode: str, limit: int) -> list[str]:
        """The songs to play after this one: the rest of its album (mode "album"), then more from the artist."""
        entry = self._entry(account)
        track = await self._get(entry, f"/tracks/{uri.rsplit(':', 1)[-1]}")
        out: list[str] = []
        names = {_fold(str(track.get("name") or ""))}
        album_id = _d(track.get("album")).get("id")
        if mode == "album" and album_id:
            try:
                page = await self._items(entry, f"/albums/{album_id}/tracks", {"offset": 0})
                uris = [str(t["uri"]) for t in page.get("items") or [] if isinstance(t, dict) and t.get("uri")]
                out = uris[uris.index(uri) + 1 :] if uri in uris else [u for u in uris if u != uri]
            except SpotifyError:
                out = []
        artist = next((a for a in track.get("artists") or [] if isinstance(a, dict) and a.get("name")), None)
        offset = 0
        while artist and len(out) < limit and offset < 30:
            # Spotify answers with the most played first (at most 10 at a time).
            query = {"q": f'artist:"{artist["name"]}"', "type": "track", "limit": 10, "offset": offset}
            try:
                res = await self._get(entry, "/search", query)
            except SpotifyError:
                break
            items = [t for t in _d(res.get("tracks")).get("items") or [] if isinstance(t, dict) and t.get("uri")]
            for t in items:
                name = _fold(str(t.get("name") or ""))
                same = any(_d(a).get("id") == artist.get("id") for a in t.get("artists") or [])
                if same and t["uri"] != uri and t["uri"] not in out and name not in names:
                    names.add(name)
                    out.append(str(t["uri"]))
            if len(items) < 10:
                break
            offset += 10
        return out[:limit]

    async def covers(self, ids: list[str]) -> dict[str, str | None]:
        """The album pictures of these songs (kept, so a queue is only asked for once)."""
        entries = self.entries()
        if not entries:
            return {}

        async def one(track_id: str) -> None:
            try:
                track = await self._get(entries[0], f"/tracks/{track_id}")
            except SpotifyError:
                return
            self._covers[track_id] = _image(_d(track.get("album")).get("images"))

        await asyncio.gather(*(one(i) for i in dict.fromkeys(ids) if i not in self._covers))
        while len(self._covers) > MAX_COVERS:
            self._covers.pop(next(iter(self._covers)))
        return {i: self._covers[i] for i in ids if i in self._covers}

    # ------------------------------------------------------------------ searching

    async def search(self, account: str, query: str) -> dict[str, Any]:
        entry = self._entry(account)
        query = query.strip()[:100]
        me = (await self._me_of(entry)).get("id")
        # The index of the account's own playlists is built while Spotify is searched (at most a few seconds).
        build = self._ensure_index(entry)
        # Spotify allows at most 10 results a type in a search (since February 2026): the tracks twice.
        found: tuple[dict[str, Any] | BaseException, dict[str, Any] | BaseException] = await asyncio.gather(
            self._get(entry, "/search", {"q": query, "type": SEARCH_TYPES, "limit": 10}),
            self._get(entry, "/search", {"q": query, "type": "track", "limit": 10, "offset": 10}),
            return_exceptions=True,
        )
        first, more = found
        if isinstance(first, BaseException) and isinstance(more, BaseException):
            raise first
        res = first if isinstance(first, dict) else {}
        tracks = list((res.get("tracks") or {}).get("items") or [])
        if isinstance(more, dict):
            tracks += (more.get("tracks") or {}).get("items") or []
        out: dict[str, Any] = {
            "query": query,
            "tracks": _clean([_track(t) for t in tracks]),
            "artists": _clean([_artist(a) for a in (res.get("artists") or {}).get("items") or []]),
            "albums": _clean([_album(a) for a in (res.get("albums") or {}).get("items") or []]),
            "playlists": _clean([_playlist(p, me) for p in (res.get("playlists") or {}).get("items") or []]),
            "shows": _clean([_show(s) for s in (res.get("shows") or {}).get("items") or []]),
        }
        try:
            await asyncio.wait_for(asyncio.shield(build), timeout=INDEX_WAIT)
        except TimeoutError:
            pass
        except Exception:  # the index is a help; the search still answers
            _LOGGER.debug("Spotify index of %s failed", entry.title, exc_info=True)
        out["library"] = self._search_index(entry.entry_id, query)
        out["indexing"] = not build.done()
        return out

    def _search_index(self, account: str, query: str) -> dict[str, Any]:
        idx = self._index.get(account) or {}
        words = [w for w in _fold(query).split() if w]
        if not words:
            return {"playlists": [], "tracks": []}
        lists: list[dict[str, Any]] = []
        tracks: dict[str, dict[str, Any]] = {}
        sources = [
            (pid, p.get("n") or "", p.get("t") or [], p.get("i")) for pid, p in (idx.get("playlists") or {}).items()
        ]
        sources.append(("liked", "Likede sange", (idx.get("liked") or {}).get("t") or [], None))
        for pid, name, items, img in sources:
            if pid != "liked" and all(w in _fold(name) for w in words):
                lists.append(
                    {
                        "kind": "playlist",
                        "uri": f"spotify:playlist:{pid}",
                        "id": pid,
                        "name": name,
                        "sub": "",
                        "image": img,
                        "own": True,
                    }
                )
            for t in items:
                hay = _fold(f"{t[0]} {t[1]} {t[3] if len(t) > 3 else ''}")
                if all(w in hay for w in words):
                    hit = tracks.get(t[2])
                    if hit is None:
                        hit = tracks[t[2]] = {
                            "kind": "track",
                            "uri": t[2],
                            "name": t[0],
                            "sub": t[1],
                            "album": t[3] if len(t) > 3 else "",
                            "image": t[4] if len(t) > 4 else None,
                            "ms": t[5] if len(t) > 5 else 0,
                            "in": [],
                        }
                    if len(hit["in"]) < 3:
                        hit["in"].append({"id": pid, "name": name})
            if len(tracks) >= 60:
                break
        return {"playlists": lists[:20], "tracks": list(tracks.values())[:40]}

    # ------------------------------------------------------------------ the index

    def _store(self, account: str) -> Store[dict[str, Any]]:
        store = self._stores.get(account)
        if store is None:
            store = self._stores[account] = Store(self.hass, 1, f"{DOMAIN}.spotify.{account}", private=True)
        return store

    def _ensure_index(self, entry: ConfigEntry) -> asyncio.Task[None]:
        task = self._building.get(entry.entry_id)
        if task is None or (task.done() and time.time() - (self._index.get(entry.entry_id) or {}).get("at", 0) > 900):
            task = self._building[entry.entry_id] = self.hass.async_create_background_task(
                self._build(entry), f"{DOMAIN} spotify index {entry.title}"
            )
        return task

    async def _build(self, entry: ConfigEntry) -> None:
        account = entry.entry_id
        idx = self._index.get(account)
        if idx is None:
            idx = self._index[account] = await self._store(account).async_load() or {}
        me = (await self._me_of(entry)).get("id")
        idx["me"] = me
        old: dict[str, Any] = idx.get("playlists") or {}
        mine: list[dict[str, Any]] = []
        offset = 0
        while offset < MAX_PLAYLISTS:
            page = await self._items(entry, "/me/playlists", {"offset": offset})
            for p in page.get("items") or []:
                if not isinstance(p, dict) or not p.get("id"):
                    continue
                owner = (p.get("owner") or {}).get("id")
                if owner == me or p.get("collaborative"):
                    mine.append(p)
            got = len(page.get("items") or [])
            if not page.get("next") or not got:
                break
            offset += got
        fresh: dict[str, Any] = {}
        for p in mine:
            pid = p["id"]
            snap = p.get("snapshot_id")
            if pid in old and old[pid].get("s") == snap:
                fresh[pid] = {**old[pid], "n": p.get("name") or "", "i": _image(p.get("images"))}
                continue
            tracks: list[list[Any]] = []
            off = 0
            try:
                while off < MAX_PLAYLIST_TRACKS:
                    page = await self._playlist_page(entry, pid, off)
                    for i in page.get("items") or []:
                        t = _track((i or {}).get("item") or (i or {}).get("track"))
                        if t:
                            tracks.append([t["name"], t["sub"], t["uri"], t["album"], t["image"], t["ms"]])
                    got = len(page.get("items") or [])
                    if not page.get("next") or not got:
                        break
                    off += got
            except SpotifyError:
                continue
            fresh[pid] = {"s": snap, "n": p.get("name") or "", "i": _image(p.get("images")), "t": tracks}
            idx["playlists"] = {**old, **fresh}
        idx["playlists"] = fresh
        liked = idx.get("liked") or {}
        if time.time() - liked.get("at", 0) > LIKED_AGE:
            tracks = []
            off = 0
            while off < MAX_LIKED:
                page = await self._items(entry, "/me/tracks", {"offset": off})
                for i in page.get("items") or []:
                    t = _track((i or {}).get("track"))
                    if t:
                        tracks.append([t["name"], t["sub"], t["uri"], t["album"], t["image"], t["ms"]])
                got = len(page.get("items") or [])
                if not page.get("next") or not got:
                    break
                off += got
            idx["liked"] = {"at": time.time(), "t": tracks}
        idx["at"] = time.time()
        await self._store(account).async_save(idx)

    async def async_remove(self, account: str) -> None:
        self._index.pop(account, None)
        await self._store(account).async_remove()


def spotify(hass: HomeAssistant) -> Spotify:
    """The one Spotify helper of this Home Assistant."""
    sp: Spotify | None = hass.data.get(DATA_KEY)
    if sp is None:
        sp = hass.data[DATA_KEY] = Spotify(hass)
    return sp
