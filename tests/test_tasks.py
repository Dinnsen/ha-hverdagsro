"""The task model (0.65.0): an Opgave is done once, a Pligt repeats and may go in turns."""

from __future__ import annotations

from datetime import date, timedelta

from homeassistant.core import HomeAssistant
from pytest_homeassistant_custom_component.common import MockConfigEntry

from custom_components.hverdagsro.family import Family, mission_on_day, whose_turn
from custom_components.hverdagsro.validation import validate_section

from .conftest import TODAY as TODAY_ISO

TODAY = date.fromisoformat(TODAY_ISO)


def test_whose_turn() -> None:
    every = {"member": "ida", "turns": ["ida", "oskar"], "days": [0, 1, 2, 3, 4, 5, 6]}
    monday = date(2026, 12, 14)
    first, second = whose_turn(every, monday), whose_turn(every, monday + timedelta(days=1))
    assert {first, second} == {"ida", "oskar"}
    assert whose_turn(every, monday + timedelta(days=2)) == first
    # on its weekdays only: the turn moves from one of its days to the next
    weekly = {"member": "ida", "turns": ["ida", "oskar"], "days": [0, 3]}
    assert whose_turn(weekly, monday) != whose_turn(weekly, monday + timedelta(days=3))
    assert whose_turn(weekly, monday + timedelta(days=7)) == whose_turn(weekly, monday)
    # alone, it is the member's
    assert whose_turn({"member": "ida", "turns": [], "days": [0]}, monday) == "ida"


def test_once_days() -> None:
    task = {"once": True, "made": "2026-12-10", "done_on": None, "days": []}
    assert not mission_on_day(task, date(2026, 12, 9))
    assert mission_on_day(task, date(2026, 12, 20))
    task["done_on"] = "2026-12-12"
    assert mission_on_day(task, date(2026, 12, 12))
    assert not mission_on_day(task, date(2026, 12, 13))


def test_validation() -> None:
    out = validate_section(
        "missions",
        [
            {"id": "tandlaege", "title": "Ring til tandlægen", "member": "mor", "once": True, "date": "2026-12-25"},
            {"id": "opvask", "title": "Tøm opvaskeren", "member": "ida", "turns": ["ida", "oskar"], "points": 0},
        ],
    )
    assert out[0]["once"] is True and out[0]["date"] == "2026-12-25" and out[0]["turns"] == []
    assert out[1]["once"] is False and out[1]["turns"] == ["ida", "oskar"] and out[1]["done_on"] is None


def _family(entry: MockConfigEntry) -> Family:
    family: Family = entry.runtime_data
    return family


async def test_once_and_turns(hass: HomeAssistant, init_integration: MockConfigEntry) -> None:
    family = _family(init_integration)
    today = TODAY.isoformat()
    family.data["missions"] += validate_section(
        "missions",
        [
            {"id": "call", "title": "Call the dentist", "member": "ida", "once": True, "made": today, "points": 10},
            {"id": "dishes", "title": "Dishes", "member": "ida", "turns": ["ida", "oskar"], "points": 0},
        ],
    )
    ida = [m["id"] for m in family.missions_for("ida")]
    oskar = [m["id"] for m in family.missions_for("oskar")]
    assert "call" in ida and "call" not in oskar
    assert ("dishes" in ida) != ("dishes" in oskar)
    tomorrow = TODAY + timedelta(days=1)
    assert ("dishes" in [m["id"] for m in family.missions_for("ida", tomorrow)]) != ("dishes" in ida)
    # done today: still today (ticked), gone tomorrow; points given
    before = family.points("ida")
    await family.async_set_mission_done("call", "ida", True)
    assert family.mission("call")["done_on"] == today
    assert family.points("ida") == before + 10
    assert "call" in [m["id"] for m in family.missions_for("ida")]
    assert "call" not in [m["id"] for m in family.missions_for("ida", tomorrow)]
    await family.async_set_mission_done("call", "ida", False)
    assert family.mission("call")["done_on"] is None
