"""The Updates page draws rows from the same session facts the published words are written from
(src/lib/updates/session-view.ts). Both read one fixture, so their counting rules cannot drift."""

from __future__ import annotations

import json
from pathlib import Path

import pytest

import workers.stock_scanner.daily_read as dr
from tests.test_daily_read import _settings

FIXTURE = json.loads((Path(__file__).parent / "fixtures" / "session_view_rows.json").read_text())


def test_the_worker_counts_the_shared_rows_as_the_page_does() -> None:
    expected = FIXTURE["expected"]
    facts = dr.build_facts(FIXTURE["rows"], _settings(), daily=True)
    assert facts is not None

    moves = [t for t in facts.tickers if t.day_pct is not None]
    by_day = sorted(moves, key=lambda t: t.day_pct, reverse=True)
    strong = sorted((t for t in facts.tickers if t.status == "strong_setup"), key=lambda t: (-t.score, t.symbol))

    assert [len(facts.tickers), facts.up, facts.down, facts.flat] == [expected[k] for k in ("names", "up", "down", "flat")]
    assert facts.median_day_pct == pytest.approx(expected["middle"], abs=0.005)
    assert [t.symbol for t in strong] == expected["strong"]
    assert [t.symbol for t in facts.newly_strong] == expected["new"]
    assert sorted(t.symbol for t in facts.lost_strong) == sorted(expected["left"])
    assert [t.symbol for t in by_day if t.day_pct >= dr.FLAT_BAND_PCT][:5] == expected["rises"]
    assert [t.symbol for t in reversed(by_day) if t.day_pct <= -dr.FLAT_BAND_PCT][:5] == expected["falls"]
    assert [[dr.group_name(g.category).lower(), round(g.mean_pct, 2)] for g in facts.group_moves] == [
        [name.lower(), mean] for name, mean in expected["groups"]
    ]
