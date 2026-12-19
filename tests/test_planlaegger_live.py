"""Planlæggeren together (0.69.0): ops, own and shared plans, live messages, presence, pictures and links."""

from __future__ import annotations

from typing import Any
from unittest.mock import patch

from homeassistant.core import HomeAssistant
import pytest
from pytest_homeassistant_custom_component.common import MockConfigEntry
from pytest_homeassistant_custom_component.typing import ClientSessionGenerator, WebSocketGenerator

from custom_components.hverdagsro import planfiles, trips
from custom_components.hverdagsro.collab import apply_ops, describe, news_text
from custom_components.hverdagsro.schema import vol
from custom_components.hverdagsro.validation import validate_plan

BASE: dict[str, Any] = {
    "id": "p1",
    "title": "Weekend",
    "days": [{"id": "d1", "name": "Lørdag"}],
    "blocks": [
        {"id": "b1", "type": "list", "items": [{"id": "i1", "text": "Kage"}, {"id": "i2", "text": "Saft"}]},
        {"id": "b2", "type": "p", "text": "Hej"},
    ],
}


def test_apply_ops() -> None:
    plan = validate_plan(BASE)
    new = apply_ops(
        plan,
        [
            {"op": "item", "block": "b1", "item": {"id": "i3", "text": "Is"}, "after": "i1"},
            {"op": "item", "block": "b1", "item": {"id": "i2", "done": True}},
            {"op": "block", "block": {"id": "b3", "type": "budget", "budget": {"people": 4}}, "after": ""},
            {"op": "block", "block": {"id": "b2", "text": "Hej igen", "items": [{"id": "x"}]}},
            {"op": "item_move", "block": "b1", "id": "i1", "after": None},
            {"op": "day", "day": {"id": "d2", "name": "Søndag"}},
            {"op": "plan", "set": {"title": "Weekend!"}},
        ],
        can_share=False,
    )
    assert plan["title"] == "Weekend"  # the given plan is untouched
    assert [b["id"] for b in new["blocks"]] == ["b3", "b1", "b2"]
    assert [i["id"] for i in new["blocks"][1]["items"]] == ["i3", "i2", "i1"]
    assert new["blocks"][1]["items"][1]["done"] is True
    assert new["blocks"][2]["text"] == "Hej igen" and new["blocks"][2]["items"] == []
    assert validate_plan(new)["blocks"][0]["budget"] == {"people": 4, "days": None, "limit": None}
    with pytest.raises(PermissionError):
        apply_ops(plan, [{"op": "plan", "set": {"shared": ["ida"]}}], can_share=False)
    with pytest.raises(ValueError):
        apply_ops(plan, [{"op": "sudo"}], can_share=True)
    gone = apply_ops(new, [{"op": "day_del", "id": "d1"}, {"op": "block_del", "id": "b3"}], can_share=False)
    assert [d["id"] for d in gone["days"]] == ["d2"] and len(gone["blocks"]) == 2


def test_new_fields() -> None:
    plan = validate_plan(
        {
            "id": "p2",
            "owner": "anna",
            "shared": ["ida"],
            "blocks": [
                {
                    "id": "b",
                    "type": "budget",
                    "budget": {"people": "4", "limit": "8.000"},
                    "items": [
                        {"id": "i", "text": "Badeland", "price": 150, "unit": "person", "link": "https://x.dk/a"},
                        {"id": "j", "text": "GPU", "price": 4800, "alt": {"text": "B", "price": 6900}, "pick": "b"},
                    ],
                },
                {"id": "t", "type": "table", "table": {"rows": [["A", "B"], ["1"]]}},
                {"id": "m", "type": "image", "image": {"id": "a" * 24, "caption": "Bordet"}},
                {"id": "l", "type": "link", "link": {"url": "https://arla.dk", "title": "Risalamande"}},
                {"id": "s", "type": "time", "items": [{"id": "k", "text": "And", "time": "12:00", "offset": -1}]},
            ],
        }
    )
    assert plan["owner"] == "anna" and plan["shared"] == ["ida"]
    assert plan["blocks"][0]["items"][0]["unit"] == "person"
    assert plan["blocks"][0]["items"][1]["alt"] == {"text": "B", "price": 6900}
    assert plan["blocks"][1]["table"]["rows"] == [["A", "B"], ["1", ""]]
    assert plan["blocks"][4]["items"][0]["offset"] == -1
    with pytest.raises(vol.Invalid):
        validate_plan({"id": "x", "blocks": [{"id": "b", "type": "link", "link": {"url": "javascript:alert(1)"}}]})
    with pytest.raises(vol.Invalid):
        validate_plan({"id": "x", "blocks": [{"id": "b", "type": "image", "image": {"id": "../etc"}}]})


def test_describe_and_news() -> None:
    old = validate_plan(BASE)
    new = apply_ops(
        old,
        [
            {"op": "item", "block": "b1", "item": {"id": "i3", "text": "Fløde"}},
            {"op": "item", "block": "b1", "item": {"id": "i4", "text": "Rødkål"}},
            {"op": "item", "block": "b1", "item": {"id": "i1", "done": True}},
            {"op": "item_del", "block": "b1", "id": "i2"},
        ],
        can_share=False,
    )
    changes = describe(old, new)
    assert set(changes["added"].values()) == {"Fløde", "Rødkål"}
    assert changes["ticked"] == {"i1": "Kage"} and changes["removed"] == {"i2": "Saft"}
    text = news_text("Katrine", changes)
    assert text.startswith("Katrine tilføjede fløde og rødkål")
    assert "satte kryds ved kage" in text and "slettede saft" in text
    assert news_text("X", describe(old, old)) == ""


async def test_own_and_shared(
    hass: HomeAssistant,
    init_integration: MockConfigEntry,
    hass_ws_client: WebSocketGenerator,
    hass_read_only_access_token: str,
) -> None:
    family = init_integration.runtime_data
    anna = await hass_ws_client(hass)
    ida = await hass_ws_client(hass, hass_read_only_access_token)
    # Ida makes her own plan; she can't make the family's
    await ida.send_json(
        {"id": 1, "type": "hverdagsro/planner/create", "plan": {"id": "mine", "title": "Min", "owner": "ida"}}
    )
    msg = await ida.receive_json()
    assert msg["success"]
    await ida.send_json({"id": 2, "type": "hverdagsro/planner/create", "plan": {"id": "fam", "title": "Fam"}})
    assert (await ida.receive_json())["error"]["code"] == "not_allowed"
    # Anna doesn't see Ida's own plan, and her save of the section keeps it
    assert [p["id"] for p in family.panel_state(None)["planner"]["plans"]] == []
    await anna.send_json({"id": 3, "type": "hverdagsro/state"})
    state = (await anna.receive_json())["result"]
    assert state["planner"]["plans"] == []
    await anna.send_json({"id": 4, "type": "hverdagsro/save", "section": "planner", "value": {"plans": []}})
    assert (await anna.receive_json())["success"]
    assert [p["id"] for p in family.data["planner"]["plans"]] == ["mine"]
    # Anna can't edit it; Ida shares it with Anna, who then gets a message and may edit
    await anna.send_json(
        {"id": 5, "type": "hverdagsro/planner/ops", "plan": "mine", "ops": [{"op": "plan", "set": {"title": "x"}}]}
    )
    assert (await anna.receive_json())["error"]["code"] == "not_allowed"
    with patch.object(family.notifier, "send") as send, patch.object(family.notifier, "wants", return_value=True):
        await ida.send_json(
            {
                "id": 6,
                "type": "hverdagsro/planner/ops",
                "plan": "mine",
                "ops": [{"op": "plan", "set": {"shared": ["anna"]}}],
            }
        )
        assert (await ida.receive_json())["success"]
        assert send.call_args[0][0]["id"] == "anna" and "delte planen" in send.call_args[0][2]
    await anna.send_json(
        {
            "id": 7,
            "type": "hverdagsro/planner/ops",
            "plan": "mine",
            "ops": [{"op": "block", "block": {"id": "b", "type": "list", "items": [{"id": "i", "text": "Is"}]}}],
        }
    )
    assert (await anna.receive_json())["success"]
    plan = family.data["planner"]["plans"][0]
    assert plan["blocks"][0]["items"][0]["text"] == "Is" and plan["edited"]["by"] == "anna"
    # Anna can't take the plan over or delete it; Ida can delete it
    await anna.send_json(
        {"id": 8, "type": "hverdagsro/planner/ops", "plan": "mine", "ops": [{"op": "plan", "set": {"owner": "anna"}}]}
    )
    assert (await anna.receive_json())["error"]["code"] == "not_allowed"
    await anna.send_json({"id": 9, "type": "hverdagsro/planner/delete", "plan": "mine"})
    assert (await anna.receive_json())["error"]["code"] == "not_allowed"
    await ida.send_json({"id": 10, "type": "hverdagsro/planner/delete", "plan": "mine"})
    assert (await ida.receive_json())["success"]
    assert family.data["planner"]["plans"] == []


async def _answer(ws: Any, msg_id: int, events: list[dict[str, Any]] | None = None) -> dict[str, Any]:
    """The answer to a command; events that come before it are kept."""
    while True:
        msg = await ws.receive_json()
        if msg.get("type") == "result" and msg.get("id") == msg_id:
            return dict(msg)
        if events is not None and msg.get("type") == "event":
            events.append(msg["event"])


async def test_live(
    hass: HomeAssistant,
    init_integration: MockConfigEntry,
    hass_ws_client: WebSocketGenerator,
    hass_read_only_access_token: str,
) -> None:
    family = init_integration.runtime_data
    anna = await hass_ws_client(hass)
    ida = await hass_ws_client(hass, hass_read_only_access_token)
    await anna.send_json({"id": 1, "type": "hverdagsro/planner/create", "plan": {**BASE}, "client": "annaclient"})
    assert (await _answer(anna, 1))["success"]
    events: list[dict[str, Any]] = []
    await ida.send_json({"id": 2, "type": "hverdagsro/planner/subscribe", "client": "idaclient"})
    assert (await _answer(ida, 2))["success"]
    hello = (await ida.receive_json())["event"]
    assert hello["t"] == "hello" and [p["id"] for p in hello["planner"]["plans"]] == ["p1"]
    # Anna edits: Ida gets the plan as it is now
    await anna.send_json(
        {
            "id": 3,
            "type": "hverdagsro/planner/ops",
            "plan": "p1",
            "client": "annaclient",
            "ops": [{"op": "item", "block": "b1", "item": {"id": "i1", "text": "Kage med is"}}],
        }
    )
    assert (await _answer(anna, 3))["success"]
    event = (await ida.receive_json())["event"]
    assert event["t"] == "plan" and event["by"] == "anna" and event["client"] == "annaclient"
    assert event["plan"]["blocks"][0]["items"][0]["text"] == "Kage med is"
    # Ida is in the plan: presence is sent; she ticks (everybody may tick the family's plans)
    await ida.send_json(
        {"id": 4, "type": "hverdagsro/planner/presence", "client": "idaclient", "plan": "p1", "line": "i1"}
    )
    assert (await _answer(ida, 4, events))["success"]
    seen = [e for e in events if e["t"] == "presence"]
    assert seen and seen[-1]["people"][0]["member"] == "ida" and seen[-1]["people"][0]["line"] == "i1"
    assert family.hub.present("p1") == {"ida"}
    await ida.send_json({"id": 5, "type": "hverdagsro/planner/check", "plan": "p1", "item": "i2", "done": True})
    assert (await _answer(ida, 5, events))["success"]
    # Ida can't edit the family's plan
    await ida.send_json(
        {"id": 6, "type": "hverdagsro/planner/ops", "plan": "p1", "ops": [{"op": "plan", "set": {"title": "x"}}]}
    )
    assert (await _answer(ida, 6, events))["error"]["code"] == "not_allowed"


async def test_places_and_links(
    hass: HomeAssistant, init_integration: MockConfigEntry, hass_ws_client: WebSocketGenerator
) -> None:
    client = await hass_ws_client(hass)
    found = [{"name": "Stranden", "sub": "Byen", "lat": 55.1, "lon": 9.1, "km": 12}]
    with patch.object(trips, "places", return_value=found):
        await client.send_json({"id": 1, "type": "hverdagsro/planner/places", "q": "Stra"})
        msg = await client.receive_json()
    assert msg["result"] == found
    with patch.object(planfiles, "link_card", return_value={"title": "Opskrift", "site": "arla.dk"}):
        await client.send_json({"id": 2, "type": "hverdagsro/planner/link", "url": "https://arla.dk/x"})
        msg = await client.receive_json()
    assert msg["result"]["site"] == "arla.dk"
    with patch.object(planfiles, "link_card", side_effect=planfiles.LinkError("Adresser på hjemmenettet hentes ikke")):
        await client.send_json({"id": 3, "type": "hverdagsro/planner/link", "url": "http://192.168.1.1/"})
        msg = await client.receive_json()
    assert msg["error"]["code"] == "no_link"
    page = '<html><head><title>Ignored</title><meta property="og:title" content="Risalamande &amp; kirsebær"></head></html>'
    assert planfiles.read_card(page, "www.arla.dk") == {"title": "Risalamande & kirsebær", "site": "arla.dk"}
    with pytest.raises(planfiles.LinkError):
        await planfiles._public(hass, "127.0.0.1", 80)


async def test_pictures(
    hass: HomeAssistant, init_integration: MockConfigEntry, hass_client: ClientSessionGenerator
) -> None:
    family = init_integration.runtime_data
    client = await hass_client()
    resp = await client.post("/api/hverdagsro/planner/image", data=b"not a picture")
    assert resp.status == 400
    png = b"\x89PNG\r\n\x1a\n" + b"\x00" * 64
    resp = await client.post("/api/hverdagsro/planner/image", data=png)
    assert resp.status == 200
    image_id = (await resp.json())["id"]
    # not in a plan yet: not served
    resp = await client.get(f"/api/hverdagsro/planner/image/{image_id}")
    assert resp.status == 404
    family.data["planner"]["plans"].append(
        validate_plan(
            {"id": "pics", "title": "Billeder", "blocks": [{"id": "b", "type": "image", "image": {"id": image_id}}]}
        )
    )
    resp = await client.get(f"/api/hverdagsro/planner/image/{image_id}")
    assert resp.status == 200 and (await resp.read()) == png
    assert planfiles.kind_of(b"GIF89a....") == "gif" and planfiles.kind_of(b"<svg") is None
    await hass.async_add_executor_job(planfiles.remove_all, hass)
