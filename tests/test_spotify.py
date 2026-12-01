"""Spotify on Musik: what is read from Spotify's answers, and the search inside the account's own playlists."""

from __future__ import annotations

from unittest.mock import MagicMock

from custom_components.hverdagsro.spotify import Spotify, _fold, _playlist, _track
from custom_components.hverdagsro.validation import validate_section


def test_fold_keeps_danish_letters() -> None:
    assert _fold("Beyoncé") == "beyonce"
    assert _fold("Søren Ærø Å") == "søren ærø å"


def test_track_from_old_and_new_playlist_items() -> None:
    track = {"uri": "spotify:track:1", "name": "Solskin", "artists": [{"name": "A"}, {"name": "B"}], "album": {"name": "X", "images": [{"url": "big", "width": 640}, {"url": "mid", "width": 300}, {"url": "small", "width": 64}]}, "duration_ms": 1000}
    assert _track(track) == {"kind": "track", "uri": "spotify:track:1", "name": "Solskin", "sub": "A, B", "album": "X", "image": "mid", "ms": 1000}
    assert _track({"uri": "spotify:local:x", "is_local": True}) is None
    assert _track(None) is None


def test_playlist_owner_and_count() -> None:
    p = {"uri": "spotify:playlist:p", "id": "p", "name": "Bil", "owner": {"id": "me", "display_name": "Anna"}, "items": {"total": 12}, "images": []}
    assert _playlist(p, "me") == {"kind": "playlist", "uri": "spotify:playlist:p", "id": "p", "name": "Bil", "sub": "Anna", "image": None, "count": 12, "own": True}
    # Before February 2026 the count was under "tracks".
    assert _playlist({**p, "items": None, "tracks": {"total": 3}, "owner": {"id": "other"}}, "me")["count"] == 3


def test_search_inside_own_playlists() -> None:
    sp = Spotify(MagicMock())
    sp._index["acc"] = {
        "playlists": {
            "p1": {"n": "Morgen", "t": [["Solskin", "Familiebåndet", "spotify:track:1", "Hverdag", None, 1000], ["Regn", "Nogen", "spotify:track:2", "", None, 0]]},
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
    assert validate_section("settings", {"music_sources": {"media-source://camera": True}})["music_sources"] == {"media-source://camera": True}
