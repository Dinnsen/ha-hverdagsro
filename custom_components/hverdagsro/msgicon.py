"""Icons that show the state (Beskedcentralen, 0.93.0): a bin in the colour of the waste, an open garage, a battery.

The phone shows the sender's picture from ``icon_url``. Hverdagsro draws it here as a small PNG (Pillow, in the
executor) and serves it without sign-in, as the phone fetches it on its own; the address holds nothing but the
picture's kind, a number and a colour.
"""

from __future__ import annotations

from functools import lru_cache
import io
import re

from aiohttp import web
from homeassistant.components.http import KEY_HASS, HomeAssistantView
from homeassistant.core import HomeAssistant, callback

URL = "/api/hverdagsro/msgicon"
NAME_RE = re.compile(r"^(bin|garage|battery)(?:-(\d{1,3}))?-([0-9A-Fa-f]{6})\.png$")
SIZE = 192
_REGISTERED = "hverdagsro_msgicon_registered"


def icon_path(kind: str, color: str, value: int | None = None) -> str:
    """The relative address of an icon, e.g. /api/hverdagsro/msgicon/bin-2E9E55.png."""
    hex_color = str(color or "#6E4AFF").lstrip("#")[:6].upper()
    if not re.fullmatch(r"[0-9A-F]{6}", hex_color):
        hex_color = "6E4AFF"
    middle = f"-{max(0, min(100, int(value)))}" if value is not None else ""
    return f"{URL}/{kind}{middle}-{hex_color}.png"


@lru_cache(maxsize=64)
def draw(kind: str, value: int | None, hex_color: str) -> bytes:
    """A rounded square in the colour with a white picture on it."""
    from PIL import Image, ImageDraw

    rgb = tuple(int(hex_color[i : i + 2], 16) for i in (0, 2, 4))
    img = Image.new("RGBA", (SIZE, SIZE), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    d.rounded_rectangle((0, 0, SIZE - 1, SIZE - 1), radius=44, fill=(*rgb, 255))
    white = (255, 255, 255, 255)
    if kind == "bin":
        d.rounded_rectangle((52, 62, 140, 152), radius=10, fill=white)
        d.rounded_rectangle((44, 48, 148, 62), radius=6, fill=white)
        d.rounded_rectangle((80, 36, 112, 50), radius=5, fill=white)
        for x in (72, 96, 120):
            d.rounded_rectangle((x - 4, 76, x + 4, 138), radius=4, fill=(*rgb, 255))
    elif kind == "garage":
        d.polygon([(28, 86), (96, 36), (164, 86)], fill=white)
        d.rectangle((40, 84, 152, 160), fill=white)
        # the door half up: the lower half is open (the colour), the upper half has slats
        d.rectangle((58, 104, 134, 160), fill=(*rgb, 255))
        for y in (104, 116):
            d.rectangle((58, y, 134, y + 7), fill=white)
    else:  # battery with its level
        level = max(0, min(100, int(value or 0)))
        d.rounded_rectangle((38, 62, 146, 130), radius=12, outline=white, width=9)
        d.rounded_rectangle((146, 82, 158, 110), radius=4, fill=white)
        inner = 38 + 14 + round((146 - 38 - 28) * level / 100)
        if level > 0:
            d.rounded_rectangle((52, 76, max(inner, 60), 116), radius=6, fill=white)
        d.rectangle((52, 142, 140, 150), fill=(*rgb, 255))
    out = io.BytesIO()
    img.save(out, format="PNG", optimize=True)
    return out.getvalue()


class MessageIconView(HomeAssistantView):
    """GET /api/hverdagsro/msgicon/<name>.png – the state icon, without sign-in."""

    url = URL + "/{name}"
    name = "api:hverdagsro:msgicon"
    requires_auth = False

    async def get(self, request: web.Request, name: str) -> web.Response:
        match = NAME_RE.match(name)
        if match is None:
            return web.Response(status=404)
        kind, value, color = match.group(1), match.group(2), match.group(3).upper()
        hass: HomeAssistant = request.app[KEY_HASS]
        body = await hass.async_add_executor_job(draw, kind, int(value) if value else None, color)
        return web.Response(body=body, content_type="image/png", headers={"Cache-Control": "public, max-age=86400"})


@callback
def async_register_views(hass: HomeAssistant) -> None:
    if hass.data.get(_REGISTERED):
        return
    hass.http.register_view(MessageIconView())
    hass.data[_REGISTERED] = True
