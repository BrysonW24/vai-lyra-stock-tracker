"""Row 389: an earnings date that moves leaves one row, not two."""
from datetime import date

from workers.events_worker.main import drop_moved_earnings


class Query:
    def __init__(self, rows):
        self.rows, self.filters, self.deleted, self._delete = rows, [], [], False

    def select(self, *_):
        return self

    def eq(self, col, val):
        self.filters.append(("eq", col, val)); return self

    def gte(self, col, val):
        self.filters.append(("gte", col, val)); return self

    def lte(self, col, val):
        self.filters.append(("lte", col, val)); return self

    def delete(self):
        self._delete = True; return self

    def in_(self, col, vals):
        self.deleted.extend(vals); return self

    def execute(self):
        return type("R", (), {"data": [] if self._delete else self.rows})()


class Client:
    def __init__(self, rows):
        self.q = Query(rows)

    def table(self, name):
        assert name == "company_events"
        return self.q


def test_the_old_row_of_a_moved_earnings_date_is_dropped_and_the_listed_ones_stay():
    stored = [{"event_id": "earnings-NVDA-2026-12-20"}, {"event_id": "earnings-NVDA-2026-12-18"}, {"event_id": "earnings-AAPL-2026-12-22"}]
    client = Client(stored)
    removed = drop_moved_earnings(client, {"earnings-NVDA-2026-12-18", "earnings-AAPL-2026-12-22"}, 30, today=date(2026, 12, 11))
    assert removed == 1 and client.q.deleted == ["earnings-NVDA-2026-12-20"]
    assert ("eq", "event_type", "earnings") in client.q.filters and ("gte", "event_date", "2026-12-11") in client.q.filters


def test_an_empty_pull_never_wipes_the_calendar():
    client = Client([{"event_id": "earnings-NVDA-2026-12-20"}])
    assert drop_moved_earnings(client, set(), 30, today=date(2026, 12, 11)) == 0
    assert client.q.deleted == []
