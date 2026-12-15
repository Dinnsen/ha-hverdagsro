"""Tests for the 3D house (0.38.0): private files, the stored settings, undo, diagnostics."""

from __future__ import annotations

import json
import struct

from homeassistant.core import HomeAssistant
import pytest
from pytest_homeassistant_custom_component.common import MockConfigEntry, MockUser
from pytest_homeassistant_custom_component.typing import ClientSessionGenerator, WebSocketGenerator
import voluptuous as vol

from custom_components.hverdagsro import model3d
from custom_components.hverdagsro.const import MAX_GLB_BYTES
from custom_components.hverdagsro.diagnostics import async_get_config_entry_diagnostics
from custom_components.hverdagsro.validation import validate_section

REV = "0123456789abcdef0123"
REV2 = "fedcba98765432100123"


def box_house_glb() -> bytes:
    """A tiny glTF 2 binary: one box (a simple house) as a single mesh, made here (no real house data)."""
    pos: list[float] = []
    for x, y, z in ((0, 0, 0), (4, 0, 0), (4, 0, 3), (0, 0, 3), (0, 2.4, 0), (4, 2.4, 0), (4, 2.4, 3), (0, 2.4, 3)):
        pos += [x, y, z]
    idx = [0, 1, 2, 0, 2, 3, 0, 4, 5, 0, 5, 1, 1, 5, 6, 1, 6, 2, 2, 6, 7, 2, 7, 3, 3, 7, 4, 3, 4, 0]
    bin_chunk = struct.pack(f"<{len(pos)}f", *pos) + struct.pack(f"<{len(idx)}H", *idx)
    bin_chunk += b"\0" * (-len(bin_chunk) % 4)
    gltf = {
        "asset": {"version": "2.0"},
        "scene": 0,
        "scenes": [{"nodes": [0]}],
        "nodes": [{"mesh": 0, "name": "Wall"}],
        "meshes": [{"primitives": [{"attributes": {"POSITION": 0}, "indices": 1}]}],
        "buffers": [{"byteLength": len(bin_chunk)}],
        "bufferViews": [
            {"buffer": 0, "byteOffset": 0, "byteLength": len(pos) * 4},
            {"buffer": 0, "byteOffset": len(pos) * 4, "byteLength": len(idx) * 2},
        ],
        "accessors": [
            {"bufferView": 0, "componentType": 5126, "count": 8, "type": "VEC3", "min": [0, 0, 0], "max": [4, 2.4, 3]},
            {"bufferView": 1, "componentType": 5123, "count": len(idx), "type": "SCALAR"},
        ],
    }
    js = json.dumps(gltf).encode()
    js += b" " * (-len(js) % 4)
    body = struct.pack("<II", len(js), 0x4E4F534A) + js + struct.pack("<II", len(bin_chunk), 0x004E4942) + bin_chunk
    return struct.pack("<III", 0x46546C67, 2, 12 + len(body)) + body


def test_check_header() -> None:
    glb = box_house_glb()
    assert model3d.check_header(glb[:12]) is None
    assert model3d.check_header(b"PK\x03\x04" + glb[4:12]) == "not_glb"
    assert model3d.check_header(glb[:4] + struct.pack("<I", 1) + glb[8:12]) == "version"
    assert model3d.check_header(glb[:8] + struct.pack("<I", MAX_GLB_BYTES + 1)) == "too_large"
    assert model3d.check_header(b"glTF") == "not_glb"


def test_validate_model3d() -> None:
    assert validate_section("model3d", {}) == {}
    clean = validate_section(
        "model3d",
        {
            "file": {"size": 1234, "at": "2026-12-11T10:00:00", "kept": True},
            "rooms": {"stue": {"rev": REV, "yaw": 2, "bytes": 99}},
            "things": {"stue:n12": {"show": 1, "dx": 0.25}},
            "extra": {"stue": [{"id": "x1", "fk": "chair", "x": 1, "z": 2, "w": 0.45, "d": 0.5, "h": 0.8}]},
            "lamps": {"n40": {"ent": "light.lampe"}},
        },
    )
    assert clean["rooms"]["stue"] == {"rev": REV, "yaw": 2, "bytes": 99}
    # 0.62.2: a fixed angle between the quarter turns (the room page dragged round), and a whole turn is 0
    half = validate_section("model3d", {"rooms": {"stue": {"rev": REV, "yaw": 1.25}}})
    assert half["rooms"]["stue"]["yaw"] == 1.25
    assert validate_section("model3d", {"rooms": {"stue": {"rev": REV, "yaw": 4}}})["rooms"]["stue"]["yaw"] == 0
    assert "drawn" not in clean["file"]
    # a house built from Husbyggeren's drawing (0.53) says so
    drawn = validate_section("model3d", {"file": {"size": 10, "drawn": 1}})
    assert drawn["file"]["drawn"] is True
    # the builder's version (0.47) is kept, as a small number
    rooms = validate_section("model3d", {"rooms": {"stue": {"rev": REV, "bv": 1}, "gang": {"rev": REV, "bv": "x"}}})[
        "rooms"
    ]
    assert rooms["stue"]["bv"] == 1 and "bv" not in rooms["gang"]
    assert clean["things"]["stue:n12"] == {"show": 1, "dx": 0.25}
    assert clean["extra"]["stue"][0]["fk"] == "chair"
    for bad in (
        {"rooms": {"stue": {"rev": "../etc"}}},
        {"rooms": {"bad key!": {"rev": REV}}},
        {"extra": {"stue": [{"id": "x1"}]}},
        {"lamps": {"n1": {"ent": "not an entity"}}},
        {"things": {"t": {"show": 5}}},
    ):
        try:
            validate_section("model3d", bad)
        except Exception:
            continue
        raise AssertionError(f"accepted {bad}")


def test_validate_model3d_furnishing() -> None:
    """0.39: library pieces with their colours and options, lamps with two lights, and how rooms are made."""
    clean = validate_section(
        "model3d",
        {
            "things": {"stue:t1": {"show": 0, "dx": -1.6, "dy": 0.16}},
            "extra": {
                "stue": [
                    {
                        "id": "x1",
                        "fk": "wallunit",
                        "x": 1,
                        "z": 2,
                        "w": 1.5,
                        "d": 0.3,
                        "h": 2,
                        "col": "#5b351f",
                        "ctop": 0.44,
                        "pin": True,
                    },
                    {
                        "id": "x2",
                        "lk": "ensis",
                        "x": 1,
                        "z": 2,
                        "w": 1.2,
                        "d": 0.06,
                        "h": 0.7,
                        "y": 2.2,
                        "ent": "light.ned",
                        "ent2": "light.op",
                    },
                    {
                        "id": "x3",
                        "fk": "modo",
                        "x": 1,
                        "z": 2,
                        "w": 0.8,
                        "d": 0.6,
                        "h": 1.45,
                        "fill": "hang",
                        "hung": 1,
                        "unknown": "dropped",
                    },
                ]
            },
            "lamps": {"l1": {"ent": "", "skip": True}},
            "opts": {
                "sove": {"shut": [3, 3], "tiles": [0, [1, 1.0, 2.0]], "with": ["kontor"], "floor": "tiles", "near": 1}
            },
        },
    )
    one, lamp, mod = clean["extra"]["stue"]
    assert one["col"] == "#5b351f" and one["ctop"] == 0.44 and one["pin"] is True
    assert lamp["ent2"] == "light.op" and lamp["y"] == 2.2
    assert mod["fill"] == "hang" and mod["hung"] is True and "unknown" not in mod
    assert clean["things"]["stue:t1"]["dy"] == 0.16
    assert clean["lamps"]["l1"] == {"ent": "", "skip": True}
    assert clean["opts"]["sove"] == {
        "shut": [3],
        "tiles": [0, [1, 1.0, 2.0]],
        "with": ["kontor"],
        "floor": "tiles",
        "near": 1,
    }
    for bad in (
        {"extra": {"stue": [{"id": "x", "fk": "pic", "col": "red"}]}},
        {"extra": {"stue": [{"id": "x", "lk": "ensis", "ent2": "nope"}]}},
        {"opts": {"sove": {"floor": "carpet"}}},
        {"opts": {"sove": {"with": ["bad key!"]}}},
    ):
        try:
            validate_section("model3d", bad)
        except Exception:
            continue
        raise AssertionError(f"accepted {bad}")


async def test_glb_upload_fetch_delete(
    hass: HomeAssistant, init_integration: MockConfigEntry, hass_client: ClientSessionGenerator
) -> None:
    client = await hass_client()
    glb = box_house_glb()
    resp = await client.put(model3d.URL_GLB, data=b"not a 3d file at all")
    assert resp.status == 400
    assert (await resp.json())["error"] == "not_glb"
    resp = await client.put(model3d.URL_GLB, data=glb)
    assert resp.status == 200, await resp.text()
    assert (await resp.json())["size"] == len(glb)
    # kept privately, never in www
    path = model3d.glb_path(hass)
    assert path.is_file()
    assert ".storage" in path.parts
    assert "www" not in path.parts
    resp = await client.get(model3d.URL_GLB)
    assert resp.status == 200
    assert await resp.read() == glb
    # 0.56.1: the panel fetches it in pieces
    resp = await client.get(model3d.URL_GLB, headers={"Range": "bytes=4-11"})
    assert resp.status == 206
    assert await resp.read() == glb[4:12]
    assert resp.headers["Content-Range"] == f"bytes 4-11/{len(glb)}"
    assert (await hass.async_add_executor_job(model3d.glb_info, hass)) == {"kept": True, "size": len(glb)}
    resp = await client.delete(model3d.URL_GLB)
    assert resp.status == 200
    assert not path.is_file()
    assert (await client.get(model3d.URL_GLB)).status == 404


async def test_not_signed_in(
    hass: HomeAssistant, init_integration: MockConfigEntry, hass_client_no_auth: ClientSessionGenerator
) -> None:
    client = await hass_client_no_auth()
    assert (await client.get(model3d.URL_GLB)).status == 401
    assert (await client.get(model3d.URL_ROOM.format(rev=REV))).status == 401
    assert (await client.put(model3d.URL_GLB, data=box_house_glb())).status == 401


async def test_child_may_look_not_write(
    hass: HomeAssistant,
    init_integration: MockConfigEntry,
    hass_client: ClientSessionGenerator,
    hass_read_only_user: MockUser,
) -> None:
    admin = await hass_client()
    assert (await admin.put(model3d.URL_ROOM.format(rev=REV), data=b"HV3D" + b"\0" * 64)).status == 200
    refresh = await hass.auth.async_create_refresh_token(hass_read_only_user, "https://example.com/app")
    child = await hass_client(hass.auth.async_create_access_token(refresh))
    # Ida is a child in the family: she may see the rooms, not the original, and may change nothing
    resp = await child.get(model3d.URL_ROOM.format(rev=REV))
    assert resp.status == 200
    assert (await resp.read())[:4] == b"HV3D"
    assert (await child.get(model3d.URL_GLB)).status == 403
    assert (await child.put(model3d.URL_GLB, data=box_house_glb())).status == 403
    assert (await child.put(model3d.URL_ROOM.format(rev=REV2), data=b"HV3D")).status == 403
    assert (await child.delete(model3d.URL_GLB)).status == 403


async def test_rooms_and_undo(
    hass: HomeAssistant,
    init_integration: MockConfigEntry,
    hass_client: ClientSessionGenerator,
    hass_ws_client: WebSocketGenerator,
) -> None:
    client = await hass_client()
    assert (await client.put(model3d.URL_ROOM.format(rev="nope"), data=b"HV3D")).status == 400
    assert (await client.put(model3d.URL_ROOM.format(rev=REV), data=b"glTF....")).status == 400
    body = b"HV3D" + bytes(range(256)) * 40
    for rev in (REV, REV2):
        resp = await client.put(model3d.URL_ROOM.format(rev=rev), data=body)
        assert resp.status == 200, await resp.text()
    resp = await client.get(model3d.URL_ROOM.format(rev=REV))
    assert resp.status == 200
    assert resp.headers["Content-Encoding"] == "gzip"
    assert await resp.read() == body

    ws = await hass_ws_client(hass)
    item = {"id": "m3n1", "type": "furn", "fk": "sofa", "x": 100, "y": 100, "m3": 1, "name": "Sofa"}
    house = {
        "rooms": [{"id": "stue", "name": "Stue", "pts": [[0, 0], [240, 0], [240, 180], [0, 180]]}],
        "items": [item],
    }
    await ws.send_json(
        {
            "id": 1,
            "type": "hverdagsro/model3d_commit",
            "house": house,
            "model3d": {"rooms": {"stue": {"rev": REV, "yaw": 1}}},
        }
    )
    msg = await ws.receive_json()
    assert msg["success"], msg
    family = init_integration.runtime_data
    assert family.data["model3d"]["rooms"]["stue"]["rev"] == REV
    # REV2 is in no stored version: it went
    assert not model3d.room_path(hass, REV2).is_file()
    assert model3d.room_path(hass, REV).is_file()

    await ws.send_json({"id": 2, "type": "hverdagsro/state"})
    state = (await ws.receive_json())["result"]
    assert state["model3d"]["rooms"]["stue"]["yaw"] == 1
    assert state["model3d_undo"] is True

    # diagnostics: how many, never names or places
    diag = await async_get_config_entry_diagnostics(hass, init_integration)
    assert diag["model3d"]["rooms"] == 1
    assert diag["model3d"]["furniture"] == 1
    assert "Sofa" not in json.dumps(diag)
    assert diag["house_drawing"]["items"] == []

    await ws.send_json({"id": 3, "type": "hverdagsro/model3d_undo"})
    assert (await ws.receive_json())["result"] == {"done": True}
    assert family.data["model3d"] == {}
    assert not model3d.room_path(hass, REV).is_file()

    await ws.send_json({"id": 4, "type": "hverdagsro/model3d_undo", "clear": True})
    assert (await ws.receive_json())["result"] == {"done": True}


async def test_own_models_in_the_library(
    hass: HomeAssistant,
    init_integration: MockConfigEntry,
    hass_client: ClientSessionGenerator,
    hass_ws_client: WebSocketGenerator,
    hass_read_only_user: MockUser,
) -> None:
    """0.42: the family's own models are stored privately, kept through an import, an undo and a reset."""
    client = await hass_client()
    url = model3d.URL_LIB.format(rev=REV)
    assert (await client.put(model3d.URL_LIB.format(rev="nope"), data=b"HVLB")).status == 400
    assert (await client.put(url, data=b"HV3D" + b"\0" * 32)).status == 400
    body = b"HVLB" + bytes(range(256)) * 8
    resp = await client.put(url, data=body)
    assert resp.status == 200, await resp.text()
    path = model3d.lib_path(hass, REV)
    assert path.is_file()
    assert ".storage" in path.parts
    assert "www" not in path.parts
    resp = await client.get(url)
    assert resp.status == 200
    assert await resp.read() == body
    refresh = await hass.auth.async_create_refresh_token(hass_read_only_user, "https://example.com/app")
    child = await hass_client(hass.auth.async_create_access_token(refresh))
    assert (await child.get(url)).status == 200
    assert (await child.put(url, data=body)).status == 403
    assert (await child.delete(url)).status == 403

    mine = [{"id": REV, "n": "Kommode", "g": "mob", "s": [0.8, 0.45, 1.1], "pl": "Gulv"}]
    clean = validate_section(
        "model3d", {"mine": mine, "extra": {"stue": [{"id": "x1", "fk": "own", "own": REV, "x": 1, "z": 1}]}}
    )
    assert clean["mine"] == mine
    assert clean["extra"]["stue"][0]["own"] == REV
    for bad in ({"mine": [{"id": "nope", "s": [1, 1, 1]}]}, {"mine": [{"id": REV, "s": [1, 1]}]}, {"mine": "x"}):
        try:
            validate_section("model3d", bad)
        except Exception:
            continue
        raise AssertionError(f"accepted {bad}")

    ws = await hass_ws_client(hass)
    family = init_integration.runtime_data
    await ws.send_json({"id": 1, "type": "hverdagsro/save", "section": "model3d", "value": {"mine": mine}})
    assert (await ws.receive_json())["success"]
    # an import that doesn't send the library keeps it; so do undo and starting over
    house = {"rooms": [], "items": []}
    await ws.send_json({"id": 2, "type": "hverdagsro/model3d_commit", "house": house, "model3d": {"rooms": {}}})
    assert (await ws.receive_json())["success"]
    assert family.data["model3d"]["mine"] == mine
    await ws.send_json({"id": 3, "type": "hverdagsro/model3d_undo"})
    assert (await ws.receive_json())["success"]
    assert family.data["model3d"]["mine"] == mine
    await ws.send_json({"id": 4, "type": "hverdagsro/model3d_undo", "clear": True})
    assert (await ws.receive_json())["success"]
    assert family.data["model3d"]["mine"] == mine
    diag = await async_get_config_entry_diagnostics(hass, init_integration)
    assert diag["model3d"]["own_models"] == 1
    assert "Kommode" not in json.dumps(diag)

    resp = await client.delete(url)
    assert resp.status == 200
    assert not path.is_file()


def test_things_follow_an_entity() -> None:
    """0.44: a thing of the file (a TV, a built-in oven) keeps the entity it follows; a bad id is refused."""
    clean = validate_section("model3d", {"things": {"stue:o1": {"show": 0, "ent": "sensor.oven_operation_state"}}})
    assert clean["things"]["stue:o1"] == {"show": 0, "ent": "sensor.oven_operation_state"}
    with pytest.raises(vol.Invalid):
        validate_section("model3d", {"things": {"stue:o1": {"ent": "not an entity"}}})
