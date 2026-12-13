"""Large scout and review windows must read beyond PostgREST's first response."""
from datetime import datetime, timezone
from types import SimpleNamespace

from workers.scout.main import _load_recent_unmapped
from workers.scout.gapminer import mine_content_gaps
from workers.stock_scanner.content_judge import reviewed_ids
from workers.stock_scanner.daily_read import load_read_runs
from workers.emerging_winner.institutional_source import load_changes


class CappedTable:
    def __init__(self, rows):
        self.rows = rows
        self.calls = 0
        self.window = (0, 999)

    def select(self, *_a): return self
    def eq(self, *_a): return self
    def in_(self, *_a): return self
    def is_(self, *_a): return self
    def gte(self, *_a): return self
    def order(self, *_a, **_k): return self
    def range(self, start, end):
        self.window = (start, min(end, start + 999))
        return self
    def execute(self):
        self.calls += 1
        start, end = self.window
        return SimpleNamespace(data=self.rows[start:end + 1])


def test_scout_unmapped_window_reads_page_two() -> None:
    rows = [
        {"id": str(i), "source_id": "source", "source_kind": "rss", "url": None,
         "title": f"Story {i}", "summary": "", "published_at": None}
        for i in range(1500)
    ]
    table = CappedTable(rows)
    repo = SimpleNamespace(client=SimpleNamespace(table=lambda _name: table))
    items = _load_recent_unmapped(repo)
    assert len(items) == 1500
    assert items[-1].id == "1499"
    assert table.calls == 2


def test_review_dedupe_reads_page_two() -> None:
    rows = [
        {"id": str(i), "user_id": "operator", "input_payload": {"generation_id": f"g{i}"}}
        for i in range(1500)
    ]
    table = CappedTable(rows)
    client = SimpleNamespace(table=lambda _name: table)
    ids = reviewed_ids(client, datetime(2026, 12, 10, tzinfo=timezone.utc), "operator")
    assert len(ids) == 1500
    assert "g1499" in ids
    assert table.calls == 2


def test_chat_gap_window_reads_page_two() -> None:
    table = CappedTable([{"id": str(i), "user_id": "reader", "content": ""} for i in range(1500)])
    repo = SimpleNamespace(client=SimpleNamespace(table=lambda _name: table))
    assert mine_content_gaps(repo) == 0
    assert table.calls == 2


def test_daily_read_ledger_sees_a_prior_run_beyond_page_one() -> None:
    table = CappedTable([{"id": str(i), "job_name": "daily_read", "started_at": "2026-12-11T00:00:00Z", "status": "success", "payload": {}} for i in range(1500)])
    rows = load_read_runs(SimpleNamespace(table=lambda _name: table), datetime(2026, 12, 10, tzinfo=timezone.utc))
    assert len(rows) == 1500 and rows[-1]["id"] == "1499"
    assert table.calls == 2


def test_institutional_changes_read_beyond_first_page() -> None:
    table = CappedTable([{"manager_id": f"m{i}", "period_end": "2026-09-30", "positions": []} for i in range(1500)])
    assert load_changes(SimpleNamespace(table=lambda _name: table)) == {}
    assert table.calls == 2
