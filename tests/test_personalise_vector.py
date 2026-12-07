"""The worker's cut of a briefing, pinned to the vector the app's copy is tested against.

contracts/updates/personalise-vector.json was generated from `briefing_subscribers.personalise`;
src/lib/updates/__tests__/personalise.test.ts runs the app's `personalise` over the same cases.
If this test fails, the Python function changed: regenerate the vector only on purpose, and the
app's test then shows whether the two still agree."""
from __future__ import annotations

import json
from pathlib import Path

import pytest

from workers.stock_scanner.briefing_guard import parse_item
from workers.stock_scanner.briefing_subscribers import Subscriber, personalise

VECTOR = json.loads((Path(__file__).resolve().parents[1] / "contracts" / "updates" / "personalise-vector.json").read_text(encoding="utf-8"))
ITEMS = [parse_item(raw) for raw in VECTOR["items"]]


def test_every_item_in_the_vector_parses():
    assert all(ITEMS) and len(ITEMS) == len(VECTOR["items"])


@pytest.mark.parametrize("case", VECTOR["cases"], ids=[case["name"] for case in VECTOR["cases"]])
def test_personalise_reproduces_the_vector(case):
    reader = case["reader"]
    subscriber = Subscriber(id="x", token="t", channel="telegram", email="", chat_id="1", topics=tuple(reader["topics"]), holdings=tuple(reader["holdings"]))
    cut = personalise(ITEMS, subscriber)
    assert {
        "holdings_items": [item.headline for item in cut.holdings_items],
        "topic_items": [item.headline for item in cut.topic_items],
        "matched": list(cut.matched),
        "note": cut.note,
        "themes_first": list(cut.themes_first),
        "desks": list(cut.desks),
    } == case["expected"]
