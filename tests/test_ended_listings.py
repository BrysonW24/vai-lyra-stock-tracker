"""A name that was bought, renamed or switched off is never priced by a message, and the message says why.
Kestrel Launch (KSTL) and Old Harbour (OLDH) are made up."""

from __future__ import annotations

from datetime import date, datetime, timedelta, timezone
from types import SimpleNamespace

import pytest

from tests.test_daily_read import _FakeClient
from tests.test_morning_guide import MORNING, harness  # noqa: F401 - a pytest fixture
from workers.stock_scanner import ended_listings, morning_guide as mg, price_watch as pw, reader_guide as rg
from workers.stock_scanner.models import PortfolioPosition
from workers.stock_scanner.review_job import ReviewTarget, compose_review, portfolio_performance_for_user
from workers.stock_scanner.supabase_repo import SupabaseRepository

NOW = datetime(2026, 12, 22, 23, 0, tzinfo=timezone.utc)  # Tue 22 Dec, 18:00 in New York


@pytest.fixture
def ended(monkeypatch):
    monkeypatch.setattr(ended_listings, "ENDED", {"OLDH": {"symbol": "OLDH", "ended": "2026-10-05", "short": "Bought by Kestrel Launch, 5 Oct 2026"}})


def test_the_guide_never_asks_for_the_price_of_an_ended_name_and_says_why(harness, ended):  # noqa: F811
    harness.db["portfolio_positions"] += [{"symbol": s, "user_id": "user-1", "is_active": True, "stop_loss_price": 90} for s in ("OLDH", "KSTL")]
    harness.db["stock_tickers"].append({"symbol": "KSTL", "is_active": False, "scan_enabled": False})
    asked: list[str] = []

    def quote(symbol, now):
        asked.append(symbol)
        # The letters answer for another security, as a reused ticker does.
        return harness.quote(symbol, now) or mg.Quote(symbol, 10.05, -41.0, date(2026, 10, 6), True, True)

    def earnings(symbol, today):
        asked.append(symbol)

    assert mg.run(now=MORNING, quote_fn=quote, earnings_fn=earnings) == 0
    assert set(asked) == {"NVDA", "QQQ"}
    message = harness.sent[0]["message"]
    assert "- OLDH: Bought by Kestrel Launch, 5 Oct 2026, so not priced" in message
    assert "- KSTL: No longer covered by Lyra, so not priced" in message
    assert "10.05" not in message
    assert "No quote came back" not in message


def test_the_hand_checked_names_stand_when_the_database_cannot_be_read(ended):
    def broken(_table):
        raise ConnectionError("down")

    assert ended_listings.retired_symbols(SimpleNamespace(table=broken)) == {"OLDH"}


def test_a_readers_messages_leave_ended_names_out(ended):
    asked: list[str] = []
    settings = SimpleNamespace(default_timeframe="1h")
    client = _FakeClient({"stock_tickers": [], "market_context_snapshots": []})
    quote = lambda symbol, now: asked.append(symbol) or mg.Quote(symbol, 10.0, 1.0, date(2026, 12, 21), True)  # noqa: E731
    market = rg._Market(client, settings, NOW, quote, lambda symbol, day: asked.append(symbol) or day, history=object())
    assert set(market.quotes(["KSTL", "OLDH"])) == {"KSTL"}
    assert set(market.earnings(["KSTL", "OLDH"], date(2026, 12, 22))) == {"KSTL"}
    assert asked == ["KSTL", "KSTL"]


def test_an_old_close_is_not_what_a_name_is_worth_now():
    now = datetime.now(timezone.utc)
    bars = {"OLDH": (80.0, now - timedelta(days=80)), "KSTL": (12.0, now - timedelta(days=4))}

    class Query:
        """One table that honours the name and the oldest time asked for."""

        symbol, since = "", datetime.min.replace(tzinfo=timezone.utc)

        def eq(self, column, value):
            self.symbol = value if column == "symbol" else self.symbol
            return self

        def gte(self, _column, value):
            self.since = datetime.fromisoformat(value)
            return self

        def __getattr__(self, _name):
            return lambda *_a, **_k: self

        def execute(self):
            close, at = bars[self.symbol]
            return SimpleNamespace(data=[{"close": close}] if at >= self.since else [])

    repo = SupabaseRepository.__new__(SupabaseRepository)
    repo.client = SimpleNamespace(table=lambda _name: Query())
    assert repo.latest_close("OLDH", "1h") is None
    assert repo.latest_close("KSTL", "1h") == 12.0


@pytest.mark.parametrize(
    ("last", "now", "count"),
    [
        (date(2026, 12, 22), NOW, 0),
        (date(2026, 12, 21), NOW, 1),
        (date(2026, 12, 21), NOW - timedelta(hours=3), 0),  # 15:00 in New York: today's session is not over
        (date(2026, 12, 24), datetime(2026, 12, 28, 14, 0, tzinfo=timezone.utc), 0),  # Christmas Day, then a weekend
        (date(2026, 12, 15), NOW, 5),
    ],
)
def test_only_ended_us_sessions_count(last, now, count):
    assert pw.sessions_since(last, now) == count


def test_a_quiet_name_is_named_on_the_fifth_day_and_every_fifth_after(monkeypatch):
    def row(symbol, last, **more):
        return {"symbol": symbol, "is_active": True, "scan_enabled": True, "stock_candles": [{"candle_time": f"{last}T19:30:00+00:00"}] if last else [], **more}

    rows = [
        row("KSTL", "2026-12-22"),
        row("FIVE", "2026-12-15"),
        row("SIXX", "2026-12-14"),
        row("TENN", "2026-12-08"),
        row("NEWB", None, created_at="2026-12-21T01:00:00+00:00"),
        row("NONE", None, created_at="2026-12-15T15:00:00+00:00"),
    ]
    assert pw.quiet_names(rows, NOW) == {"FIVE": 5, "SIXX": 6, "TENN": 10, "NONE": 5}

    class Query:
        def __getattr__(self, _name):
            return lambda *_a, **_k: self

        def execute(self):
            return SimpleNamespace(data=rows)

    monkeypatch.setattr(pw, "load_settings", lambda: SimpleNamespace(default_timeframe="1h"))
    monkeypatch.setattr(pw, "SupabaseRepository", lambda _settings: SimpleNamespace(client=SimpleNamespace(table=lambda _t: Query())))
    assert pw.run(NOW) == ["no-price-for-5-trading-days:FIVE", "no-price-for-10-trading-days:TENN", "no-price-for-5-trading-days:NONE"]


class ReviewRepo:
    """Stored closes by day; KSTL still trades, and OLDH's letters went on to be another security's."""

    BARS = {
        "KSTL": [(datetime(2026, 9, 1, tzinfo=timezone.utc), 100.0), (datetime(2026, 12, 30, tzinfo=timezone.utc), 110.0)],
        "OLDH": [(datetime(2026, 9, 1, 14, tzinfo=timezone.utc), 50.0), (datetime(2026, 10, 2, 19, 30, tzinfo=timezone.utc), 60.0), (datetime(2026, 12, 30, tzinfo=timezone.utc), 9.0)],
    }

    def __init__(self, *lots):
        self.lots = [PortfolioPosition(id=str(i), symbol=symbol, **{"quantity": 1, "average_buy_price": 40, "purchase_date": bought, **(more[0] if more else {})}) for i, (symbol, bought, *more) in enumerate(lots)]

    def load_portfolio_positions(self, _user):
        return self.lots

    def first_close_at_or_after(self, symbol, _timeframe, start):
        return next((close for at, close in self.BARS[symbol] if at >= start), None)

    def latest_close(self, symbol, _timeframe):
        assert symbol != "OLDH", "an ended name's newest price is not its own"
        return self.BARS[symbol][-1][1]

    def last_close_between(self, symbol, _timeframe, start, end):
        return next(((at, close) for at, close in reversed(self.BARS[symbol]) if start <= at < end), None)


class SplitsUnderOtherLetters:
    def splits(self, symbol):
        assert symbol != "OLDH", "the letters may be another security's, and so may its splits"
        return []

    def close_on(self, _symbol, _day):
        return None


def review(start, *lots):
    performance = portfolio_performance_for_user(ReviewRepo(*lots), SimpleNamespace(default_timeframe="1h"), "u1", start, SplitsUnderOtherLetters())
    return performance, compose_review(ReviewTarget("yearly_review", "2026", "2026", start), performance)


def test_a_review_counts_an_ended_name_to_its_last_real_day_and_says_why(ended):
    performance, (_, body, payload) = review(datetime(2026, 1, 1, tzinfo=timezone.utc), ("KSTL", "2025-05-01"), ("OLDH", "2025-05-01"))
    # 100 to 110 and 50 to 60 is 150 to 170, never 150 to 119.
    assert performance.performance_pct == pytest.approx(13.333, abs=0.001)
    words = "OLDH counted to 2 Oct 2026 - bought by Kestrel Launch, 5 Oct 2026"
    assert words in body and words in payload["left_out"]
    assert "no stored price data" not in body


@pytest.mark.parametrize(
    ("start", "bought"),
    [
        (datetime(2026, 12, 1, tzinfo=timezone.utc), "2025-05-01"),  # it ended before the month began
        (datetime(2026, 1, 1, tzinfo=timezone.utc), "2026-11-02"),  # saved as bought after the company had gone
    ],
)
def test_a_review_with_no_real_price_for_an_ended_name_leaves_it_out_and_says_why(ended, start, bought):
    performance, (_, body, _payload) = review(start, ("OLDH", bought))
    assert performance.performance_pct is None
    assert "OLDH left out - bought by Kestrel Launch, 5 Oct 2026" in body
    assert "Add your holdings" not in body


@pytest.mark.parametrize(
    ("bought", "saved", "reason"),
    [
        (None, {"created_at": "2026-03-01T00:00:00+00:00"}, "1 position left out - no buy day saved"),
        ("2026-03-01", {"average_buy_price": None}, "1 position left out - no cost saved"),
    ],
)
@pytest.mark.parametrize("others", [(("KSTL", "2025-05-01"),), ()])
def test_a_review_never_says_counted_for_an_ended_name_it_left_out(ended, bought, saved, reason, others):
    performance, (_, body, _payload) = review(datetime(2026, 1, 1, tzinfo=timezone.utc), *others, ("OLDH", bought, saved))
    # The return is the other holding's alone, or there is none.
    assert performance.performance_pct == (pytest.approx(10.0) if others else None)
    assert "counted to" not in body
    assert f"{reason}, OLDH: bought by Kestrel Launch, 5 Oct 2026" in body


def test_a_review_that_can_measure_nothing_still_says_the_ended_name_was_left_out(ended):
    performance, (_, body, _payload) = review(datetime(2026, 1, 1, tzinfo=timezone.utc), ("OLDH", "2025-05-01", {"quantity": 0}))
    assert performance.performance_pct is None
    assert "OLDH left out - bought by Kestrel Launch, 5 Oct 2026" in body and "counted to" not in body


def test_a_price_that_comes_back_under_another_companys_name_is_not_shown(harness, monkeypatch):  # noqa: F811
    for row in harness.db["stock_tickers"]:
        if row["symbol"] == "NVDA":
            row["company_name"] = "Kestrel Launch"
    quote = mg.Quote("NVDA", 104.0, 4.0, date(2026, 10, 6), True, name="Old Harbour & Sons Trust")
    assert mg.run(now=MORNING, quote_fn=lambda symbol, now: quote if symbol == "NVDA" else harness.quote(symbol, now), earnings_fn=harness.earnings) == 0
    message = harness.sent[0]["message"]
    assert "- NVDA: the price source now calls it Old Harbour &amp; Sons Trust, so not priced" in message
    assert "$104.00" not in message and "No quote came back" not in message


@pytest.mark.parametrize(("company", "name"), [("Kestrel Launch", "Kestrel Launch Systems, Inc."), ("", "Old Harbour Trust"), ("Kestrel Launch", "")])
def test_a_quote_stands_when_the_names_agree_or_there_is_nothing_to_compare(company, name):
    quote = mg.Quote("KSTL", 12.0, 1.0, date(2026, 12, 21), True, name=name)
    assert mg.same_company(quote, company) is quote


def test_every_listing_says_what_happened_when_and_who_says_so():
    from workers.stock_scanner.ended_listings import CONTRACT
    import json

    for row in json.loads(CONTRACT.read_text(encoding="utf-8"))["listings"]:
        day = date.fromisoformat(row["ended"])
        assert f"{day.day} {day:%b %Y}" in row["short"] and f"{day.day} {day:%b %Y}" in row["sentence"]
        assert row["source"]["url"].startswith("https://") and row["source"]["name"]
