"""The efficacy ledger counts every outcome, however many there are (row 538).

Both reads behind the nightly rebuild stopped at 20,000 rows, so once signal_outcomes or stock_signal_scores
passed that the ledger under-counted and only a log line said so (Nightly Maintenance runs 48887261564 and
48660468827). The fake below is a PostgREST table: it honours the range and sends at most 1000 rows a
response, as the real one does.
"""

from types import SimpleNamespace

from workers.stock_scanner.efficacy_job import rebuild_component_efficacy

ROWS = 20_050  # past the old 20,000 cap


class Query:
    def __init__(self, table):
        self.table, self.window = table, None

    def select(self, *_a, **_k):
        return self

    def order(self, *_a, **_k):
        return self

    def range(self, start, end):
        self.window = (start, end)
        return self

    def upsert(self, rows, **_k):
        self.table.upserted.extend(rows)
        return self

    def execute(self):
        if self.window is None:
            return SimpleNamespace(data=[])
        start, end = self.window
        return SimpleNamespace(data=self.table.rows[start:end + 1][:1000])


class Table:
    def __init__(self, rows=()):
        self.rows, self.upserted = list(rows), []


class Client:
    def __init__(self, tables):
        self.tables = tables

    def table(self, name):
        return Query(self.tables[name])


def database(n):
    keys = [(f"S{i % 40:02d}", f"2026-{1 + i % 12:02d}-01T{i % 24:02d}:00:00+00:00#{i}") for i in range(n)]
    keys.sort()
    outcomes = [{"symbol": s, "signal_candle_time": t, "return_5d": 1.0 if i % 2 else -1.0, "return_20d": None}
                for i, (s, t) in enumerate(keys)]
    scores = [{"symbol": s, "candle_time": t, "strategy_code": "momentum_recovery_v1", "rsi_score": i % 30,
               "macd_score": 10, "price_location_score": 10, "trend_score": 10, "volume_score": 10}
              for i, (s, t) in enumerate(keys)]
    return {"signal_outcomes": Table(outcomes), "stock_signal_scores": Table(scores), "component_efficacy": Table()}


def test_every_outcome_past_20000_is_counted_in_the_ledger():
    tables = database(ROWS)
    written = rebuild_component_efficacy(SimpleNamespace(client=Client(tables)))
    ledger = tables["component_efficacy"].upserted
    assert written == len(ledger) > 0
    for component in ("rsi", "macd", "price_location", "trend", "volume"):
        counted = sum(row["n"] for row in ledger if row["component"] == component and row["horizon"] == "5d")
        assert counted == ROWS, component


def test_the_win_rate_is_taken_over_every_row_not_the_first_20000():
    tables = database(ROWS)
    rebuild_component_efficacy(SimpleNamespace(client=Client(tables)))
    (macd,) = [row for row in tables["component_efficacy"].upserted if row["component"] == "macd" and row["horizon"] == "5d"]
    wins = sum(1 for row in tables["signal_outcomes"].rows if row["return_5d"] > 0)
    assert macd["n"] == ROWS and macd["win_rate"] == round(wins / ROWS, 4)
