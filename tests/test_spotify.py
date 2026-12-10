"""Spotify on Musik: what is read from Spotify's answers, and the search inside the account's own playlists."""

from __future__ import annotations

from collections.abc import Generator
import re
from types import SimpleNamespace
from typing import Any
from unittest.mock import AsyncMock, MagicMock, patch

import aiohttp
from homeassistant.config_entries import ConfigEntryState
from homeassistant.core import HomeAssistant, ServiceCall, ServiceResponse, SupportsResponse
from homeassistant.helpers import config_entry_oauth2_flow, entity_registry as er
import pytest
from pytest_homeassistant_custom_component.common import MockConfigEntry, async_mock_service
from pytest_homeassistant_custom_component.test_util.aiohttp import AiohttpClientMocker, AiohttpClientMockResponse
from pytest_homeassistant_custom_component.typing import WebSocketGenerator

from custom_components.hverdagsro.const import DOMAIN
from custom_components.hverdagsro.music import track_id
from custom_components.hverdagsro.spotify import Spotify, SpotifyError, _fold, _playlist, _track, spotify
from custom_components.hverdagsro.validation import validate_section

from .test_websocket import _ws


def test_fold_keeps_danish_letters() -> None:
    assert _fold("Beyoncé") == "beyonce"
    assert _fold("Søren Ærø Å") == "søren ærø å"


def test_track_from_old_and_new_playlist_items() -> None:
    track = {
        "uri": "spotify:track:1",
        "name": "Solskin",
        "artists": [{"name": "A"}, {"name": "B"}],
        "album": {
            "name": "X",
            "images": [{"url": "big", "width": 640}, {"url": "mid", "width": 300}, {"url": "small", "width": 64}],
        },
        "duration_ms": 1000,
    }
    assert _track(track) == {
        "kind": "track",
        "uri": "spotify:track:1",
        "name": "Solskin",
        "sub": "A, B",
        "album": "X",
        "image": "mid",
        "ms": 1000,
    }
    assert _track({"uri": "spotify:local:x", "is_local": True}) is None
    assert _track(None) is None


def test_playlist_owner_and_count() -> None:
    p = {
        "uri": "spotify:playlist:p",
        "id": "p",
        "name": "Bil",
        "owner": {"id": "me", "display_name": "Anna"},
        "items": {"total": 12},
        "images": [],
    }
    assert _playlist(p, "me") == {
        "kind": "playlist",
        "uri": "spotify:playlist:p",
        "id": "p",
        "name": "Bil",
        "sub": "Anna",
        "image": None,
        "count": 12,
        "own": True,
    }
    # Before February 2026 the count was under "tracks".
    assert _playlist({**p, "items": None, "tracks": {"total": 3}, "owner": {"id": "other"}}, "me")["count"] == 3


def test_search_inside_own_playlists() -> None:
    sp = Spotify(MagicMock())
    sp._index["acc"] = {
        "playlists": {
            "p1": {
                "n": "Morgen",
                "t": [
                    ["Solskin", "Familiebåndet", "spotify:track:1", "Hverdag", None, 1000],
                    ["Regn", "Nogen", "spotify:track:2", "", None, 0],
                ],
            },
            "p2": {"n": "Bil til Århus", "t": [["Solskin", "Familiebåndet", "spotify:track:1", "Hverdag", None, 1000]]},
        },
        "liked": {"t": [["Godnat", "Familiebåndet", "spotify:track:3", "", None, 0]]},
    }
    hit = sp._search_index("acc", "solskin familie")
    assert [t["uri"] for t in hit["tracks"]] == ["spotify:track:1"]
    assert [x["name"] for x in hit["tracks"][0]["in"]] == ["Morgen", "Bil til Århus"]
    assert [p["name"] for p in sp._search_index("acc", "århus")["playlists"]] == ["Bil til Århus"]
    assert [t["uri"] for t in sp._search_index("acc", "godnat")["tracks"]] == ["spotify:track:3"]
    assert sp._search_index("acc", "  ") == {"playlists": [], "tracks": []}


def test_music_sources_setting() -> None:
    assert validate_section("settings", {})["music_sources"] == {}
    assert validate_section("settings", {"music_sources": {"media-source://camera": True}})["music_sources"] == {
        "media-source://camera": True
    }


# ------------------------------------------------------------------ against a fake Spotify Web API

TRACK = {
    "uri": "spotify:track:t1",
    "name": "Solskin",
    "artists": [{"name": "Familiebåndet"}],
    "album": {"name": "Hverdag", "images": []},
    "duration_ms": 1000,
}
TRACK2 = {**TRACK, "uri": "spotify:track:t2", "name": "Regnvejr"}
MINE = {
    "uri": "spotify:playlist:p1",
    "id": "p1",
    "name": "Morgen",
    "snapshot_id": "s1",
    "owner": {"id": "anna", "display_name": "Anna"},
    "items": {"total": 2},
    "images": [],
}
THEIRS = {
    "uri": "spotify:playlist:p2",
    "id": "p2",
    "name": "Hits",
    "snapshot_id": "x",
    "owner": {"id": "spotify"},
    "items": {"total": 50},
    "images": [],
}
ALBUM = {
    "uri": "spotify:album:a1",
    "id": "a1",
    "name": "Hverdag",
    "artists": [{"name": "Familiebåndet"}],
    "images": [{"url": "img", "width": 300}],
    "release_date": "2024-05-01",
}
ARTIST = {"uri": "spotify:artist:r1", "id": "r1", "name": "Familiebåndet", "images": []}
SHOW = {"uri": "spotify:show:h1", "id": "h1", "name": "Godnathistorier", "publisher": "DR", "images": []}
EPISODE = {
    "uri": "spotify:episode:e1",
    "name": "Afsnit 1",
    "release_date": "2026-11-01",
    "duration_ms": 600000,
    "images": [],
}


def _api(path: str) -> re.Pattern[str]:
    return re.compile(rf"^https://api\.spotify\.com/v1{path}(\?|$)")


@pytest.fixture
def spotify_entry() -> Generator[SimpleNamespace]:
    """A Spotify account in Home Assistant, with the integration's own OAuth session."""
    session = MagicMock(spec=config_entry_oauth2_flow.OAuth2Session)
    session.token = {"access_token": "token"}
    session.async_ensure_token_valid = AsyncMock()
    entry = SimpleNamespace(
        entry_id="sp_anna",
        title="Anna Hansen",
        domain="spotify",
        state=ConfigEntryState.LOADED,
        runtime_data=SimpleNamespace(session=session),
    )

    def get(self: Spotify, account: str) -> SimpleNamespace:
        if account != entry.entry_id:
            raise SpotifyError(translation_domain=DOMAIN, translation_key="spotify_missing")
        return entry

    with patch.object(Spotify, "entries", lambda self: [entry]), patch.object(Spotify, "_entry", get):
        yield entry


async def test_no_spotify(hass: HomeAssistant) -> None:
    sp = Spotify(hass)
    assert sp.entries() == []
    with pytest.raises(SpotifyError):
        sp._entry("sp_anna")


@pytest.fixture
def spotify_api(aioclient_mock: AiohttpClientMocker) -> AiohttpClientMocker:
    m = aioclient_mock
    m.get(_api("/me"), json={"id": "anna", "display_name": "Anna", "images": [{"url": "me.jpg", "width": 200}]})
    m.get(_api("/me/playlists"), json={"items": [MINE, THEIRS, None], "next": None, "total": 2})
    m.get(_api("/me/tracks"), json={"items": [{"track": TRACK2}], "next": None, "total": 1})
    m.get(_api("/me/albums"), json={"items": [{"album": ALBUM}], "next": "more", "total": 60})
    m.get(_api("/me/shows"), json={"items": [{"show": SHOW}], "next": None, "total": 1})
    m.get(
        _api("/me/following"),
        json={"artists": {"items": [ARTIST], "next": "more", "cursors": {"after": "r1"}, "total": 9}},
    )
    m.get(_api("/me/player/recently-played"), json={"items": [{"track": TRACK}, {"track": TRACK}, {"track": TRACK2}]})
    m.get(_api("/me/top/tracks"), json={"items": [TRACK], "next": None})
    m.get(_api("/me/top/artists"), json={"items": [ARTIST], "next": None})
    m.get(
        _api("/playlists/p1/items"),
        json={"items": [{"item": TRACK}, {"track": TRACK2}, {"item": None}], "next": None, "total": 2},
    )
    m.get(_api("/playlists/p1"), json=MINE)
    m.get(_api("/playlists/p2/items"), status=403)
    m.get(_api("/playlists/p2/tracks"), status=403)
    m.get(_api("/playlists/p2"), json=THEIRS)
    m.get(
        _api("/albums/a1/tracks"),
        json={"items": [{k: v for k, v in TRACK.items() if k != "album"}], "next": None, "total": 1},
    )
    m.get(_api("/albums/a1"), json=ALBUM)
    m.get(_api("/artists/r1/albums"), json={"items": [ALBUM], "next": None, "total": 1})
    m.get(_api("/artists/r1"), json=ARTIST)
    m.get(_api("/shows/h1/episodes"), json={"items": [EPISODE], "next": None, "total": 1})
    m.get(
        _api("/search"),
        json={
            "tracks": {"items": [TRACK, None]},
            "artists": {"items": [ARTIST]},
            "albums": {"items": [ALBUM]},
            "playlists": {"items": [THEIRS, None]},
            "shows": {"items": [SHOW]},
        },
    )
    return m


async def test_accounts_browse_and_search(
    hass: HomeAssistant,
    init_integration: MockConfigEntry,
    spotify_entry: SimpleNamespace,
    spotify_api: AiohttpClientMocker,
    hass_ws_client: WebSocketGenerator,
    hass_storage: dict[str, Any],
) -> None:
    client = await hass_ws_client(hass)
    msg = await _ws(client, 1, type="hverdagsro/spotify/accounts")
    assert msg["result"]["accounts"] == [{"id": "sp_anna", "title": "Anna Hansen", "name": "Anna", "image": "me.jpg"}]

    async def browse(n: int, kind: str, **extra: Any) -> dict[str, Any]:
        msg = await _ws(client, n, type="hverdagsro/spotify/browse", account="sp_anna", kind=kind, **extra)
        assert msg["success"], msg
        result: dict[str, Any] = msg["result"]
        return result

    pls = await browse(2, "playlists")
    assert [(p["name"], p["own"]) for p in pls["items"]] == [("Morgen", True), ("Hits", False)]
    assert [t["name"] for t in (await browse(3, "liked"))["items"]] == ["Regnvejr"]
    albums = await browse(4, "albums")
    assert albums["items"][0]["year"] == "2024"
    assert albums["next"] == 1
    assert (await browse(5, "shows"))["items"][0]["sub"] == "DR"
    artists = await browse(6, "artists")
    assert artists["cursor"] == "r1"
    assert artists["total"] == 9
    # Recently played without the same song twice.
    assert [t["uri"] for t in (await browse(7, "recent"))["items"]] == ["spotify:track:t1", "spotify:track:t2"]
    assert (await browse(8, "top_tracks"))["items"][0]["name"] == "Solskin"
    assert (await browse(9, "top_artists"))["items"][0]["kind"] == "artist"
    pl = await browse(10, "playlist", item="p1")
    assert (pl["title"], pl["play"], pl["own"]) == ("Morgen", "spotify:playlist:p1", True)
    assert [t["name"] for t in pl["items"]] == ["Solskin", "Regnvejr"]
    # Somebody else's playlist: shown and played, but Spotify does not share what is in it.
    other = await browse(11, "playlist", item="p2")
    assert other["locked"] is True
    assert other["play"] == "spotify:playlist:p2"
    album = await browse(12, "album", item="a1")
    assert (album["title"], album["items"][0]["image"]) == ("Hverdag", "img")
    assert (await browse(13, "artist", item="r1"))["items"][0]["kind"] == "album"
    show = await browse(14, "show", item="h1")
    assert show["items"][0]["kind"] == "episode"
    assert show["play"] == "spotify:show:h1"

    msg = await _ws(client, 15, type="hverdagsro/spotify/search", account="sp_anna", query="solskin")
    assert msg["success"], msg
    res = msg["result"]
    assert [t["uri"] for t in res["tracks"]] == ["spotify:track:t1", "spotify:track:t1"]
    assert res["artists"][0]["name"] == "Familiebåndet"
    assert res["albums"][0]["name"] == "Hverdag"
    assert res["playlists"][0]["name"] == "Hits"
    assert res["shows"][0]["name"] == "Godnathistorier"
    # Inside the own playlist (and not in somebody else's), found by the index.
    assert res["indexing"] is False
    assert [(t["name"], [x["name"] for x in t["in"]]) for t in res["library"]["tracks"]] == [("Solskin", ["Morgen"])]
    msg = await _ws(client, 16, type="hverdagsro/spotify/search", account="sp_anna", query="regnvejr")
    assert [x["name"] for x in msg["result"]["library"]["tracks"][0]["in"]] == ["Morgen", "Likede sange"]
    stored = hass_storage["hverdagsro.spotify.sp_anna"]["data"]
    assert stored["playlists"]["p1"]["s"] == "s1"
    assert "p2" not in stored["playlists"]


async def test_errors(
    hass: HomeAssistant,
    init_integration: MockConfigEntry,
    spotify_entry: SimpleNamespace,
    aioclient_mock: AiohttpClientMocker,
    hass_ws_client: WebSocketGenerator,
) -> None:
    client = await hass_ws_client(hass)
    msg = await _ws(client, 1, type="hverdagsro/spotify/browse", account="nope", kind="liked")
    assert msg["error"]["code"] == "spotify_missing"
    aioclient_mock.get(_api("/me"), json={"id": "anna"})
    aioclient_mock.get(_api("/me/tracks"), status=500)
    msg = await _ws(client, 2, type="hverdagsro/spotify/browse", account="sp_anna", kind="liked")
    assert msg["error"]["code"] == "spotify_error"
    msg = await _ws(client, 3, type="hverdagsro/spotify/browse", account="sp_anna", kind="playlist")
    assert msg["error"]["code"] == "spotify_error"


async def test_busy_and_small_pages(
    hass: HomeAssistant, spotify_entry: SimpleNamespace, aioclient_mock: AiohttpClientMocker
) -> None:
    sp = Spotify(hass)
    calls = {"n": 0}

    async def busy(method: str, url: Any, data: Any) -> AiohttpClientMockResponse:
        calls["n"] += 1
        if calls["n"] == 1:
            return AiohttpClientMockResponse(method, url, status=429, headers={"Retry-After": "0"})
        if "limit=50" in str(url):
            return AiohttpClientMockResponse(method, url, status=400)
        return AiohttpClientMockResponse(method, url, json={"items": [{"show": SHOW}], "next": None})

    aioclient_mock.get(_api("/me"), json={"id": "anna"})
    aioclient_mock.get(_api("/me/shows"), side_effect=busy)
    page = await sp.browse("sp_anna", "shows")
    assert page["items"][0]["name"] == "Godnathistorier"
    assert calls["n"] == 3
    aioclient_mock.clear_requests()
    aioclient_mock.get(_api("/me"), json={"id": "anna"})
    aioclient_mock.get(_api("/me/tracks"), status=429, headers={"Retry-After": "60"})
    with pytest.raises(SpotifyError):
        await sp.browse("sp_anna", "liked")
    # The account is still listed when Spotify does not answer.
    sp._me.clear()
    aioclient_mock.clear_requests()
    aioclient_mock.get(_api("/me"), exc=aiohttp.ClientError())
    assert (await sp.accounts())[0]["error"] is True
    assert spotify(hass) is spotify(hass)


# ------------------------------------------------------------------ music that goes on by itself


def test_track_id() -> None:
    assert track_id("x-sonos-spotify:spotify%3atrack%3aAb12?sid=9&flags=8232&sn=4") == "Ab12"
    assert track_id("spotify:track:Ab12") == "Ab12"
    assert track_id("x-rincon-mp3radio://radio") is None
    assert track_id(None) is None


async def test_music_goes_on(
    hass: HomeAssistant,
    init_integration: MockConfigEntry,
    spotify_entry: SimpleNamespace,
    spotify_api: AiohttpClientMocker,
    hass_ws_client: WebSocketGenerator,
) -> None:
    """A song, then the rest of its album and the artist's others, in the speaker's queue."""
    by = {"id": "r1", "name": "Familiebåndet"}
    nine = {
        "uri": "spotify:track:t9",
        "name": "Ni",
        "artists": [by],
        "album": {"id": "a9", "images": [{"url": "nine"}]},
    }
    spotify_api.get(_api("/tracks/t9"), json=nine)
    spotify_api.get(_api("/tracks/t404"), status=404)
    spotify_api.get(
        _api("/albums/a9/tracks"),
        json={"items": [{"uri": "spotify:track:t8"}, {"uri": "spotify:track:t9"}, {"uri": "spotify:track:t10"}]},
    )
    er.async_get(hass).async_get_or_create("media_player", "sonos", "rincon", suggested_object_id="stue")
    stue = "media_player.stue"
    hass.states.async_set(stue, "playing", {"supported_features": 2097152, "queue_position": 1})
    played = async_mock_service(hass, "media_player", "play_media")
    removed = async_mock_service(hass, "sonos", "remove_from_queue")

    async def get_queue(call: ServiceCall) -> ServiceResponse:
        ids = ("t9", "t10", "t1")
        return {stue: [{"media_content_id": f"x-sonos-spotify:spotify%3atrack%3a{i}?sid=9"} for i in ids]}

    hass.services.async_register("sonos", "get_queue", get_queue, supports_response=SupportsResponse.ONLY)
    client = await hass_ws_client(hass)
    base = {"account": "sp_anna", "entity_id": stue, "uri": "spotify:track:t9"}

    sp = spotify(hass)
    with patch.object(sp, "_get", wraps=sp._get) as get:

        async def answer(entry: Any, path: str, params: dict[str, Any] | None = None) -> dict[str, Any]:
            if path == "/search":
                return {"tracks": {"items": [{**TRACK, "artists": [by]}, {**TRACK2, "artists": [{"id": "other"}]}]}}
            return await Spotify._get(sp, entry, path, params)

        get.side_effect = answer
        msg = await _ws(client, 1, type="hverdagsro/music/play", **base)
        assert msg["success"], msg
        assert msg["result"] == {"follow": 2}
        await hass.async_block_till_done(wait_background_tasks=True)
    assert [(c.data["media_content_id"], c.data.get("enqueue")) for c in played] == [
        ("spotify://sp_anna/spotify:track:t9", None),
        ("spotify://sp_anna/spotify:track:t10", "add"),
        ("spotify://sp_anna/spotify:track:t1", "add"),
    ]
    msg = await _ws(client, 2, type="hverdagsro/music/follow", entity_id=stue)
    assert msg["result"] == {"ids": ["t10", "t1"], "busy": False}
    # Taken out again: from the end, and never the song that plays.
    msg = await _ws(client, 3, type="hverdagsro/music/stop", entity_id=stue)
    assert msg["result"] == {"removed": 2}
    assert [c.data["queue_position"] for c in removed] == [2, 1]

    played.clear()
    msg = await _ws(client, 4, type="hverdagsro/music/play", **base, mode="stop")
    assert msg["result"] == {"follow": 0}
    msg = await _ws(client, 5, type="hverdagsro/music/play", **base, rest=["spotify:track:t9", "spotify:track:t2"])
    assert msg["result"] == {"follow": 1}
    await hass.async_block_till_done(wait_background_tasks=True)
    assert len(played) == 3
    msg = await _ws(client, 6, type="hverdagsro/music/extend", **{**base, "uri": "spotify:track:t404"})
    assert msg["result"] == {"follow": 0}
    msg = await _ws(client, 7, type="hverdagsro/music/play", **{**base, "uri": "https://example.com"})
    assert not msg["success"]

    msg = await _ws(client, 8, type="hverdagsro/music/covers", ids=["t9", "t404"])
    assert msg["result"] == {"covers": {"t9": "nine"}}


async def test_music_somebody_puts_on_something_else(
    hass: HomeAssistant, init_integration: MockConfigEntry, hass_ws_client: WebSocketGenerator
) -> None:
    """The rest is not added to other music, and a speaker without a queue just plays the song."""
    er.async_get(hass).async_get_or_create("media_player", "sonos", "rincon", suggested_object_id="stue")
    stue = "media_player.stue"
    other = {"supported_features": 2097152, "media_content_id": "spotify:track:other"}
    hass.states.async_set(stue, "playing", other)
    played = async_mock_service(hass, "media_player", "play_media")
    client = await hass_ws_client(hass)
    base = {"account": "sp_anna", "uri": "spotify:track:t1", "rest": [f"spotify:track:x{n}" for n in range(9)]}
    msg = await _ws(client, 1, type="hverdagsro/music/play", entity_id=stue, **base)
    assert msg["result"] == {"follow": 9}
    await hass.async_block_till_done(wait_background_tasks=True)
    assert len(played) == 4
    hass.states.async_set("media_player.gammel", "playing", {"supported_features": 0})
    msg = await _ws(client, 2, type="hverdagsro/music/play", entity_id="media_player.gammel", **base)
    assert msg["result"] == {"follow": 0}
    msg = await _ws(client, 3, type="hverdagsro/music/stop", entity_id="media_player.gammel")
    assert msg["result"] == {"removed": 0}
