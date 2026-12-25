"""PostgREST answers at most 1000 rows per request whatever .limit() says. Reads that must see every row
page through them (board: 1000-row trap), and `limit` caps the total."""
from datetime import date
from types import SimpleNamespace

from workers.emerging_winner.repo import EmergingWinnerRepo
from workers.stock_scanner.supabase_repo import SupabaseRepository, every_row


class _Table:
    """A table of n rows that, like PostgREST, never returns more than 1000 rows to one request."""

    def __init__(self, n):
        self.rows = [{"id": i, "prediction_id": i, "horizon_days": 365} for i in range(n)]
        self.window, self.calls = None, 0

    def select(self, *_a, **_k): return self
    def order(self, *_a, **_k): return self
    def gte(self, *_a, **_k): return self
    def lte(self, *_a, **_k): return self
    def limit(self, *_a, **_k): return self

    def range(self, start, end):
        self.window = (start, min(end, start + 999))
        return self

    def execute(self):
        self.calls += 1
        start, end = self.window
        return SimpleNamespace(data=self.rows[start:end + 1])


def test_every_row_reads_past_1000():
    t = _Table(2500)
    assert len(every_row(lambda: t.select())) == 2500 and t.calls == 3


def test_every_row_stops_at_the_limit():
    t = _Table(5000)
    assert len(every_row(lambda: t.select(), 1500)) == 1500


def test_ledger_reads_see_every_prediction_and_outcome_not_the_newest_1000():
    t = _Table(2600)
    repo = EmergingWinnerRepo.__new__(EmergingWinnerRepo)
    repo.client = SimpleNamespace(table=lambda name: t)
    assert len(repo.fetch_predictions(limit=100000)) == 2600
    t.calls = 0
    assert len(repo.fetch_outcomes(limit=100000)) == 2600


def test_maturation_sees_the_whole_old_ledger():
    t = _Table(1700)
    repo = EmergingWinnerRepo.__new__(EmergingWinnerRepo)
    repo.client = SimpleNamespace(table=lambda name: t)
    assert len(repo.fetch_predictions_before("2025-12-10T23:59:59Z")) == 1700


def test_a_read_that_hits_its_cap_with_more_rows_raises_when_it_must_not_truncate():
    import pytest

    t = _Table(1200)
    with pytest.raises(RuntimeError, match="cap"):
        every_row(lambda: t.select(), 1000, fail_if_truncated=True)
    assert len(every_row(lambda: _Table(1000).select(), 1000, fail_if_truncated=True)) == 1000


def test_event_messages_see_every_date_of_650_companies():
    """Two dates a company is 1,300 rows. The read was cut at 500, and the dates it lost were the latest."""
    t = _Table(1300)
    t.rows = [
        {"event_id": f"earn-N{i % 650:03d}-{day}", "event_date": day, "event_type": "earnings", "ticker": f"N{i % 650:03d}"}
        for i, day in enumerate(["2026-12-23"] * 650 + ["2026-12-30"] * 650)
    ]
    repo = SupabaseRepository.__new__(SupabaseRepository)
    repo.client = SimpleNamespace(table=lambda name: t)
    events = repo.load_company_events_window(date(2026, 12, 22), date(2026, 12, 31))
    assert len(events) == 1300 and len({e["ticker"] for e in events}) == 650
    assert events[-1] == t.rows[-1]
