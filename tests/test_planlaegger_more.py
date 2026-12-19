"""Planlæggeren (0.69.0): more ops, what changed, batched messages, and the map look-ups (made-up answers)."""

from __future__ import annotations

from typing import Any
from unittest.mock import patch

from homeassistant.core import HomeAssistant
import pytest
from pytest_homeassistant_custom_component.common import MockConfigEntry
from pytest_homeassistant_custom_component.test_util.aiohttp import AiohttpClientMocker

from custom_components.hverdagsro import trips
from custom_components.hverdagsro.collab import _merge, apply_ops, describe, news_text
from custom_components.hverdagsro.validation import validate_plan

BASE: dict[str, Any] = {
    "id": "p1",
    "title": "Weekend",
    "days": [{"id": "d1", "name": "Lørdag"}, {"id": "d2", "name": "Søndag"}],
    "blocks": [
        {"id": "b1", "type": "list", "items": [{"id": "i1", "text": "Kage"}, {"id": "i2", "text": "Saft"}]},
        {"id": "b2", "type": "list", "day": "d1", "items": []},
        {"id": "b3", "type": "p", "text": "Hej"},
        {"id": "b4", "type": "drive", "drive": {"to": "Stranden"}},
    ],
}


def test_more_ops() -> None:
    plan = validate_plan(BASE)
    new = apply_ops(
        plan,
        [
            {"op": "block_move", "id": "b3", "after": "", "day": "d2"},
            {"op": "block_move", "id": "nope", "after": ""},
            {"op": "item_move", "block": "b1", "id": "i2", "to": "b2", "after": None},
            {"op": "item_move", "block": "b1", "id": "nope", "to": "b2"},
            {"op": "item_del", "block": "gone", "id": "i1"},
            {"op": "day", "day": {"id": "d1", "name": "Lørdag!"}},
            {"op": "plan", "set": {"owner": "anna", "shared": ["ida"], "color": "#1F9D74"}},
        ],
        can_share=True,
    )
    assert new["blocks"][0]["id"] == "b3" and new["blocks"][0]["day"] == "d2"
    assert [i["id"] for i in new["blocks"][2]["items"]] == ["i2"]
    assert new["days"][0]["name"] == "Lørdag!"
    assert new["owner"] == "anna" and new["shared"] == ["ida"]
    with pytest.raises(ValueError):
        apply_ops(plan, [{"op": "item", "block": "gone", "item": {"id": "x"}}], can_share=False)
    with pytest.raises(ValueError):
        apply_ops(plan, [{"op": "item_move", "block": "b1", "id": "i1", "to": "gone"}], can_share=False)


def test_product_shop() -> None:
    plan = validate_plan(
        {
            "id": "s",
            "title": "Indkøb",
            "blocks": [
                {
                    "id": "b",
                    "type": "shop",
                    "items": [
                        {
                            "id": "i",
                            "text": "Rødkål",
                            "product": {"id": 7, "name": "Rødkål", "store": "Butik B", "entry_id": "e1"},
                        }
                    ],
                }
            ],
        }
    )
    product = plan["blocks"][0]["items"][0]["product"]
    assert product["store"] == "Butik B" and product["entry"] == "e1"


def test_describe_more() -> None:
    old = validate_plan(BASE)
    new = apply_ops(
        old,
        [
            {"op": "plan", "set": {"title": "Ferie"}},
            {"op": "block", "block": {"id": "b3", "text": "Hej igen"}},
            {"op": "block", "block": {"id": "b4", "drive": {**old["blocks"][3]["drive"], "to": "Skoven"}}},
            {"op": "block", "block": {"id": "b5", "type": "shop"}},
            {"op": "day", "day": {"id": "d3", "name": "Mandag"}},
            {"op": "day", "day": {"id": "d2", "name": "Søndag", "date": "2027-01-03"}},
            {"op": "item", "block": "b1", "item": {"id": "i1", "text": "Kage", "who": ["ida"]}},
        ],
        can_share=False,
    )
    ch = describe(old, new)
    other = set(ch["other"].values())
    assert "omdøbte planen til »Ferie«" in other and "rettede teksten" in other and "ændrede kørslen" in other
    assert "tilføjede dagen Mandag" in other and "ændrede Søndag" in other
    assert ch["edited"] == {"i1": "Kage"}
    # gathered: ticked and unticked again is nothing; added and removed again is nothing
    into: dict[str, dict[str, str]] = {"added": {"a": "Is"}, "ticked": {"t": "Kage"}}
    _merge(into, {"unticked": {"t": "Kage"}, "removed": {"a": "Is"}, "edited": {"e": "Saft"}})
    assert into["ticked"] == {} and into["added"] == {} and into["edited"] == {"e": "Saft"}
    many = {key: {} for key in ("removed", "ticked", "unticked", "edited")} | {
        "added": {str(n): f"Ting {n}" for n in range(9)},
        "other": {"x": "rettede teksten", "y": "ændrede kørslen"},
    }
    text = news_text("Ida", many)
    assert text.startswith("Ida tilføjede") and "og 6 til" in text


async def test_batched_messages(hass: HomeAssistant, init_integration: MockConfigEntry) -> None:
    family = init_integration.runtime_data
    hub = family.hub

    sent: list[tuple[str, str, str]] = []
    with (
        patch.object(family.notifier, "wants", return_value=True),
        patch.object(family.notifier, "send", side_effect=lambda m, t, x, k="": sent.append((m["id"], t, x))),
        patch.object(family, "member_for_user", side_effect=lambda u: family.member("ida" if u is None else "anna")),
    ):
        await hub.async_create(None, {"id": "own", "title": "Ferie", "owner": "ida", "shared": ["anna"]}, "c1")
        assert sent and sent[-1][0] == "anna" and "delte planen" in sent[-1][2]
        sent.clear()
        ops = [{"op": "block", "block": {"id": "b", "type": "list", "items": [{"id": "i", "text": "Is"}]}}]
        await hub.async_ops(None, "own", ops, "c1")
        await hub.async_ops(None, "own", [{"op": "item", "block": "b", "item": {"id": "j", "text": "Saft"}}], "c1")
        key = ("own", "anna")
        assert key in hub._news and not sent  # gathered, not sent at once
        hub._flush(key)
        assert len(sent) == 1 and sent[0][:2] == ("anna", "»Ferie«") and "tilføjede is og saft" in sent[0][2]
        # Anna has the plan open: nothing is sent to her
        sent.clear()
        hub.presence["c9"] = {"member": "anna", "plan": "own", "line": ""}
        await hub.async_ops(None, "own", [{"op": "item", "block": "b", "item": {"id": "i", "done": True}}], "c1")
        hub._flush(key)
        assert sent == []
        hub.presence.clear()
        await hub.async_ops(None, "own", [{"op": "plan", "set": {"title": "Ferien"}}], "c1")
        hub.async_stop()
        assert key not in hub._news
    hub._flush(("own", "nobody"))  # nothing gathered: nothing happens


async def test_places_and_route(
    hass: HomeAssistant, init_integration: MockConfigEntry, aioclient_mock: AiohttpClientMocker
) -> None:
    hass.config.latitude, hass.config.longitude = 55.5, 9.5
    aioclient_mock.get(
        trips.PHOTON,
        json={
            "features": [
                {"properties": {"name": "Stranden", "city": "Byen"}, "geometry": {"coordinates": [9.6, 55.6]}},
                {"properties": {"name": "Stranden", "city": "Byen"}, "geometry": {"coordinates": [9.6, 55.6]}},
                {
                    "properties": {"street": "Vejen", "housenumber": "2", "city": "Byen"},
                    "geometry": {"coordinates": [9.7, 55.7]},
                },
                {"properties": {}, "geometry": {"coordinates": [9.7, 55.7]}},
                {"properties": {"name": "Uden sted"}, "geometry": {}},
            ]
        },
    )
    found = await trips.places(hass, "Stra")
    assert [f["name"] for f in found] == ["Stranden", "Vejen 2"]
    assert found[0]["sub"] == "Byen" and found[0]["km"] > 0
    line = [[9.5 + n * 0.01, 55.5 + n * 0.01] for n in range(30)]
    aioclient_mock.get(
        "https://router.project-osrm.org/route/v1/driving/9.5,55.5;9.8,55.8",
        json={"routes": [{"distance": 42000, "duration": 2700, "geometry": {"coordinates": line}}]},
    )
    aioclient_mock.post(
        trips.OVERPASS,
        json={
            "elements": [
                {
                    "lat": 55.6,
                    "lon": 9.6,
                    "tags": {"name": "Ladepark", "operator": "Lad", "socket:type2_combo:output": "150 kW"},
                },
                {"lat": 55.6001, "lon": 9.6001, "tags": {"name": "Ladepark 2", "socket:type2_combo:output": "300 kW"}},
                {"lat": 55.7, "lon": 9.7, "tags": {"name": "Langsom", "socket:type2:output": "11 kW"}},
                {"lat": 55.75, "lon": 9.75, "tags": {"socket:chademo": "1"}},
            ]
        },
    )
    way = await trips.find_route(hass, "Stranden", (55.8, 9.8))
    assert way["to"] == "Stranden" and way["km"] == 42.0 and way["minutes"] == 45
    names = [c["name"] for c in way["chargers"]]
    assert names[0] == "Ladepark 2" and "Langsom" not in names and len(names) == 2


async def test_map_errors(
    hass: HomeAssistant, init_integration: MockConfigEntry, aioclient_mock: AiohttpClientMocker
) -> None:
    aioclient_mock.get(trips.PHOTON, status=500)
    with pytest.raises(trips.TripError):
        await trips.places(hass, "x")
    aioclient_mock.get(trips.NOMINATIM, json=[])
    with pytest.raises(trips.TripError):
        await trips.geocode(hass, "Ingensteds")
    aioclient_mock.clear_requests()
    aioclient_mock.get(trips.NOMINATIM, json=[{"lat": "55.8", "lon": "9.8", "display_name": "Skoven, Byen"}])
    assert await trips.geocode(hass, "Skoven") == (55.8, 9.8, "Skoven")
    aioclient_mock.get("https://router.project-osrm.org/route/v1/driving/9.5,55.5;9.8,55.8", json={"routes": []})
    with pytest.raises(trips.TripError):
        await trips.route(hass, (55.5, 9.5), (55.8, 9.8))


async def test_route_from_via_and_servers(
    hass: HomeAssistant, init_integration: MockConfigEntry, aioclient_mock: AiohttpClientMocker
) -> None:
    """0.71.0: another start, a stop on the way (and the way back found too), a busy Overpass server skipped."""
    hass.config.latitude, hass.config.longitude = 55.5, 9.5
    out_line = [[9.0 + n * 0.02, 56.0 + n * 0.01] for n in range(40)]
    aioclient_mock.get(
        "https://router.project-osrm.org/route/v1/driving/9.0,56.0;9.4,56.2;9.8,56.4",
        json={
            "routes": [
                {
                    "distance": 90000,
                    "duration": 4800,
                    "geometry": {"coordinates": out_line},
                    "legs": [{"distance": 40000, "duration": 2000}, {"distance": 50000, "duration": 2800}],
                }
            ]
        },
    )
    aioclient_mock.get(
        "https://router.project-osrm.org/route/v1/driving/9.8,56.4;9.0,56.0",
        json={"routes": [{"distance": 85000, "duration": 4500, "geometry": {"coordinates": list(reversed(out_line))}}]},
    )
    aioclient_mock.post(trips.OVERPASS, exc=TimeoutError())
    aioclient_mock.post(
        trips.OVERPASS_ALL[1],
        json={
            "elements": [
                {"lat": 56.1, "lon": 9.2, "tags": {"name": "Ladepark", "socket:type2_combo:output": "150 kW"}},
                {"lat": 57.5, "lon": 11.0, "tags": {"name": "Langt væk", "socket:type2_combo": "2"}},
            ]
        },
    )
    way = await trips.find_route(
        hass,
        "Målet",
        (56.4, 9.8),
        {"name": "Sommerhuset", "lat": 56.0, "lon": 9.0},
        [{"name": "Mormor", "lat": 56.2, "lon": 9.4}],
    )
    assert way["from"] == "Sommerhuset" and way["km"] == 90.0 and not way["nochg"]
    assert way["legs"] == [{"name": "Mormor", "km": 40.0, "minutes": 33}]
    assert [c["name"] for c in way["chargers"]] == ["Ladepark"]
    assert way["back"]["km"] == 85.0 and [c["name"] for c in way["back"]["chargers"]] == ["Ladepark"]

    # no Overpass server answers: the route comes without chargers, and says so
    aioclient_mock.clear_requests()
    line = [[9.5 + n * 0.01, 55.5 + n * 0.01] for n in range(30)]
    aioclient_mock.get(
        "https://router.project-osrm.org/route/v1/driving/9.5,55.5;9.8,55.8",
        json={"routes": [{"distance": 42000, "duration": 2700, "geometry": {"coordinates": line}}]},
    )
    page = '<html><body><p><strong style="color:#FF0000">Error</strong>: runtime error: too <em>busy</em></p></body></html>'
    for url in trips.OVERPASS_ALL:
        aioclient_mock.post(url, status=504, text="At capacity")
        aioclient_mock.get(url, text=page)
    with patch.object(trips, "RETRY_S", 0):
        way = await trips.find_route(hass, "Stranden", (55.8, 9.8))
    assert way["chargers"] == [] and way["nochg"] and "back" not in way and "legs" not in way
    assert trips._why(page) == "runtime error: too busy" and trips._why("x" * 400) == "x" * 300
