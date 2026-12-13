"""The icons of a TV's apps (Musik > Udforsk)."""

from __future__ import annotations

from typing import Any

from homeassistant.core import HomeAssistant
from pytest_homeassistant_custom_component.common import MockConfigEntry
from pytest_homeassistant_custom_component.test_util.aiohttp import AiohttpClientMocker, AiohttpClientMockResponse
from pytest_homeassistant_custom_component.typing import WebSocketGenerator

from custom_components.hverdagsro.appicons import LOOKUP, app_icons

from .test_websocket import _ws

ART = "https://is1-ssl.mzstatic.com/image/thumb/x/512x512bb.jpg"


async def test_app_icons(hass: HomeAssistant, aioclient_mock: AiohttpClientMocker) -> None:
    """Looked up once for all, again for the TV-only ones; the TV's own apps have none; kept for a while."""
    asked: list[str] = []

    async def store(method: str, url: Any, data: Any) -> AiohttpClientMockResponse:
        asked.append(str(url))
        tv = url.query.get("entity") == "tvSoftware"
        results = (
            [{"bundleId": "tv.only", "artworkUrl512": ART + "?tv"}]
            if tv
            else [
                {"bundleId": "com.netflix.Netflix", "artworkUrl512": ART},
                {"bundleId": "dk.dr.tv", "artworkUrl100": "http://plain"},
            ]
        )
        return AiohttpClientMockResponse(method, url, json={"resultCount": len(results), "results": results})

    aioclient_mock.get(LOOKUP, side_effect=store)
    ids = ["com.netflix.Netflix", "dk.dr.tv", "tv.only", "com.apple.TVSettings"]
    assert await app_icons(hass, ids) == {"com.netflix.Netflix": ART, "tv.only": ART + "?tv"}
    assert len(asked) == 2 and "com.netflix.Netflix" in asked[0]
    assert "com.netflix.Netflix" not in asked[1] and "tv.only" in asked[1]
    # asked again only for what is new
    assert await app_icons(hass, ["com.netflix.Netflix"]) == {"com.netflix.Netflix": ART}
    assert len(asked) == 2


async def test_app_icons_store_away(hass: HomeAssistant, aioclient_mock: AiohttpClientMocker) -> None:
    """When the store does not answer, nothing is remembered and it is asked the next time."""
    aioclient_mock.get(LOOKUP, status=503)
    assert await app_icons(hass, ["com.netflix.Netflix"]) == {}
    aioclient_mock.clear_requests()
    aioclient_mock.get(LOOKUP, json={"results": [{"bundleId": "com.netflix.Netflix", "artworkUrl512": ART}]})
    assert await app_icons(hass, ["com.netflix.Netflix"]) == {"com.netflix.Netflix": ART}


async def test_app_icons_command(
    hass: HomeAssistant,
    init_integration: MockConfigEntry,
    hass_ws_client: WebSocketGenerator,
    aioclient_mock: AiohttpClientMocker,
) -> None:
    aioclient_mock.get(LOOKUP, json={"results": [{"bundleId": "dk.tv2.play", "artworkUrl512": ART}]})
    client = await hass_ws_client(hass)
    msg = await _ws(client, 1, type="hverdagsro/music/app_icons", ids=["dk.tv2.play", "com.apple.Arcade"])
    assert msg["result"] == {"icons": {"dk.tv2.play": ART}}
    msg = await _ws(client, 2, type="hverdagsro/music/app_icons", ids=["../etc"])
    assert not msg["success"]
