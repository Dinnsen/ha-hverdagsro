"""Tests for the validation of what the panel saves."""

from __future__ import annotations

import pytest

from custom_components.hverdagsro.const import MAX_HOUSE_BYTES, MAX_HUSBILLEDE_LIGHTS, MAX_HUSBILLEDE_ROOMS
from custom_components.hverdagsro.schema import vol
from custom_components.hverdagsro.validation import (
    hhmm,
    ident,
    picture,
    validate_learned,
    validate_plans,
    validate_section,
)


def test_member_defaults() -> None:
    [member] = validate_section("family", [{"id": "ida", "name": " Ida ", "role": "child"}])
    assert member["name"] == "Ida"
    assert member["color"] == "#6E4AFF"
    assert member["institution"] == "none"
    assert member["person"] is None
    with pytest.raises(vol.Invalid):
        validate_section("family", [{"id": "Ida Hansen!", "name": "Ida", "role": "child"}])
    with pytest.raises(vol.Invalid):
        validate_section("family", [{"id": "ida", "name": "Ida", "role": "child", "color": "pink"}])
    with pytest.raises(vol.Invalid):
        validate_section("family", [{"id": "ida", "name": "Ida", "role": "child", "birthday": "soon"}])


def test_mission_and_reward() -> None:
    [mission] = validate_section("missions", [{"id": "m1", "title": "Teeth", "member": "all", "time": "07.30"}])
    assert mission["time"] == "07:30"
    assert mission["days"] == [0, 1, 2, 3, 4, 5, 6]
    with pytest.raises(vol.Invalid):
        validate_section("missions", [{"id": "m1", "title": "Teeth", "member": "all", "days": [7]}])
    [reward] = validate_section("rewards", [{"id": "r1", "title": "Film"}])
    assert reward["cost"] == 50
    assert reward["member"] == "all"


def test_helpers() -> None:
    assert ident(" Abc_1 ") == "abc_1"
    assert hhmm("07.30") == "07:30"
    assert hhmm("") is None
    with pytest.raises(vol.Invalid):
        hhmm("25:00")


def test_settings() -> None:
    settings = validate_section("settings", {})
    assert settings["language"] == "auto"
    assert settings["mission_reset"] == "00:00"
    settings = validate_section(
        "settings",
        {
            "calendars": "calendar.family",
            "waste": [{"entity": "sensor.bin"}],
            "anniversaries": {"wedding": "2014-08-09"},
        },
    )
    assert settings["calendars"] == ["calendar.family"]
    assert settings["waste"][0]["color"] == "#2F7D4F"
    with pytest.raises(vol.Invalid):
        validate_section("settings", {"language": "fr"})
    assert validate_section("settings", {"skema_hide": "Pædagog i skolen"})["skema_hide"] == ["Pædagog i skolen"]
    assert validate_section("settings", {})["skema_hide"] == []
    # 0.58: what the house shows where (Husbygger > Oversigt)
    assert validate_section("settings", {})["show"] == {}
    show = {"top": "sky", "picker": "plan", "rooms": "3d", "sec": "2d"}
    assert validate_section("settings", {"show": show})["show"] == show
    with pytest.raises(vol.Invalid):
        validate_section("settings", {"show": {"top": "moon"}})
    # 0.61: Ret forsiden (the order of Hjem's cards and the hidden ones, for the whole family)
    assert validate_section("settings", {})["home_order"] == []
    home = validate_section("settings", {"home_order": ["dag", "rum", "fam"], "home_hidden": "maal"})
    assert home["home_order"] == ["dag", "rum", "fam"]
    assert home["home_hidden"] == ["maal"]
    with pytest.raises(vol.Invalid):
        validate_section("settings", {"home_order": ["x" * 21]})


def test_routine_weeks() -> None:
    plan = {"ida": {"2": {"bring": {"who": "anna", "at": "08:15"}}}}
    assert validate_section("routines", {"weeks": {"2026-W44": plan}})["weeks"] == {"2026-W44": plan}
    assert "weeks" not in validate_section("routines", {})
    with pytest.raises(vol.Invalid):
        validate_section("routines", {"weeks": ["2026-W44"]})


def test_house() -> None:
    house = validate_section("house", {"rooms": [], "extra": 1})
    assert house == {"name": "", "rooms": [], "walls": [], "areas": [], "items": []}
    with pytest.raises(vol.Invalid):
        validate_section("house", [])
    with pytest.raises(vol.Invalid):
        validate_section("house", {"items": {}})
    with pytest.raises(vol.Invalid):
        validate_section("house", {"items": [{"name": "x" * MAX_HOUSE_BYTES}]})


def test_appliances_and_modules() -> None:
    [appliance] = validate_section("appliances", [{"id": "wash", "entity": "sensor.washer"}])
    assert appliance["kind"] == "other"
    assert validate_section("modules", {"music": False}) == {"music": False}
    with pytest.raises(vol.Invalid):
        validate_section("modules", {"spaceship": True})
    with pytest.raises(vol.Invalid):
        validate_section("appliances", [{"id": "a", "entity": "sensor.x"}, {"id": "a", "entity": "sensor.y"}])


def test_appliance_rooms_programs_and_start() -> None:
    """0.32.0: an appliance's room, its programmes' length and energy, how it may be started, and the new kinds."""
    [old] = validate_section("appliances", [{"id": "dish", "entity": "sensor.dish", "kind": "dish", "controls": []}])
    assert old["room"] is None
    assert old["progs"] == {}
    assert old["start"] == "auto"
    [appliance] = validate_section(
        "appliances",
        [
            {
                "id": "dish",
                "entity": "sensor.dish",
                "kind": "dish",
                "room": " kokken ",
                "progs": {"dishcare_dishwasher_program_eco_50": {"min": "215", "kwh": 0.9}, "quick_45": {"min": 45}},
                "start": "plug",
            }
        ],
    )
    assert appliance["room"] == "kokken"
    assert appliance["progs"]["dishcare_dishwasher_program_eco_50"] == {"min": 215, "kwh": 0.9}
    assert appliance["progs"]["quick_45"] == {"min": 45}
    assert appliance["start"] == "plug"
    assert validate_section("appliances", [{"id": "a", "entity": "sensor.a", "room": ""}])[0]["room"] is None
    assert (
        validate_section("appliances", [{"id": "a", "entity": "sensor.a", "room": "area:bryggers"}])[0]["room"]
        == "area:bryggers"
    )
    for kind in ("hood", "heatpump"):
        assert validate_section("appliances", [{"id": "a", "entity": "climate.a", "kind": kind}])[0]["kind"] == kind
    for bad in (
        {"kind": "spaceship"},
        {"start": "now"},
        {"room": "x" * 61},
        {"progs": {"eco": {"min": 0}}},
        {"progs": {"eco": {"min": 1441}}},
        {"progs": {"eco": {"min": 60, "kwh": 21}}},
        {"progs": {"eco": {"min": 60, "kwh": -1}}},
        {"progs": {"x" * 81: {"min": 60}}},
        {"progs": {f"p{i}": {"min": 60} for i in range(31)}},
    ):
        with pytest.raises(vol.Invalid):
            validate_section("appliances", [{"id": "a", "entity": "sensor.a", **bad}])


def test_cheap_until() -> None:
    assert validate_section("settings", {})["cheap_until"] == "06:00"
    assert validate_section("settings", {"cheap_until": "07.15"})["cheap_until"] == "07:15"
    with pytest.raises(vol.Invalid):
        validate_section("settings", {"cheap_until": "25:00"})


def test_custody() -> None:
    member = {"id": "ida", "name": "Ida", "role": "child"}
    plan = {"enabled": True, "start": "2026-10-26", "cycle": [1, 1, 0, 0, 1, 1, 1], "except": {"2026-12-24": 1}}
    out = validate_section("family", [{**member, "custody": plan}])[0]["custody"]
    assert out["cycle"] == [1, 1, 0, 0, 1, 1, 1]
    assert out["except"] == {"2026-12-24": 1}
    assert out["here"] == "" and out["switch"] is None
    assert validate_section("family", [member])[0]["custody"] is None
    for bad in ({"cycle": []}, {"cycle": [2]}, {"cycle": [1] * 29}, {"except": {"x": 1}}, {"start": "nope"}):
        with pytest.raises(vol.Invalid):
            validate_section("family", [{**member, "custody": bad}])
    many = {f"2027-{m:02d}-{d:02d}": 1 for m in range(1, 13) for d in range(1, 20)}
    with pytest.raises(vol.Invalid):
        validate_section("family", [{**member, "custody": {"except": many}}])
    mission = {"id": "bed", "title": "Bed", "member": "ida"}
    assert validate_section("missions", [mission])[0]["where"] == "here"
    with pytest.raises(vol.Invalid):
        validate_section("missions", [{**mission, "where": "moon"}])


def test_game_gate() -> None:
    member = {"id": "ida", "name": "Ida", "role": "child"}
    assert validate_section("family", [member])[0]["game_gate"] is None
    out = validate_section("family", [{**member, "game_gate": {"mode": "earn"}}])[0]["game_gate"]
    assert out == {"mode": "earn", "per": 10, "base": 15}
    for bad in ({"mode": "never"}, {"per": 0}, {"base": 999}):
        with pytest.raises(vol.Invalid):
            validate_section("family", [{**member, "game_gate": bad}])


def test_nav() -> None:
    member = {"id": "ida", "name": "Ida", "role": "child"}
    nav = {"order": ["dag", "vaerelse"], "hide": ["skema"]}
    assert validate_section("family", [{**member, "nav": nav}])[0]["nav"] == nav
    assert validate_section("family", [member])[0]["nav"] is None
    with pytest.raises(vol.Invalid):
        validate_section("family", [{**member, "nav": {"order": ["x" * 40]}}])


def test_playroom() -> None:
    member = {"id": "ida", "name": "Ida", "role": "child"}
    room = {"wall": {"c": "rosa"}, "items": [{"id": "i1", "k": "bed", "x": 200, "y": 560}]}
    assert validate_section("family", [{**member, "playroom": room}])[0]["playroom"] == room
    assert validate_section("family", [member])[0]["playroom"] is None
    with pytest.raises(vol.Invalid):
        validate_section("family", [{**member, "playroom": "nope"}])
    with pytest.raises(vol.Invalid):
        validate_section("family", [{**member, "playroom": {"items": ["x"]}}])
    with pytest.raises(vol.Invalid):
        validate_section("family", [{**member, "playroom": {"items": [{"k": "x" * 1500}] * 140}}])

    # The room pages, as one member wants them (Tilpas rummet, kun for mig).
    prefs = {"stue": {"show": {"pic": False}, "fav": ["hygge"], "pin": True}}
    assert validate_section("family", [{**member, "room_prefs": prefs}])[0]["room_prefs"] == prefs
    assert validate_section("family", [member])[0]["room_prefs"] is None
    with pytest.raises(vol.Invalid):
        validate_section("family", [{**member, "room_prefs": {"stue": "nope"}}])
    with pytest.raises(vol.Invalid):
        validate_section("family", [{**member, "room_prefs": {f"r{i}": {"n": "x" * 300} for i in range(80)}}])


def test_plans() -> None:
    """0.32.0: the stored planned starts; broken ones are dropped, the rest kept."""
    good = {"start": "2026-12-08T22:45:00+01:00", "end": "2026-12-09T02:25:00+01:00", "mode": "hc", "program": "eco"}
    plans = validate_plans({"opvask": good, "Vask": {**good, "mode": "plug", "extra": 1}})
    assert plans["opvask"]["start"] == "2026-12-08T21:45:00+00:00"
    assert plans["opvask"]["by"] is None
    assert plans["opvask"]["done"] is False
    assert plans["vask"]["mode"] == "plug"
    assert "extra" not in plans["vask"]
    for bad in (
        {**good, "mode": "now"},
        {**good, "start": "2026-12-08T22:45:00"},
        {**good, "end": "2026-12-08T20:00:00+01:00"},
        {**good, "start": "tomorrow"},
        "nonsense",
    ):
        assert validate_plans({"a": bad}) == {}
    assert validate_plans(None) == {}
    assert validate_plans({"not ok!": good}) == {}


def test_learned_program_lengths() -> None:
    learned = validate_learned(
        {"opvask": {"eco_50": {"min": "214", "n": 3}, "bad": {"min": 0}, "x": "y"}, "Not ok!": {}}
    )
    assert learned == {"opvask": {"eco_50": {"min": 214, "n": 3}}}
    assert validate_learned([]) == {}


def test_husbillede() -> None:
    """The picture of the house (0.34.0): addresses, the fit, outlines, cut-outs and light layers."""
    assert validate_section("husbillede", {}) == {}
    # no picture: nothing else is kept (the Rum tab stays the room list)
    assert validate_section("husbillede", {"rooms": {"stue": {"pin": [1, 2]}}}) == {}
    value = validate_section(
        "husbillede",
        {
            "day": " /local/hus/dag.webp ",
            "night": "/local/hus/nat.webp?v=2",
            "size": [1200, 800],
            "affine": [1.25, 0.0123456, -45, 0, 1.25, -45],
            "anchors": [
                {"cm": [100, 100], "px": [80, 80]},
                {"cm": [900, 100], "px": [1080, 80]},
                {"cm": [900, 640], "px": [1080, 755]},
            ],
            "rooms": {
                "stue": {
                    "poly": [[530, 80], [1080, 80], [1080, 455.123], [530, 455]],
                    "cut": "/local/hus/stue.webp",
                },
                "area:kontor": {"pin": [1150, 700]},
                "gang": {},
            },
            "lights": [
                {
                    "entity": "light.pendant",
                    "url": "/local/hus/pendant_white.webp",
                    "tints": [{"hue": 360, "url": "/local/hus/pendant_red.webp"}],
                },
                {"entity": "switch.julelys", "url": "", "x": 500, "y": 630},
            ],
        },
    )
    assert value["day"] == "/local/hus/dag.webp"
    assert value["size"] == [1200, 800]
    assert value["affine"] == [1.25, 0.012346, -45.0, 0.0, 1.25, -45.0]  # the fit keeps its precision
    assert value["rooms"]["stue"]["poly"][2] == [1080.0, 455.12]
    assert value["rooms"]["area:kontor"] == {"pin": [1150.0, 700.0]}
    assert "gang" not in value["rooms"]
    assert value["lights"][0]["tints"] == [{"hue": 0, "url": "/local/hus/pendant_red.webp"}]
    assert value["lights"][1] == {"entity": "switch.julelys", "url": "", "x": 500.0, "y": 630.0}
    assert value["anchors"][1] == {"cm": [900.0, 100.0], "px": [1080.0, 80.0]}
    assert picture("https://example.com/hus.png") == "https://example.com/hus.png"
    assert picture(None) == ""
    for bad in (
        "javascript:alert(1)",
        "//evil.example/x.png",
        "/local/a b.png",
        '/local/x".png',
        "/local/x).png",
        "data:image/png;base64,AA",
    ):
        with pytest.raises(vol.Invalid):
            picture(bad)
    base = {"day": "/local/d.png"}
    for broken in (
        {**base, "rooms": {"Stue!": {"pin": [1, 2]}}},
        {**base, "rooms": {"stue": {"poly": [[0, 0], [1, 1]]}}},
        {**base, "rooms": {"stue": {"poly": [[0, 0], [1, "x"], [2, 2]]}}},
        {**base, "rooms": {"stue": {"pin": [1, 2, 3]}}},
        {**base, "lights": [{"entity": "sensor.x", "url": "/local/l.png"}]},
        {
            **base,
            "lights": [{"entity": "light.a", "url": "/local/l.png"}, {"entity": "light.a", "url": "/local/m.png"}],
        },
        {**base, "affine": [1, 2, 3]},
        {**base, "size": [0, 10]},
        {**base, "anchors": [{"cm": [0, 0]}]},
        {**base, "rooms": {f"r{i}": {"pin": [i, i]} for i in range(MAX_HUSBILLEDE_ROOMS + 1)}},
        {
            **base,
            "lights": [{"entity": f"light.l{i}", "url": "/local/l.png"} for i in range(MAX_HUSBILLEDE_LIGHTS + 1)],
        },
        [],
    ):
        with pytest.raises(vol.Invalid):
            validate_section("husbillede", broken)
    # the whole thing has a size limit
    many = {
        f"r{i}": {"poly": [[j * 1234.567, j * 1234.567] for j in range(64)], "cut": "/local/" + "x" * 280}
        for i in range(80)
    }
    with pytest.raises(vol.Invalid):
        validate_section("husbillede", {**base, "rooms": many})


def test_husfront() -> None:
    """The front of the house (0.35.0): pictures, layers and their conditions, windows, cars and what can be tapped."""
    assert validate_section("husfront", {}) == {}
    assert validate_section("husfront", {"windows": [{"room": "stue", "box": [1, 2, 3, 4]}]}) == {}
    value = validate_section(
        "husfront",
        {
            "day": "/local/front/dag.webp",
            "night": "/local/front/nat.webp",
            "size": [1200, 460],
            "snow": "input_boolean.sne",
            "eave": [[100, 220], [1100, 180]],
            "layers": [
                {"url": "/local/front/port.webp", "at": "back", "when": {"entity": "cover.port", "not": "closed"}},
                {"url": "/local/front/lys.webp", "at": "light", "light": "light.have"},
                {"url": "/local/front/spand.webp", "when": [{"entity": "sensor.affald", "max": 1}]},
                {"url": "/local/front/jul.webp", "at": "front", "occasion": "jul", "when": [{"entity": "light.jul"}]},
            ],
            "windows": [{"room": "stue", "box": [10, 20, 60, 80], "path": "M10 20 L60 20 L60 80z", "lamp": [0.5, 2]}],
            "cars": [
                {
                    "name": "Bilen",
                    "ev": "Bil",
                    "home": {"entity": "device_tracker.bil", "is": ["home"]},
                    "soc": "sensor.bil",
                    "lock": "lock.bil",
                    "garage": "cover.port",
                    "image": "/local/front/bil.webp",
                    "cable": "M827 272 L822 276",
                    "port": [827, 272],
                    "badge": [760, 234],
                    "box": [600, 230, 700, 380],
                }
            ],
            "spots": [{"box": [0, 180, 140, 310], "act": "waste"}, {"box": [1, 1, 9, 9], "entities": ["light.have"]}],
        },
    )
    assert value["layers"][0] == {
        "url": "/local/front/port.webp",
        "at": "back",
        "when": [{"entity": "cover.port", "not": ["closed"]}],
    }
    assert value["layers"][1]["light"] == "light.have"
    assert value["layers"][2]["when"] == [{"entity": "sensor.affald", "max": 1.0}]
    assert value["layers"][3]["when"] == [{"entity": "light.jul", "is": ["on"]}]
    assert value["windows"][0]["lamp"] == [0.5, 1.0]
    assert value["cars"][0]["badge"] == [760.0, 234.0]
    assert value["spots"][1] == {"box": [1.0, 1.0, 9.0, 9.0], "act": "toggle", "entities": ["light.have"]}
    # 0.55: where the occasions stand in front of the house, and a window with something before its sill
    garden = validate_section(
        "husfront",
        {
            "day": "/local/d.png",
            "windows": [
                {"room": "stue", "box": [10, 20, 60, 80], "sill": False},
                {"room": "kokken", "box": [1, 2, 3, 4], "sill": True},
            ],
            "flag": [120, 352, 276],
            "fire": [150, 366],
            "pumpkins": [[284, 338, 19, True], [301, 341, 13, 0], [424, 352, 17]],
            "flowers": [[282, 316, 54]],
        },
    )
    assert garden["windows"][0]["sill"] is False and "sill" not in garden["windows"][1]
    assert garden["flag"] == [120.0, 352.0, 276.0] and garden["fire"] == [150.0, 366.0]
    assert garden["pumpkins"] == [[284.0, 338.0, 19.0, 1], [301.0, 341.0, 13.0, 0], [424.0, 352.0, 17.0]]
    assert garden["flowers"] == [[282.0, 316.0, 54.0]]
    base = {"day": "/local/d.png"}
    for broken in (
        {**base, "night": "javascript:alert(1)"},
        {**base, "layers": [{"at": "mid"}]},
        {**base, "layers": [{"url": "/local/a.png", "at": "over"}]},
        {**base, "layers": [{"url": "/local/a.png", "when": [{"entity": "nope"}]}]},
        {**base, "layers": [{"url": "/local/a.png"}] * 41},
        {**base, "windows": [{"room": "stue", "box": [5, 5, 1, 9]}]},
        {**base, "windows": [{"room": "stue", "box": [1, 1, 5, 9], "path": 'M0 0" onload="x'}]},
        {**base, "cars": [{"soc": "sensor.a"}]},
        {**base, "cars": [{"name": "a"}] * 5},
        {**base, "spots": [{"box": [0, 0, 5, 5], "act": "unlock"}]},
        {**base, "spots": [{"box": [0, 0, 5, 5], "act": "toggle"}]},
        {**base, "eave": [[0, 0]]},
        {**base, "snow": "sne"},
        {**base, "flag": [1, 2]},
        {**base, "fire": [1, 2, 3, 4]},
        {**base, "pumpkins": [[1, 2, 3, "ja"]]},
        {**base, "flowers": [[1, 2, 3, 1]]},
        {**base, "pumpkins": [[1, 2, 3]] * 13},
        [],
    ):
        with pytest.raises(vol.Invalid):
            validate_section("husfront", broken)
