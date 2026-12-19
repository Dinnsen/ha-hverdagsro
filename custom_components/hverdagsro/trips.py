"""Kørsel in Planlæggeren (0.68.0): the route to a place, and where an electric car should stop to charge.

The place is found with OpenStreetMap's Nominatim, the route with OSRM and the fast chargers along it with the
Overpass API (all OpenStreetMap data, no key). Only the place the family typed and the home's position are sent, and
only when a parent asks for the route. Nothing is logged at info level.

plan_stops() is pure: given the route's length, the chargers along it (by km from the start) and the car, it picks the
stops so the car arrives with a reserve, charging at fast chargers to at most 80 %.
"""

from __future__ import annotations

import asyncio
from dataclasses import dataclass
import itertools
import json
import logging
import math
import re
from typing import Any

import aiohttp
from homeassistant.core import HomeAssistant
from homeassistant.helpers.aiohttp_client import async_get_clientsession

_LOGGER = logging.getLogger(__name__)

NOMINATIM = "https://nominatim.openstreetmap.org/search"
OSRM = "https://router.project-osrm.org/route/v1/driving/{a};{b}"
OSRM_MANY = "https://router.project-osrm.org/route/v1/driving/{points}"
OVERPASS = "https://overpass-api.de/api/interpreter"
# The public Overpass servers are often busy: the others are asked when one does not answer in time.
OVERPASS_ALL = (
    OVERPASS,
    "https://maps.mail.ru/osm/tools/overpass/api/interpreter",
    "https://overpass.private.coffee/api/interpreter",
    "https://overpass.kumi.systems/api/interpreter",
)
CHARGER_TIMEOUT = aiohttp.ClientTimeout(total=22)
# The route is cut into pieces this long for the charger search (one small box each, which Overpass answers fast).
PIECE_KM = 40.0
RETRY_S = 3.0
# Photon (OpenStreetMap data) is made for search while typing; Nominatim is not to be used that way.
PHOTON = "https://photon.komoot.io/api/"
PLACES_TIMEOUT = aiohttp.ClientTimeout(total=8)
TIMEOUT = aiohttp.ClientTimeout(total=30)
# Chargers within this distance of the route count, and the route is sampled this often for the search.
NEAR_M = 2500
SAMPLE_KM = 8.0
MAX_SAMPLES = 90
# The battery is never planned below the reserve, and fast charging stops at 80 % (it gets slow above).
RESERVE = 12.0
CHARGE_TO = 80.0
MIN_FAST_KW = 50.0


class TripError(Exception):
    """A route could not be found (the reason is a short Danish text for the panel)."""


@dataclass
class Charger:
    name: str
    operator: str
    km: float
    kw: float
    lat: float
    lon: float


def _headers() -> dict[str, str]:
    return {"User-Agent": "Hverdagsro (+https://github.com/Dinnsen/ha-hverdagsro)", "Accept-Language": "da,en"}


async def geocode(hass: HomeAssistant, place: str) -> tuple[float, float, str]:
    session = async_get_clientsession(hass)
    params = {"q": place, "format": "jsonv2", "limit": "1"}
    country = (hass.config.country or "").lower()
    if country:
        params["countrycodes"] = country
    try:
        async with session.get(NOMINATIM, params=params, headers=_headers(), timeout=TIMEOUT) as resp:
            resp.raise_for_status()
            found = await resp.json()
        if not found and country:
            params.pop("countrycodes")
            async with session.get(NOMINATIM, params=params, headers=_headers(), timeout=TIMEOUT) as resp:
                resp.raise_for_status()
                found = await resp.json()
    except (aiohttp.ClientError, TimeoutError) as err:
        _LOGGER.debug("Place search failed: %s", err)
        raise TripError("Kortet kunne ikke nås lige nu") from err
    if not found:
        raise TripError("Stedet blev ikke fundet")
    first = found[0]
    label = str(first.get("display_name") or place).split(",")[0].strip()
    return float(first["lat"]), float(first["lon"]), label


async def route(hass: HomeAssistant, start: tuple[float, float], end: tuple[float, float]) -> dict[str, Any]:
    return await route_via(hass, [start, end])


async def route_via(hass: HomeAssistant, points: list[tuple[float, float]]) -> dict[str, Any]:
    """The route through the points in order (start, stops on the way, end); legs: km and minutes of each part."""
    session = async_get_clientsession(hass)
    if len(points) == 2:
        url = OSRM.format(a=f"{points[0][1]},{points[0][0]}", b=f"{points[1][1]},{points[1][0]}")
    else:
        url = OSRM_MANY.format(points=";".join(f"{p[1]},{p[0]}" for p in points))
    try:
        async with session.get(
            url, params={"overview": "full", "geometries": "geojson"}, headers=_headers(), timeout=TIMEOUT
        ) as resp:
            resp.raise_for_status()
            data = await resp.json()
    except (aiohttp.ClientError, TimeoutError) as err:
        _LOGGER.debug("Route failed: %s", err)
        raise TripError("Ruten kunne ikke findes lige nu") from err
    routes = data.get("routes") or []
    if not routes:
        raise TripError("Der er ingen vej dertil")
    best = routes[0]
    line = [(float(p[1]), float(p[0])) for p in best["geometry"]["coordinates"]]
    legs = [
        {"km": float(leg.get("distance", 0)) / 1000, "minutes": float(leg.get("duration", 0)) / 60}
        for leg in best.get("legs") or []
    ]
    return {"km": float(best["distance"]) / 1000, "minutes": float(best["duration"]) / 60, "line": line, "legs": legs}


def _haversine(a: tuple[float, float], b: tuple[float, float]) -> float:
    lat1, lon1, lat2, lon2 = map(math.radians, (a[0], a[1], b[0], b[1]))
    h = math.sin((lat2 - lat1) / 2) ** 2 + math.cos(lat1) * math.cos(lat2) * math.sin((lon2 - lon1) / 2) ** 2
    return 6371.0 * 2 * math.asin(math.sqrt(min(1.0, h)))


def along(line: list[tuple[float, float]]) -> list[float]:
    """The km from the start of each point of the line."""
    out: list[float] = [0.0]
    total = 0.0
    for a, b in itertools.pairwise(line):
        total += _haversine(a, b)
        out.append(total)
    return out


def sample(
    line: list[tuple[float, float]], every_km: float = SAMPLE_KM, most: int = MAX_SAMPLES
) -> list[tuple[float, float]]:
    kms = along(line)
    if not kms:
        return []
    step = max(every_km, kms[-1] / most)
    out: list[tuple[float, float]] = []
    nxt = 0.0
    for point, km in zip(line, kms, strict=False):
        if km >= nxt:
            out.append(point)
            nxt = km + step
    if out[-1] != line[-1]:
        out.append(line[-1])
    return out


def thin(line: list[tuple[float, float]], most: int = 120) -> list[list[float]]:
    """The line kept small for the panel's drawing: [lon, lat] pairs."""
    if len(line) <= most:
        keep = line
    else:
        step = (len(line) - 1) / (most - 1)
        keep = [line[round(i * step)] for i in range(most)]
    return [[round(p[1], 5), round(p[0], 5)] for p in keep]


_KW = re.compile(r"(\d+(?:[.,]\d+)?)\s*(kw|w)?", re.I)


def _kw(tags: dict[str, str]) -> float:
    best = 0.0
    for key, value in tags.items():
        if not (key.endswith(":output") or key in ("charging_station:output", "maxpower")):
            continue
        for match in _KW.finditer(str(value)):
            number = float(match.group(1).replace(",", "."))
            if (match.group(2) or "").lower() == "w" or number > 1000:
                number /= 1000
            best = max(best, number)
    return best


def _fast(tags: dict[str, str], kw: float) -> bool:
    dc = any(k.startswith(("socket:type2_combo", "socket:chademo", "socket:tesla_supercharger")) for k in tags)
    return kw >= MIN_FAST_KW or (dc and kw == 0)


def _boxes(line: list[tuple[float, float]]) -> list[tuple[float, float, float, float]]:
    """Small boxes (south, west, north, east) along the line, each widened by NEAR_M."""
    kms = along(line)
    out: list[tuple[float, float, float, float]] = []
    piece: list[tuple[float, float]] = []
    start = 0.0
    for point, km in zip(line, kms, strict=False):
        piece.append(point)
        if km - start >= PIECE_KM:
            out.append(_box(piece))
            piece, start = [point], km
    if len(piece) > 1 or not out:
        out.append(_box(piece))
    return out


def _box(points: list[tuple[float, float]]) -> tuple[float, float, float, float]:
    lat_pad = NEAR_M / 111_000
    mid = sum(p[0] for p in points) / len(points)
    lon_pad = lat_pad / max(0.2, math.cos(math.radians(mid)))
    return (
        min(p[0] for p in points) - lat_pad,
        min(p[1] for p in points) - lon_pad,
        max(p[0] for p in points) + lat_pad,
        max(p[1] for p in points) + lon_pad,
    )


class ChargersUnavailable(Exception):
    """No Overpass server answered: the route is shown without chargers, and the panel says so."""


async def fetch_chargers(hass: HomeAssistant, lines: list[list[tuple[float, float]]]) -> list[dict[str, Any]]:
    """The fast chargers in small boxes along the lines (one question for all of them)."""
    boxes = [box for line in lines if len(line) > 1 for box in _boxes(line)]
    if not boxes:
        return []
    # Only the tag Overpass has an index for: the fast ones are picked out here (a key filter made it slow).
    parts = "".join(f'node["amenity"="charging_station"]({s:.4f},{w:.4f},{n:.4f},{e:.4f});' for s, w, n, e in boxes)
    query = f"[out:json][timeout:20];({parts});out body 3000;"
    session = async_get_clientsession(hass)
    tries = [(url, method) for url in OVERPASS_ALL for method in ("post", "get")]
    # the main server, when it is full, gets one more try after a short wait
    tries.insert(2, (OVERPASS, "wait"))
    skip: set[str] = set()
    for url, method in tries:
        if url in skip:
            continue
        if method == "wait":
            await asyncio.sleep(RETRY_S)
            method = "post"
        try:
            if method == "post":
                req = session.post(url, data={"data": query}, headers=_headers(), timeout=CHARGER_TIMEOUT)
            else:
                req = session.get(url, params={"data": query}, headers=_headers(), timeout=CHARGER_TIMEOUT)
            async with req as resp:
                body = await resp.text()
                if resp.status != 200:
                    _LOGGER.debug("Charger search at %s (%s): %s %s", url, method, resp.status, _why(body))
                    continue
            try:
                data = json.loads(body)
            except ValueError:
                _LOGGER.debug("Charger search at %s (%s) gave no JSON: %s", url, method, _why(body))
                continue
        except (aiohttp.ClientError, TimeoutError) as err:
            _LOGGER.debug("Charger search at %s (%s) failed: %r", url, method, err)
            skip.add(url)  # this server does not answer: the next one
            continue
        return [e for e in data.get("elements") or [] if "lat" in e and "lon" in e]
    raise ChargersUnavailable


_ERR = re.compile(r"<strong[^>]*>\s*Error\s*</strong>\s*:?\s*(.*?)</p>", re.S | re.I)


def _why(body: str) -> str:
    """What an Overpass server said when it did not answer: its error line, or the start of the text."""
    found = _ERR.search(body or "")
    text = re.sub(r"<[^>]+>", "", found.group(1)) if found else (body or "")
    return " ".join(text.split())[:300]


def chargers_along(line: list[tuple[float, float]], found: list[dict[str, Any]]) -> list[Charger]:
    """Of the chargers found, the fast ones near this line, each with its km from the line's start."""
    if len(line) < 2:
        return []
    kms = along(line)
    stride = max(1, len(line) // 400)
    idx = list(range(0, len(line), stride))
    near_km = NEAR_M / 1000
    out: list[Charger] = []
    for node in found:
        tags = {str(k): str(v) for k, v in (node.get("tags") or {}).items()}
        kw = _kw(tags)
        if not _fast(tags, kw):
            continue
        pos = (float(node["lat"]), float(node["lon"]))
        near = min(idx, key=lambda i: _haversine(pos, line[i]))
        if _haversine(pos, line[near]) > near_km * 1.6:
            continue
        out.append(
            Charger(
                name=tags.get("name") or tags.get("operator") or tags.get("brand") or "Lader",
                operator=tags.get("operator") or tags.get("brand") or tags.get("network") or "",
                km=round(kms[near], 1),
                kw=round(kw or 50.0),
                lat=pos[0],
                lon=pos[1],
            )
        )
    out.sort(key=lambda c: c.km)
    # One per place: the most powerful of those within 300 m of each other.
    kept: list[Charger] = []
    for charger in out:
        same = next((k for k in kept if _haversine((k.lat, k.lon), (charger.lat, charger.lon)) < 0.3), None)
        if same is None:
            kept.append(charger)
        elif charger.kw > same.kw:
            kept[kept.index(same)] = charger
    return kept[:60]


def plan_stops(
    km_total: float,
    found: list[dict[str, Any]],
    capacity: float,
    soc: float,
    use_per_100: float,
    car_kw: float = 150.0,
    reserve: float = RESERVE,
    charge_to: float = CHARGE_TO,
) -> dict[str, Any]:
    """Where to stop and charge, so the car gets there with the reserve left.

    found: the chargers along the route, {name, operator, km, kw}. Returns {"stops": [...], "arrive": % at the end,
    "ok": False if a stretch has no charger in reach}. Each stop: name, operator, km, kw, arrive (%), to (%), minutes.
    """
    capacity = max(10.0, float(capacity))
    use = max(5.0, float(use_per_100))
    pct_per_km = use / capacity  # % of the battery per km (use is kWh per 100 km)
    pos, level, ok = 0.0, float(soc), True
    stops: list[dict[str, Any]] = []
    chargers_left = sorted((c for c in found if 0 < float(c["km"]) < km_total), key=lambda c: float(c["km"]))
    for _ in range(8):
        need = (km_total - pos) * pct_per_km
        if level - need >= reserve:
            break
        reach = pos + max(0.0, level - reserve) / pct_per_km
        in_reach = [c for c in chargers_left if pos < float(c["km"]) <= reach]
        if not in_reach:
            ok = False
            break
        # The last 60 km before the car must stop, the fastest charger there (later rather than sooner).
        late = [c for c in in_reach if float(c["km"]) >= reach - 60] or in_reach
        pick = max(late, key=lambda c: (min(float(c["kw"]), car_kw), float(c["km"])))
        km = float(pick["km"])
        arrive = level - (km - pos) * pct_per_km
        rest = (km_total - km) * pct_per_km
        to = min(charge_to, max(arrive + 10, reserve + rest + 3))
        power = max(20.0, min(float(pick["kw"]), car_kw)) * 0.8  # the curve: about 80 % of the peak on average
        minutes = math.ceil((to - arrive) / 100 * capacity / power * 60)
        stops.append(
            {
                "name": pick["name"],
                "operator": pick.get("operator", ""),
                "km": round(km, 1),
                "kw": round(float(pick["kw"])),
                "arrive": round(arrive),
                "to": round(to),
                "minutes": int(max(5, minutes)),
            }
        )
        pos, level = km, to
        chargers_left = [c for c in chargers_left if float(c["km"]) > km]
    arrive_end = level - (km_total - pos) * pct_per_km
    return {"stops": stops, "arrive": round(arrive_end), "ok": ok and arrive_end >= reserve - 0.5}


async def places(hass: HomeAssistant, query: str) -> list[dict[str, Any]]:
    """Places for what is typed so far (Hvorhen?), nearest home first among equals."""
    home = (float(hass.config.latitude), float(hass.config.longitude))
    session = async_get_clientsession(hass)
    params = {"q": query, "limit": "7", "lat": f"{home[0]:.3f}", "lon": f"{home[1]:.3f}"}
    try:
        async with session.get(PHOTON, params=params, headers=_headers(), timeout=PLACES_TIMEOUT) as resp:
            resp.raise_for_status()
            data = await resp.json()
    except (aiohttp.ClientError, TimeoutError, ValueError) as err:
        _LOGGER.debug("Place search while typing failed: %s", err)
        raise TripError("Kortet kunne ikke nås lige nu") from err
    out: list[dict[str, Any]] = []
    seen: set[str] = set()
    for feature in data.get("features") or []:
        props = feature.get("properties") or {}
        coords = (feature.get("geometry") or {}).get("coordinates") or []
        if len(coords) != 2:
            continue
        street = " ".join(str(props[k]) for k in ("street", "housenumber") if props.get(k))
        name = str(props.get("name") or street or props.get("city") or "").strip()
        if not name:
            continue
        town = str(props.get("city") or props.get("town") or props.get("village") or props.get("county") or "")
        sub = ", ".join(x for x in (street if street != name else "", town if town != name else "") if x)
        key = f"{name}|{sub}"
        if key in seen:
            continue
        seen.add(key)
        lat, lon = float(coords[1]), float(coords[0])
        out.append(
            {
                "name": name[:120],
                "sub": sub[:120],
                "lat": round(lat, 5),
                "lon": round(lon, 5),
                "km": round(_haversine(home, (lat, lon))),
            }
        )
    return out[:6]


async def find_route(
    hass: HomeAssistant,
    place: str,
    dest: tuple[float, float] | None = None,
    start: dict[str, Any] | None = None,
    via: list[dict[str, Any]] | None = None,
) -> dict[str, Any]:
    """The route from home (or start) through the stops (via) to the place (or the point picked among the places),
    with the fast chargers along it. With stops on the way, the way back is found too (straight back to the start)."""
    origin = (
        (float(start["lat"]), float(start["lon"]))
        if start
        else (float(hass.config.latitude), float(hass.config.longitude))
    )
    if dest is not None:
        lat, lon, label = dest[0], dest[1], place
    else:
        lat, lon, label = await geocode(hass, place)
    stops = [(float(v["lat"]), float(v["lon"])) for v in via or []]
    way = await route_via(hass, [origin, *stops, (lat, lon)])
    back = await route_via(hass, [(lat, lon), origin]) if stops else None
    lines = [way["line"], *([back["line"]] if back else [])]
    nochg = False
    try:
        found = await fetch_chargers(hass, lines)
    except ChargersUnavailable:
        found, nochg = [], True
    except Exception:  # the route is worth having without chargers
        _LOGGER.debug("No chargers for the route", exc_info=True)
        found, nochg = [], True
    await asyncio.sleep(0)
    out: dict[str, Any] = {
        "to": label,
        "km": round(way["km"], 1),
        "minutes": round(way["minutes"]),
        "line": thin(way["line"]),
        "chargers": [c.__dict__ for c in chargers_along(way["line"], found)],
        "nochg": nochg,
    }
    if start:
        out["from"] = str(start.get("name") or "")[:200]
    if stops:
        km = minutes = 0.0
        legs = []
        for v, leg in zip(via or [], way.get("legs") or [], strict=False):
            km += leg["km"]
            minutes += leg["minutes"]
            legs.append({"name": str(v.get("name") or "")[:120], "km": round(km, 1), "minutes": round(minutes)})
        out["legs"] = legs
    if back:
        out["back"] = {
            "km": round(back["km"], 1),
            "minutes": round(back["minutes"]),
            "chargers": [c.__dict__ for c in chargers_along(back["line"], found)],
        }
    return out
