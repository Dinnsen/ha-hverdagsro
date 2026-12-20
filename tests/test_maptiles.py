"""The route map's tiles through Home Assistant (0.72.0): OpenStreetMap asked once, then the cache."""

from __future__ import annotations

from homeassistant.core import HomeAssistant
from pytest_homeassistant_custom_component.common import MockConfigEntry
from pytest_homeassistant_custom_component.test_util.aiohttp import AiohttpClientMocker
from pytest_homeassistant_custom_component.typing import ClientSessionGenerator

from custom_components.hverdagsro import maptiles

PNG = b"\x89PNG\r\n\x1a\n" + b"\x00" * 64


def test_valid() -> None:
    assert maptiles.valid("13", "4300", "2500") == (13, 4300, 2500)
    assert maptiles.valid("3", "8", "0") is None  # x outside the zoom
    assert maptiles.valid("19", "0", "0") is None  # too close
    assert maptiles.valid("a", "0", "0") is None
    assert maptiles.valid("1", "-1", "0") is None


async def test_tile_view(
    hass: HomeAssistant,
    init_integration: MockConfigEntry,
    hass_client: ClientSessionGenerator,
    aioclient_mock: AiohttpClientMocker,
) -> None:
    aioclient_mock.get("https://tile.openstreetmap.org/5/17/10.png", content=PNG)
    aioclient_mock.get("https://tile.openstreetmap.org/5/17/11.png", content=b"<html>error</html>")
    client = await hass_client()
    resp = await client.get("/api/hverdagsro/planner/tile/5/17/10")
    assert resp.status == 200 and (await resp.read()) == PNG
    assert resp.headers["Content-Type"] == "image/png"
    # the second time from the cache: OpenStreetMap is asked once
    resp = await client.get("/api/hverdagsro/planner/tile/5/17/10")
    assert resp.status == 200
    assert aioclient_mock.call_count == 1
    # the request carries Hverdagsro's own User-Agent, as OpenStreetMap's tile policy asks
    assert "Hverdagsro" in aioclient_mock.mock_calls[0][3]["User-Agent"]
    # not a picture: no tile, and nothing kept
    resp = await client.get("/api/hverdagsro/planner/tile/5/17/11")
    assert resp.status == 502
    # not a tile
    resp = await client.get("/api/hverdagsro/planner/tile/5/99/10")
    assert resp.status == 404
    assert (maptiles.tile_dir(hass) / "5-17-10.png").exists()
    assert not (maptiles.tile_dir(hass) / "5-17-11.png").exists()
    await hass.async_add_executor_job(maptiles.remove_all, hass)
    assert not maptiles.tile_dir(hass).exists()


async def test_tile_needs_sign_in(hass: HomeAssistant, init_integration: MockConfigEntry, hass_client_no_auth) -> None:
    client = await hass_client_no_auth()
    resp = await client.get("/api/hverdagsro/planner/tile/5/17/10")
    assert resp.status == 401
