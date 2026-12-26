"""Row 333: single-name moves, drawdowns and scheduled events, on real stored row shapes."""

import logging
import sys
from datetime import date, datetime, timedelta, timezone
from types import SimpleNamespace

import pandas as pd
import pytest

from workers.market_events import main as job
from workers.market_events.detect import describe, load_contract
from workers.market_events.names import daily_closes, detect_name, region_of
from workers.market_events.scheduled import scheduled_events
from workers.stock_scanner.splits import YahooSplits

CONTRACT = load_contract()
RULES = CONTRACT["names"]
READ_SPLITS = YahooSplits.splits  # the suite swaps it out (conftest.py)
NOW = datetime(2026, 12, 9, 23, 0, tzinfo=timezone.utc)  # 6pm in New York: Wednesday 9 December is final


def bars(day: str, close: float, count: int = 7, hour: int = 14) -> list[dict]:
    """A stock_candles day: hourly rows (candle_time UTC, close, source, created_at), US session in winter."""
    return [
        {"candle_time": f"{day}T{hour + n:02d}:30:00+00:00", "close": close if n == count - 1 else close - 0.1, "source": "yfinance", "created_at": f"{day}T22:00:00+00:00"}
        for n in range(count)
    ]


def history(closes: list[float], start: date = date(2026, 11, 2)) -> list[dict]:
    rows, day = [], start
    for close in closes:
        while day.weekday() >= 5:
            day += timedelta(days=1)
        rows += bars(day.isoformat(), close)
        day += timedelta(days=1)
    return rows


def closes_for(values: list[float], now: datetime = NOW) -> list[dict]:
    return daily_closes("NVDA", history(values), now, RULES["min_bars_per_session"])


def test_a_session_counts_only_when_finished_and_with_enough_bars() -> None:
    rows = bars("2026-12-08", 100.0) + bars("2026-12-09", 90.0) + bars("2026-12-07", 99.0, count=2)
    early = datetime(2026, 12, 9, 15, 0, tzinfo=timezone.utc)  # 10am in New York, session still open
    assert [d["date"] for d in daily_closes("NVDA", rows, early, 3)] == ["2026-12-08"]  # 9th unfinished, 7th too few bars
    assert [d["date"] for d in daily_closes("NVDA", rows, NOW, 3)] == ["2026-12-08", "2026-12-09"]


def test_the_close_is_the_last_bar_of_the_exchange_date() -> None:
    day = daily_closes("NVDA", bars("2026-12-08", 100.0), NOW, 3)[0]
    assert day["close"] == 100.0 and day["bars"] == 7 and day["read_at"] == "2026-12-08T22:00:00+00:00"


def test_an_eight_percent_one_day_move_is_an_event_in_either_direction() -> None:
    down = detect_name("NVDA", closes_for([100, 100, 91.9]), RULES, "2026-11-01")
    assert [(e["kind"], e["direction"], e["move_pct"], e["threshold_pct"]) for e in down] == [("name_move", "down", -8.1, 8.0)]
    up = detect_name("NVDA", closes_for([100, 100, 108.5]), RULES, "2026-11-01")
    assert up[0]["direction"] == "up" and up[0]["strength"] > 1


def test_a_move_under_the_line_is_nothing_and_old_days_are_left_alone() -> None:
    assert detect_name("NVDA", closes_for([100, 100, 92.5]), RULES, "2026-11-01") == []
    assert detect_name("NVDA", closes_for([100, 100, 91.0]), RULES, "2026-12-30") == []


def test_a_drawdown_fires_once_on_the_day_the_line_is_first_crossed() -> None:
    values = [100.0] * 19 + [90.0, 84.0, 83.0, 82.0]  # 20 sessions of high 100, then slide
    events = [e for e in detect_name("NVDA", closes_for(values), RULES, "2026-11-01") if e["kind"] == "drawdown"]
    assert len(events) == 1  # first crossed at 84 (16% under); 83 and 82 do not repeat it
    assert events[0]["move_pct"] == -16.0 and events[0]["evidence"]["high_close"] == 100.0


def test_a_name_with_fewer_sessions_than_the_window_has_no_drawdown() -> None:
    assert [e for e in detect_name("NVDA", closes_for([100, 100, 80]), RULES, "2026-11-01") if e["kind"] == "drawdown"] == []


def test_regions_follow_the_listing() -> None:
    assert (region_of("NVDA"), region_of("CBA.AX"), region_of("ASML.AS"), region_of("2330.TW")) == ("us", "asia", "europe", "asia")


def test_the_reason_lines_say_what_happened_and_never_why() -> None:
    move = detect_name("NVDA", closes_for([100, 100, 91.9]), RULES, "2026-11-01")[0]
    move.update(thread_day=1)
    text = describe(CONTRACT, move, {"NVDA"})
    assert text == "NVDA moved 8.1% in one session (fell from 100.00 to 91.90) on Wednesday 4 November; Lyra flags 8% or more. On your list: NVDA."
    values = [100.0] * 19 + [90.0, 84.0]
    draw = [e for e in detect_name("NVDA", closes_for(values), RULES, "2026-11-01") if e["kind"] == "drawdown"][0]
    draw.update(thread_day=1)
    assert "16.0% below its highest close of the last 20 sessions" in describe(CONTRACT, draw) and "Lyra flags 15% or more" in describe(CONTRACT, draw)
    assert not any(word in text.lower() for word in ("because", "should", "buy", "sell"))


EARN = {"event_id": "earn-NVDA-2026-12-10", "event_date": "2026-12-10", "event_type": "earnings", "ticker": "NVDA", "title": "NVDA earnings"}
DIV = {"symbol": "KO", "ex_date": "2026-12-10", "amount": 0.51, "currency": "USD", "source_name": "Yahoo Finance dividend history", "source_url": "https://finance.yahoo.com/quote/KO/history/", "read_at": "2026-12-09T22:10:00+00:00"}


def test_scheduled_events_appear_the_day_before_and_the_day_itself_from_sources_already_read() -> None:
    day_before = date(2026, 12, 7)  # RBA decides on the 8th
    rows = scheduled_events(day_before, "2026-12-07T08:00:00+00:00", 1, [], [], {"NVDA"})
    assert [(r["subject"], r["session_date"], r["region"]) for r in rows] == [("rba-decision", "2026-12-08", "asia")]
    assert rows[0]["source_url"].startswith("https://www.rba.gov.au/") and rows[0]["read_at"] == "2026-12-07T08:00:00+00:00"
    fed = scheduled_events(date(2026, 12, 8), "t", 1, [], [], set())
    assert {r["subject"] for r in fed} == {"rba-decision", "fomc-decision"}  # RBA that day, the Fed the next
    assert scheduled_events(date(2026, 12, 5), "t", 1, [], [], set()) == []


def test_earnings_and_ex_dividend_rows_are_for_the_shared_universe_only() -> None:
    rows = scheduled_events(date(2026, 12, 9), "t", 1, [EARN, {**EARN, "ticker": "PRIV", "event_id": "x"}], [DIV, {**DIV, "symbol": "PRIV"}], {"NVDA", "KO"})
    assert sorted(r["subject"] for r in rows if r["subject"] != "fomc-decision") == ["earnings:NVDA", "ex-dividend:KO"]  # the 9th is also a Fed day
    by = {r["subject"]: r for r in rows}
    assert by["ex-dividend:KO"]["read_at"] == DIV["read_at"] and by["ex-dividend:KO"]["source_name"] == DIV["source_name"]
    assert by["earnings:NVDA"]["kind"] == "scheduled" and by["earnings:NVDA"]["direction"] is None
    assert describe(CONTRACT, {**by["earnings:NVDA"]}) == "NVDA is due to report earnings on Thursday 10 December. Companies can move the date."
    assert describe(CONTRACT, {**by["ex-dividend:KO"]}).startswith("KO goes ex-dividend on Thursday 10 December")
    assert describe(CONTRACT, scheduled_events(date(2026, 12, 7), "t", 1, [], [], set())[0]) == "RBA interest rate decision is due on Tuesday 8 December."


class Query:
    def __init__(self, store, name):
        self.store, self.name, self.deleted, self.window, self.filters = store, name, False, None, []

    def select(self, *_): return self
    def eq(self, *a): self.store.setdefault("filters", []).append(a); self.filters.append(a); return self
    def neq(self, *a): self.store.setdefault("neq", []).append(a); return self
    def in_(self, *_): return self
    def gte(self, *_): return self
    def lte(self, *_): return self
    def order(self, *_): return self
    def limit(self, *_): return self
    def range(self, a, b): self.window = (a, b); return self
    def delete(self): self.deleted = True; self.store.setdefault("deletes", []).append(self.name); return self
    def upsert(self, row, on_conflict=None): self.store.setdefault("written", []).append(row); return self

    def execute(self):
        rows = self.store.get("tables", {}).get(self.name, [])
        rows = [r for r in rows if all(r.get(key, value) == value for key, value in self.filters)]
        if self.window:
            rows = rows[self.window[0]:self.window[1] + 1]
        return type("R", (), {"data": rows})()


class Client:
    def __init__(self, tables): self.store = {"tables": tables}
    def table(self, name): return Query(self.store, name)


def test_the_job_writes_scheduled_rows_and_drops_an_earnings_date_the_company_moved() -> None:
    client = Client({"company_events": [EARN], "dividends": [DIV], "stock_tickers": [{"symbol": "NVDA"}, {"symbol": "KO"}], "market_events": []})
    now = datetime(2026, 12, 9, 22, 0, tzinfo=timezone.utc)
    assert job.write_scheduled(client, CONTRACT, now) == 3  # the Fed decision on the 9th, earnings, ex-dividend
    written = {r["id"] for r in client.store["written"]}
    assert written == {"scheduled:fomc-decision:2026-12-09", "scheduled:earnings:NVDA:2026-12-10", "scheduled:ex-dividend:KO:2026-12-10"}
    assert client.store["deletes"] == ["market_events"]  # only the earnings subject clears its older future date
    assert ("subject", "earnings:NVDA") in client.store["filters"]


@pytest.mark.parametrize(
    ("now_called", "said"),
    [
        ("Coca-Cola Company (The)", True),
        ("Kestrel Ordnance Limited", False),
        ("", True),  # the source sent no name
        (None, True),  # the source did not answer
    ],
)
def test_a_dividend_saved_for_a_ticker_that_is_now_another_company_is_not_announced(monkeypatch, caplog, capsys, now_called, said) -> None:
    asked = []

    def listing(symbol):
        asked.append(symbol)
        days = [] if now_called is None else [0.0]
        frame = pd.DataFrame({"Stock Splits": days}, index=pd.to_datetime(["2026-12-08"][: len(days)]))

        def history(**_):
            # It names what it is asked for, as yfinance does.
            logging.getLogger("yfinance").error("$%s: possibly delisted", symbol)
            print(f"checking {symbol}")
            return frame

        return SimpleNamespace(history=history, _price_history=SimpleNamespace(_history_metadata={"longName": now_called}))

    monkeypatch.setattr(YahooSplits, "splits", READ_SPLITS)
    monkeypatch.setitem(sys.modules, "yfinance", SimpleNamespace(Ticker=listing))
    tickers = [{"symbol": "KO", "company_name": "Coca-Cola"}, {"symbol": "NVDA", "company_name": "NVIDIA"}]
    client = Client({"company_events": [EARN], "dividends": [DIV, {**DIV, "symbol": "PRIV"}], "stock_tickers": tickers, "market_events": []})
    with caplog.at_level(logging.INFO):
        job.write_scheduled(client, CONTRACT, datetime(2026, 12, 9, 22, 0, tzinfo=timezone.utc))
    subjects = {row["subject"] for row in client.store["written"]}
    assert ("ex-dividend:KO" in subjects) is said
    assert {"fomc-decision", "earnings:NVDA"} <= subjects  # the rest is still written
    # A notice already saved is never deleted: the readers leave it out while the ticker is refused.
    assert ("subject", "ex-dividend:KO") not in client.store["filters"]
    assert asked == ["KO"]  # only a scanned name with a dividend due
    shown = capsys.readouterr()
    assert "KO" not in caplog.text + shown.out + shown.err  # the job's log is public
    assert logging.root.manager.disable == 0


def test_only_the_scanned_universe_is_read_for_name_moves() -> None:
    candles = history([100, 100, 91.9], start=date(2026, 12, 3))  # 3, 4 and 7 December
    client = Client({"stock_tickers": [{"symbol": "NVDA"}], "stock_candles": candles})
    events = job.name_events(client, CONTRACT, NOW)
    assert [e["id"] for e in events] == ["name_move:NVDA:2026-12-07"]
    assert ("is_active", True) in client.store["filters"] and ("scan_enabled", True) in client.store["filters"]


def test_a_name_only_a_reader_added_never_enters_market_events() -> None:
    """Added names sit in stock_tickers with scanning off: no move, drawdown or scheduled row may be made for them."""
    added = "PRIVATE"
    candles = [{**row, "symbol": added} for row in history([100, 100, 91.9], start=date(2026, 12, 3))]
    tables = {
        "stock_tickers": [{"symbol": added, "is_active": True, "scan_enabled": False}, {"symbol": "NVDA", "is_active": True, "scan_enabled": True}],
        "stock_candles": candles,
        "company_events": [{**EARN, "ticker": added}],
        "dividends": [{**DIV, "symbol": added}],
        "market_events": [],
    }
    client = Client(tables)
    assert job.name_events(client, CONTRACT, NOW) == []
    now = datetime(2026, 12, 9, 22, 0, tzinfo=timezone.utc)
    job.write_scheduled(client, CONTRACT, now)
    written = client.store.get("written", [])
    assert all(added not in row["id"] and added not in (row["tickers"] or []) for row in written)
    assert {row["subject"] for row in written} == {"fomc-decision"}  # dates for everyone, nothing about the added name


def test_no_scheduled_row_goes_out_without_a_source_name_and_link() -> None:
    rows = scheduled_events(date(2026, 12, 9), "t", 1, [EARN], [{**DIV, "source_name": None, "source_url": None}], {"NVDA", "KO"})
    assert rows and all(row["source_name"] and row["source_url"] and row["read_at"] for row in rows)


def test_one_kind_failing_never_loses_another_and_is_named() -> None:
    from unittest import mock

    now = datetime(2026, 12, 9, 22, 0, tzinfo=timezone.utc)
    client = Client({"stock_tickers": [], "company_events": [], "dividends": [], "market_events": [], "world_sessions": []})

    def refused(*_a, **_k):
        raise RuntimeError("new row for relation market_events violates check constraint")

    with mock.patch.object(job, "record_names", refused):
        done, failed = job.run_kinds(client, CONTRACT, now)
    assert set(failed) == {"name_move_and_drawdown"} and "violates check constraint" in failed["name_move_and_drawdown"]
    assert "index_and_theme" in done and done["scheduled"] >= 1  # the Fed decision on the 9th was still written
    with mock.patch.object(job, "write_scheduled", refused), mock.patch.object(job, "record", refused):
        done, failed = job.run_kinds(client, CONTRACT, now)
    assert set(failed) == {"index_and_theme", "scheduled"} and done == {"name_move_and_drawdown": 0}
