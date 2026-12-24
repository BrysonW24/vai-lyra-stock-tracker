"""A session the source left out is never passed off as the one before.

Gold and oil on the market strip, and the stored world sessions, measure a session against the
close before it. When a weekday bar comes back with no close between the two, the move spans more
than one session: the change is not known (never zero, never a two-session figure) and the day it
would have been measured from is named. A weekend or a holiday the source did not return is not a
gap. The replies are made up, in the shape Yahoo's chart endpoint answers in.
"""

from datetime import date, datetime, timezone
from zoneinfo import ZoneInfo

from workers.stock_scanner import market_context
from workers.stock_scanner.market_context import _session_change
from workers.world_sessions.sessions import completed_sessions, load_contract, rows_for

NEW_YORK = -18000  # December: UTC-5


def reply(bars: list[tuple[str, float | None]], price: float, traded: str | None = None) -> dict:
    """A chart result with one daily bar per (UTC time, close)."""
    def at(text: str) -> int:
        return int(datetime.fromisoformat(text).replace(tzinfo=timezone.utc).timestamp())

    meta = {"regularMarketPrice": price, "gmtoffset": NEW_YORK}
    if traded:
        meta["regularMarketTime"] = at(traded)
    return {"meta": meta, "timestamp": [at(stamp) for stamp, _ in bars], "indicators": {"quote": [{"close": [c for _, c in bars]}]}}


def test_a_clean_run_is_one_session_s_change() -> None:
    # Tue 8, Wed 9, Thu 10 December 2026.
    change = _session_change(reply([("2026-12-08T14:30", 4000.0), ("2026-12-09T14:30", 4040.0), ("2026-12-10T14:30", 4080.4)], 4080.4))
    assert round(change["change_pct"], 4) == 1.0
    assert change["session_date"] == "2026-12-10"
    assert "measured_from" not in change


def test_a_weekend_is_not_a_gap() -> None:
    # Fri 11 then Mon 14: the source returned no bars between them.
    change = _session_change(reply([("2026-12-10T14:30", 4000.0), ("2026-12-11T14:30", 4040.0), ("2026-12-14T14:30", 4080.4)], 4080.4))
    assert round(change["change_pct"], 4) == 1.0
    assert change["session_date"] == "2026-12-14"


def test_a_holiday_the_source_did_not_return_is_not_a_gap() -> None:
    # Thu 24, then Mon 28: Friday 25 December is simply absent from the reply.
    change = _session_change(reply([("2026-12-23T14:30", 4000.0), ("2026-12-24T14:30", 4040.0), ("2026-12-28T14:30", 4080.4)], 4080.4))
    assert round(change["change_pct"], 4) == 1.0


def test_a_weekend_placeholder_with_no_close_is_not_a_gap() -> None:
    # Futures replies can carry an empty Sunday bar.
    change = _session_change(reply([("2026-12-11T14:30", 4040.0), ("2026-12-13T23:00", None), ("2026-12-14T14:30", 4080.4)], 4080.4))
    assert round(change["change_pct"], 4) == 1.0


def test_a_returned_session_with_no_close_makes_the_change_not_known() -> None:
    # Wed 9 came back with no close: Thu 10 against Tue 8 would be a two-session move.
    change = _session_change(reply([("2026-12-08T14:30", 4000.0), ("2026-12-09T14:30", None), ("2026-12-10T14:30", 4080.4)], 4080.4))
    assert change["change_pct"] is None
    assert change["price"] == 4080.4
    assert change["session_date"] == "2026-12-10"
    assert change["measured_from"] == "2026-12-08"


def test_the_gap_is_seen_when_today_s_own_bar_is_still_forming() -> None:
    # Thu 10 is dated by the last trade (its bar has no close yet); Wed 9 has no close either.
    bars = [("2026-12-08T14:30", 4000.0), ("2026-12-09T14:30", None), ("2026-12-10T14:30", None)]
    change = _session_change(reply(bars, 4080.4, traded="2026-12-10T21:00"))
    assert change["session_date"] == "2026-12-10" and change["settled"] is False
    assert change["change_pct"] is None and change["measured_from"] == "2026-12-08"


def test_today_s_own_forming_bar_alone_is_not_a_gap() -> None:
    bars = [("2026-12-08T14:30", 4000.0), ("2026-12-09T14:30", 4040.0), ("2026-12-10T14:30", None)]
    change = _session_change(reply(bars, 4080.4, traded="2026-12-10T21:00"))
    assert round(change["change_pct"], 4) == 1.0 and change["settled"] is False


def test_an_older_gap_does_not_touch_the_latest_session() -> None:
    bars = [("2026-12-07T14:30", 3900.0), ("2026-12-08T14:30", None), ("2026-12-09T14:30", 4040.0), ("2026-12-10T14:30", 4080.4)]
    assert round(_session_change(reply(bars, 4080.4))["change_pct"], 4) == 1.0


def test_gold_and_oil_reach_the_snapshot_as_not_known_never_zero(monkeypatch) -> None:
    clean = reply([("2026-12-08T14:30", 4000.0), ("2026-12-09T14:30", 4040.0), ("2026-12-10T14:30", 4080.4)], 4080.4)
    holed = reply([("2026-12-08T14:30", 70.0), ("2026-12-09T14:30", None), ("2026-12-10T14:30", 73.5)], 73.5)

    class Answer:
        def __init__(self, result: dict) -> None:
            self.result = result

        def raise_for_status(self) -> None:
            return None

        def json(self) -> dict:
            return {"chart": {"result": [self.result]}}

    monkeypatch.setattr(market_context.requests, "get", lambda url, **_: Answer(holed if "CL=F" in url else clean))
    monkeypatch.setattr(market_context, "_fetch_crypto_btc", lambda: {"price": None, "change_pct": None})
    monkeypatch.setattr(market_context, "_fetch_fear_greed", lambda: (None, None))
    stored = market_context.build_market_context().to_dict()
    assert round(stored["gold_change_pct"], 4) == 1.0
    assert stored["oil_price"] == 73.5
    assert stored["oil_change_pct"] is None


# --- US names: the market calendar decides, both ways ---


def test_us_a_holiday_returned_as_an_empty_bar_does_not_blank_the_next_move() -> None:
    # Fri 25 December 2026 is a full close. The source returns it as a weekday bar with no close.
    bars = [("2026-12-23T14:30", 4000.0), ("2026-12-24T14:30", 4040.0), ("2026-12-25T14:30", None), ("2026-12-28T14:30", 4080.4)]
    assert round(_session_change(reply(bars, 4080.4), us_calendar=True)["change_pct"], 4) == 1.0
    # Judged by the returned bars alone, the same reply cannot be told from a hole.
    assert _session_change(reply(bars, 4080.4))["change_pct"] is None


def test_us_a_trading_day_missing_from_the_reply_is_a_gap() -> None:
    # Wed 9 December 2026 traded, and the reply has no bar for it at all.
    bars = [("2026-12-08T14:30", 4000.0), ("2026-12-10T14:30", 4080.4)]
    change = _session_change(reply(bars, 4080.4), us_calendar=True)
    assert change["change_pct"] is None and change["measured_from"] == "2026-12-08"
    # Without a calendar an absent day reads as a holiday, so the move is still measured across it.
    assert round(_session_change(reply(bars, 4080.4))["change_pct"], 4) == 2.01


def test_us_a_weekend_and_a_clean_run_keep_their_move() -> None:
    clean = [("2026-12-10T14:30", 4000.0), ("2026-12-11T14:30", 4040.0), ("2026-12-14T14:30", 4080.4)]
    assert round(_session_change(reply(clean, 4080.4), us_calendar=True)["change_pct"], 4) == 1.0


def test_us_past_the_calendar_s_last_year_the_returned_bars_decide() -> None:
    # The calendar lists to the end of 2028. Mon 1 January 2029 is absent: not known to be a holiday, so not a gap.
    bars = [("2028-12-29T14:30", 4040.0), ("2029-01-02T14:30", 4080.4)]
    assert round(_session_change(reply(bars, 4080.4), us_calendar=True)["change_pct"], 4) == 1.0


def test_the_strip_uses_the_calendar_for_us_indexes_and_not_for_gold(monkeypatch) -> None:
    # Every symbol gets the same reply, with Wed 9 December absent.
    holed = reply([("2026-12-08T14:30", 4000.0), ("2026-12-10T14:30", 4080.4)], 4080.4)

    class Answer:
        def raise_for_status(self) -> None:
            return None

        def json(self) -> dict:
            return {"chart": {"result": [holed]}}

    monkeypatch.setattr(market_context.requests, "get", lambda url, **_: Answer())
    monkeypatch.setattr(market_context, "_fetch_crypto_btc", lambda: {"price": None, "change_pct": None})
    monkeypatch.setattr(market_context, "_fetch_fear_greed", lambda: (None, None))
    stored = market_context.build_market_context().to_dict()
    for key in ("sp500_change_pct", "nasdaq_change_pct", "ndx_change_pct", "dow_change_pct", "vix_change_pct"):
        assert stored[key] is None, key
    for key in ("gold_change_pct", "oil_change_pct", "yield_10y_change_pct", "axjo_change_pct", "audusd_change_pct"):
        assert round(stored[key], 4) == 2.01, key


def test_the_morning_guide_quote_follows_the_calendar_for_a_us_stock() -> None:
    from workers.stock_scanner.morning_guide import quote_from_chart

    now = datetime(2026, 12, 11, 12, tzinfo=timezone.utc)
    us = {"exchangeTimezoneName": "America/New_York", "instrumentType": "EQUITY"}
    missing = reply([("2026-12-08T14:30", 100.0), ("2026-12-10T14:30", 102.0)], 102.0)
    missing["meta"].update(us)
    quote = quote_from_chart("AAA", missing, now)
    assert quote.price == 102.0 and quote.change_pct is None
    whole = reply([("2026-12-09T14:30", 100.0), ("2026-12-10T14:30", 102.0)], 102.0)
    whole["meta"].update(us)
    assert round(quote_from_chart("AAA", whole, now).change_pct, 4) == 2.0


def test_bitcoin_with_no_24_hour_change_is_not_known_never_zero(monkeypatch) -> None:
    class Answer:
        def __init__(self, body: dict) -> None:
            self.body = body

        def raise_for_status(self) -> None:
            return None

        def json(self) -> dict:
            return self.body

    monkeypatch.setattr(market_context.requests, "get", lambda url, **_: Answer({"bitcoin": {"usd": 91000.0}}))
    assert market_context._fetch_crypto_btc() == {"price": 91000.0, "change_pct": None}
    monkeypatch.setattr(market_context.requests, "get", lambda url, **_: Answer({"bitcoin": {"usd": 91000.0, "usd_24h_change": None}}))
    assert market_context._fetch_crypto_btc()["change_pct"] is None
    # A real move, and a real flat day, are kept as they are.
    monkeypatch.setattr(market_context.requests, "get", lambda url, **_: Answer({"bitcoin": {"usd": 91000.0, "usd_24h_change": -1.25}}))
    assert market_context._fetch_crypto_btc()["change_pct"] == -1.25
    monkeypatch.setattr(market_context.requests, "get", lambda url, **_: Answer({"bitcoin": {"usd": 91000.0, "usd_24h_change": 0.0}}))
    assert market_context._fetch_crypto_btc()["change_pct"] == 0.0


# --- stored world sessions ---

TOKYO = load_contract()["markets"]["JP"]
ZONE = ZoneInfo("Asia/Tokyo")
NIKKEI = {"symbol": "^N225", "kind": "index", "exchange": "JP"}
LATER = datetime(2026, 12, 20, tzinfo=timezone.utc)


def tokyo_chart(days: list[int], closes: list[float | None]) -> dict:
    stamps = [int(datetime(2026, 12, d, 9, tzinfo=ZONE).timestamp()) for d in days]
    return {"meta": {}, "timestamp": stamps, "indicators": {"quote": [{"close": closes}]}}


def moves(days: list[int], closes: list[float | None], instrument: dict = NIKKEI) -> list[tuple]:
    sessions, zone = completed_sessions(tokyo_chart(days, closes), TOKYO, LATER, 30)
    return [(r["session_date"], r["previous_close"], r["change"]) for r in rows_for(instrument, sessions, zone, None, LATER)]


def test_stored_sessions_a_clean_run_and_a_weekend() -> None:
    # Thu 10, Fri 11, Mon 14.
    assert moves([10, 11, 14], [100.0, 110.0, 99.0]) == [("2026-12-10", None, None), ("2026-12-11", 100.0, 10.0), ("2026-12-14", 110.0, -10.0)]


def test_stored_sessions_a_session_with_no_close_is_not_bridged() -> None:
    # Wed 9 returned empty: Thu 10 has no previous close and no change; Fri 11 is whole again.
    assert moves([8, 9, 10, 11], [100.0, None, 121.0, 110.0]) == [
        ("2026-12-08", None, None),
        ("2026-12-10", None, None),
        ("2026-12-11", 121.0, round((110.0 / 121.0 - 1) * 100, 4)),
    ]


def test_stored_sessions_a_rate_in_points_is_not_bridged_either() -> None:
    rows = moves([8, 9, 10], [4.0, None, 4.3], {"symbol": "^TNX", "kind": "rate"})
    assert rows[-1] == ("2026-12-10", None, None)


def test_stored_sessions_an_empty_weekend_bar_is_not_a_gap() -> None:
    # Fri 11, an empty Sunday 13, Mon 14.
    assert moves([11, 13, 14], [100.0, None, 110.0])[-1] == ("2026-12-14", 100.0, 10.0)


def test_stored_sessions_dates_are_the_market_s_own() -> None:
    sessions, _ = completed_sessions(tokyo_chart([8, 9, 10], [100.0, None, 121.0]), TOKYO, LATER, 30)
    assert [(s.session_date, s.after_gap) for s in sessions] == [(date(2026, 12, 8), False), (date(2026, 12, 10), True)]


SP500 = {"symbol": "^GSPC", "kind": "index", "exchange": "US"}
NEW_YORK_MARKET = load_contract()["markets"]["US"]


def us_moves(days: list[int], closes: list[float | None]) -> list[tuple]:
    zone = ZoneInfo("America/New_York")
    stamps = [int(datetime(2026, 12, d, 10, tzinfo=zone).timestamp()) for d in days]
    chart = {"meta": {}, "timestamp": stamps, "indicators": {"quote": [{"close": closes}]}}
    sessions, name = completed_sessions(chart, NEW_YORK_MARKET, datetime(2026, 12, 30, tzinfo=timezone.utc), 30, us_calendar=True)
    return [(r["session_date"], r["previous_close"], r["change"]) for r in rows_for(SP500, sessions, name, None, LATER)]


def test_stored_us_sessions_christmas_is_not_a_gap_and_a_missing_trading_day_is() -> None:
    # Thu 24, an empty Fri 25 (closed), Mon 28: Monday is measured from Thursday.
    assert us_moves([24, 25, 28], [100.0, None, 110.0])[-1] == ("2026-12-28", 100.0, 10.0)
    # Tue 8, then Thu 10 with Wed 9 absent: Thursday is not measured from Tuesday.
    assert us_moves([8, 10, 11], [100.0, 121.0, 110.0])[1:] == [("2026-12-10", None, None), ("2026-12-11", 121.0, round((110.0 / 121.0 - 1) * 100, 4))]


def test_the_world_job_reads_us_names_by_the_calendar() -> None:
    from types import SimpleNamespace

    from workers.world_sessions import main as job

    class Table:
        def __init__(self, store: list) -> None:
            self.store = store

        def __getattr__(self, name):
            return lambda *args, **kwargs: self

        def upsert(self, rows, **kwargs):
            self.store.extend(rows)
            return self

        def execute(self):
            return SimpleNamespace(data=[])

    store: list = []
    client = SimpleNamespace(table=lambda name: Table(store))
    zone = ZoneInfo("America/New_York")
    stamps = [int(datetime(2026, 12, d, 10, tzinfo=zone).timestamp()) for d in (8, 10)]
    chart = {"meta": {}, "timestamp": stamps, "indicators": {"quote": [{"close": [100.0, 121.0]}]}}
    contract = {"settle_minutes": 30, "markets": {"US": NEW_YORK_MARKET}, "instruments": [SP500]}
    job.record(client, contract, datetime(2026, 12, 30, tzinfo=timezone.utc), fetch=lambda symbol: chart)
    assert [(r["session_date"], r["previous_close"], r["change"]) for r in store] == [("2026-12-08", None, None), ("2026-12-10", None, None)]
