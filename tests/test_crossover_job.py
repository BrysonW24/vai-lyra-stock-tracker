"""Row 526: the nightly job turns stored rows into readings, the engine finds crossovers, the table is rewritten."""
from datetime import date, timedelta

import pytest

from workers.crossover.engine import Weight
from workers.crossover.main import load_readings, record, to_row, window_reading
from workers.crossover.engine import find_crossovers, Source
from workers.stock_scanner.same_company import AnotherCompany
from workers.stock_scanner.splits import YahooSplits

TODAY = date(2026, 12, 11)
SRC = [Source("Example", "https://example.org/a", "2026-12-10T00:00:00Z")]


def days_with_burst(burst, quiet_every=9, span=70):
    quiet = [TODAY - timedelta(days=20 + n) for n in range(0, span, quiet_every)]
    return quiet + [TODAY - timedelta(days=n) for n in range(burst)]


def test_a_burst_over_a_quiet_baseline_is_unusual_and_a_flat_name_is_not_measured():
    assert window_reading("news", "NVDA", days_with_burst(9), SRC, TODAY).z >= 2
    flat = [TODAY - timedelta(days=n) for n in range(80)]  # one item every day: no spread, nothing to compare against
    assert window_reading("news", "FLAT", flat, SRC, TODAY) is None
    assert window_reading("news", "NONE", [TODAY - timedelta(days=60)], SRC, TODAY) is None


def test_two_families_unusual_on_one_name_make_a_row_that_lists_its_sources():
    readings = [window_reading("news", "NVDA", days_with_burst(9), SRC, TODAY), window_reading("tape", "NVDA", days_with_burst(8), SRC, TODAY)]
    found = find_crossovers([r for r in readings if r], {"NVDA": [Weight("government", "award", 1.25)]}, TODAY.isoformat())
    assert len(found) == 1
    row = to_row(found[0], TODAY)
    assert row["id"] == "symbol:NVDA" and row["k"] == 2
    assert all(f["sources"][0]["url"] == "https://example.org/a" for f in row["families"])
    assert "unusually active" in row["description"] and "buy" not in row["description"].lower()


class _Table:
    def __init__(self, stored):
        self.stored, self.upserted, self.deleted = stored, None, []

    def select(self, *_):
        return self

    def execute(self):
        return type("R", (), {"data": self.stored})()

    def upsert(self, rows, on_conflict=None):
        self.upserted = rows
        return self

    def delete(self):
        return self

    def in_(self, _col, vals):
        self.deleted.extend(vals)
        return self


class _Client:
    def __init__(self, stored):
        self.t = _Table(stored)

    def table(self, _name):
        return self.t


def test_the_table_is_rewritten_to_tonights_crossovers_and_departed_ones_deleted():
    rows = [{"id": "symbol:NVDA"}]
    client = _Client([{"id": "symbol:NVDA"}, {"id": "symbol:OLD"}])
    assert record(client, rows) == 1
    assert client.t.upserted == rows and client.t.deleted == ["symbol:OLD"]


def test_this_weeks_contract_list_does_not_count_an_award_twice():
    class Rows:
        def __init__(self, rows):
            self.rows = rows

        def __getattr__(self, _name):
            return lambda *a, **k: self

        def execute(self):
            return type("R", (), {"data": self.rows})()

    award = {"id": "usa-1", "kind": "contract", "tickers": ["LMT"], "award_date": TODAY.isoformat(), "source_url": "https://example.org/a"}
    client = type("C", (), {"table": lambda _self, name: Rows([award, {**award, "id": "new-1", "kind": "new_contract"}, {**award, "id": "small-1", "kind": "small_contract"}] if name == "gov_awards" else [])})()
    _, weights = load_readings(client, TODAY, {})
    assert len(weights["LMT"]) == 1


class _Tables:
    """Each table's own rows, whatever is asked of it."""

    def __init__(self, tables):
        self.tables = tables

    def table(self, name):
        class Rows:
            def __getattr__(_self, _name):
                return lambda *a, **k: _self

            def execute(_self):
                return type("R", (), {"data": self.tables.get(name, [])})()

        return Rows()


@pytest.mark.parametrize(
    ("answer", "names", "counted"),
    [
        (None, "Coca-Cola", True),  # the same company, or allowed again after a wrong refusal
        (AnotherCompany("KO"), "Coca-Cola", False),
        (RuntimeError("timed out"), "Coca-Cola", False),  # not checked, so not counted as sure
        (None, None, False),  # no saved name to compare with
    ],
)
def test_an_ex_dividend_notice_counts_only_for_a_ticker_known_to_be_the_same_company(monkeypatch, answer, names, counted):
    asked = []

    def splits(_self, symbol):
        asked.append(symbol)
        if answer:
            raise answer
        return []

    monkeypatch.setattr(YahooSplits, "splits", splits)
    row = {"tickers": ["KO"], "source_name": "Example", "source_url": "https://example.org/a", "read_at": "2026-12-10T00:00:00Z"}
    moves = [{**row, "id": f"m{n}", "subject": "KO", "session_date": day.isoformat()} for n, day in enumerate(days_with_burst(8))]
    notice = {**row, "id": "x", "subject": "ex-dividend:KO", "session_date": TODAY.isoformat()}
    old = {**notice, "id": "y", "tickers": ["PEP"], "subject": "ex-dividend:PEP", "session_date": (TODAY - timedelta(days=40)).isoformat()}
    client = _Tables({"market_events": [*moves, notice, old], "stock_tickers": [{"symbol": "KO", "company_name": names}]})
    [reading] = [r for r in load_readings(client, TODAY, {})[0] if r.subject == "KO"]
    assert reading.text == f"{9 if counted else 8} in the last 14 days"  # the moves count either way
    assert asked == (["KO"] if names else [])  # never an old notice
