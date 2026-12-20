"""Formatting inside a line and lines stepped in (0.73.0): kept, cleaned, and dropped when the words change."""

from __future__ import annotations

from custom_components.hverdagsro.collab import apply_ops
from custom_components.hverdagsro.validation import validate_plan


def _plan() -> dict:
    return validate_plan(
        {
            "id": "p1",
            "title": "Jul",
            "blocks": [
                {"id": "b1", "type": "p", "text": "Bestil anden i god tid", "fmt": [[15, 22, "b"]]},
                {
                    "id": "b2",
                    "type": "list",
                    "items": [{"id": "i1", "text": "Pynte træet", "lv": 1, "fmt": [[0, 5, "i"]]}],
                },
            ],
        }
    )


def test_fmt_kept_and_cleaned() -> None:
    plan = _plan()
    assert plan["blocks"][0]["fmt"] == [[15, 22, "b"]]
    assert plan["blocks"][1]["items"][0]["lv"] == 1
    # unknown kinds, empty ranges and links that are not addresses go; a good link stays
    plan = validate_plan(
        {
            "id": "p1",
            "blocks": [
                {
                    "id": "b1",
                    "type": "p",
                    "text": "Se her",
                    "fmt": [
                        [0, 2, "x"],
                        [3, 3, "b"],
                        [0, 2, "a", "javascript:alert(1)"],
                        [3, 6, "a", "https://example.com"],
                    ],
                }
            ],
        }
    )
    assert plan["blocks"][0]["fmt"] == [[3, 6, "a", "https://example.com"]]
    # a plan from before has no fmt or lv
    old = validate_plan({"id": "p1", "blocks": [{"id": "b1", "type": "p", "text": "Hej"}]})
    assert "fmt" not in old["blocks"][0] and "lv" not in old["blocks"][0]


def test_fmt_follows_the_words() -> None:
    plan = _plan()
    # new words with their formatting
    new = apply_ops(
        plan, [{"op": "block", "block": {"id": "b1", "text": "Bestil and", "fmt": [[0, 6, "b"]]}}], can_share=True
    )
    assert new["blocks"][0]["fmt"] == [[0, 6, "b"]]
    # new words without formatting (an older app): the old ranges would not fit, so they go
    new = apply_ops(plan, [{"op": "block", "block": {"id": "b1", "text": "Bestil and"}}], can_share=True)
    assert "fmt" not in new["blocks"][0]
    new = apply_ops(plan, [{"op": "item", "block": "b2", "item": {"id": "i1", "text": "Pynt"}}], can_share=True)
    assert "fmt" not in new["blocks"][1]["items"][0]
    assert new["blocks"][1]["items"][0]["lv"] == 1
    # back to the left edge: no lv kept
    new = apply_ops(plan, [{"op": "item", "block": "b2", "item": {"id": "i1", "lv": 0}}], can_share=True)
    assert "lv" not in new["blocks"][1]["items"][0]
    assert validate_plan(new)["blocks"][1]["items"][0]["fmt"] == [[0, 5, "i"]]
