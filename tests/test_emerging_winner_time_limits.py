"""A slow source costs the nightly scan its own part, never the whole night (21 Dec 2026: nothing was stored)."""

from __future__ import annotations

import pytest

import workers.emerging_winner.feature_source as feature_source
import workers.emerging_winner.main as ew_main
import workers.emerging_winner.regime_source as regime_source
import workers.emerging_winner.submissions_source as submissions_source
import workers.emerging_winner.universe_source as universe_source
import workers.emerging_winner.usaspending_source as usaspending_source

NAMES = [f"N{i}" for i in range(40)]


@pytest.fixture
def scan(monkeypatch):
    """The real scan over 40 names with every source stubbed; `clock` is moved by the stubs."""
    clock = {"now": 0.0, "government": 0.0, "name": 0.0}
    asked: list[int] = []

    def government(cik, *_a, **_k):
        asked.append(cik)
        clock["now"] += clock["government"]
        return {"available": True, "award_count_2y": 1, "obligations_2y_usd": 1.0}

    def features(sym, *, government, **_k):
        clock["now"] += clock["name"]
        return {"symbol": sym, **({"government": government} if government else {})}

    monkeypatch.setenv("EW_FORM4", "0")
    monkeypatch.setattr(ew_main.time, "monotonic", lambda: clock["now"])
    monkeypatch.setattr("workers.stock_scanner.market_data.create_provider", lambda _name: object())
    monkeypatch.setattr(regime_source, "current_regime", lambda _provider: None)
    monkeypatch.setattr(universe_source, "theme_by_symbol", dict)
    monkeypatch.setattr(universe_source, "cik_by_symbol", lambda: {name: i for i, name in enumerate(NAMES)})
    monkeypatch.setattr(universe_source, "load_market_pools", dict)
    monkeypatch.setattr(universe_source, "coverage_note", lambda *_a, **_k: "")
    monkeypatch.setattr(universe_source, "load_candidate_symbols", lambda **_k: NAMES)
    monkeypatch.setattr(universe_source, "company_names_by_symbol", lambda _cache: {name: {"cik": i, "title": name} for i, name in enumerate(NAMES)})
    monkeypatch.setattr(submissions_source, "load_submissions_bundle", lambda *_a: None)
    monkeypatch.setattr(usaspending_source, "government_features", government)
    monkeypatch.setattr(feature_source, "assemble_features", features)
    return clock, asked


def test_a_quick_night_reads_every_name_and_its_awards(scan):
    clock, asked = scan
    clock.update(government=1.0, name=1.0)
    found = ew_main.load_real_candidates(limit=40)
    assert [name for name, _ in found] == NAMES and len(asked) == 40
    assert all("government" in feats for _, feats in found)


def test_slow_awards_are_given_up_on_and_every_name_is_still_scored(scan):
    clock, asked = scan
    clock.update(government=60.0, name=1.0)
    found = ew_main.load_real_candidates(limit=40)
    assert [name for name, _ in found] == NAMES
    assert len(asked) == ew_main.GOVERNMENT_SECONDS // 60
    # The rest say nothing about awards: not measured, never "none".
    assert ["government" in feats for _, feats in found] == [True] * len(asked) + [False] * (40 - len(asked))


def test_a_slow_night_stops_in_time_to_store_what_it_read(scan, capsys):
    clock, _asked = scan
    clock.update(name=60.0)
    found = ew_main.load_real_candidates(limit=40)
    assert len(found) == ew_main.SCAN_SECONDS // 60
    assert "22 of 40 names read" in capsys.readouterr().out


def test_the_scan_leaves_the_nightly_job_time_to_finish():
    import re

    workflow = open(".github/workflows/nightly-maintenance.yml", encoding="utf-8").read()
    job = workflow[workflow.index("\n  emerging-winner:"):]
    minutes = int(re.search(r"timeout-minutes: (\d+)", job).group(1))
    assert ew_main.SCAN_SECONDS / 60 <= minutes - 6
