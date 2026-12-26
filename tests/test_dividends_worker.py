"""Dividends worker: one row per ex-date with its source, a failed name is counted not fatal, repeats rewrite."""
from datetime import date, datetime, timezone

from workers.dividends.main import SOURCE_NAME, record, rows_for, source_url

NOW = datetime(2026, 12, 10, 22, 10, tzinfo=timezone.utc)


class _Table:
    def __init__(self, sink): self.sink = sink
    def upsert(self, rows, on_conflict=None):
        self.sink.append((rows, on_conflict)); return self
    def execute(self): return self


class _Client:
    def __init__(self): self.writes = []
    def table(self, name):
        assert name == "dividends"
        return _Table(self.writes)


def test_rows_carry_source_name_url_and_time_read_and_drop_old_or_empty():
    rows = rows_for("CBA.AX", [(date(2026, 8, 20), 2.6), (date(2020, 1, 1), 1.0), (date(2026, 2, 1), 0.0)], "AUD", since=date(2023, 12, 10), read_at=NOW)
    assert [r["ex_date"] for r in rows] == ["2026-08-20"]
    assert rows[0].items() >= {"source_name": SOURCE_NAME, "source_url": source_url("CBA.AX"), "currency": "AUD"}.items()
    assert rows[0]["read_at"] == NOW.isoformat()


def test_one_failed_name_does_not_stop_the_rest_and_no_dividends_is_not_a_failure():
    def fetch(symbol):
        if symbol == "BAD":
            raise RuntimeError("provider said no")
        return ([(date(2026, 9, 1), 0.5)] if symbol == "AAA" else []), "USD"

    client = _Client()
    written, failed, another = record(client, ["AAA", "BAD", "ZERO"], fetch=fetch, now=NOW)
    assert (written, failed, another) == (1, ["BAD"], 0)
    assert client.writes[0][1] == "symbol,ex_date"
