"""Derived rows retain the source of the input that produced them."""
from datetime import datetime, timedelta, timezone
from types import SimpleNamespace

from workers.events_worker import main as events_worker
from workers.events_worker.events_provider import CalendarEvent
from workers.fundamentals_worker import main as fundamentals_worker
from workers.stock_scanner.provenance_columns import _strip


def test_event_risk_keeps_only_contributing_events(monkeypatch):
    written = []
    monkeypatch.setattr(events_worker, "_load_latest_signals", lambda _repo: [{"symbol": "NVDA", "status": "strong_setup"}])
    monkeypatch.setattr(events_worker, "upsert_with_provenance", lambda _client, _table, rows, _key: written.extend(rows))
    day = (datetime.now(timezone.utc) + timedelta(days=1)).date().isoformat()
    event = CalendarEvent("earnings-NVDA", day, "earnings", "NVDA", "Earnings", "high")
    source = {"source_name": "Finnhub calendar documentation", "source_url": "https://finnhub.io/docs/api/earnings-calendar", "read_at": "2026-12-13T00:00:00Z"}
    repo = SimpleNamespace(client=object())

    events_worker._compute_and_persist_event_risks(repo, [SimpleNamespace(symbol="NVDA")], [event], {event.id: source})
    assert written[0]["event_risk"] == "elevated"
    assert written[0]["source_event_ids"] == [event.id]
    assert written[0]["source_url"] == source["source_url"]
    assert written[0]["read_at"] == source["read_at"]

    written.clear()
    events_worker._compute_and_persist_event_risks(repo, [SimpleNamespace(symbol="NVDA")], [], {})
    assert written[0]["event_risk"] == "low"
    assert written[0]["source_event_ids"] is None
    assert written[0]["source_url"] is None


def test_valuation_uses_snapshot_source_and_legacy_strip(monkeypatch):
    written = []
    monkeypatch.setattr(fundamentals_worker, "upsert_with_provenance", lambda _client, _table, row, _key: written.append(row))
    metrics = SimpleNamespace(symbol="NVDA", ev_to_ebitda=12, price_to_sales=5, pe_ratio=20,
        ev_to_revenue=6, fcf_margin=10, rule_of_40=30, valuation_flag="fair",
        growth_durability_flag="stable", quality_score=80)
    source = {"source_name": "Finnhub documentation", "source_url": "https://finnhub.io/docs/api/company-basic-financials", "read_at": "2026-12-13T00:00:00Z"}
    fundamentals_worker._persist_valuation_metrics(SimpleNamespace(client=object()), metrics, datetime.now(timezone.utc), source)
    assert all(written[0][key] == value for key, value in source.items())
    assert "source_url" not in _strip(written[0])
    assert "source_event_ids" not in _strip({"source_event_ids": ["old"], **written[0]})
