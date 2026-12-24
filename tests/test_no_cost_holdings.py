"""A holding with nothing recorded as paid has a value and no gain, in every worker."""

from datetime import date, datetime, timezone
from types import SimpleNamespace as NS

from workers.stock_scanner.alert_engine import portfolio_alert_decisions
from workers.stock_scanner.cgt_radar import cgt_notices_for, compose_cgt_notice
from workers.stock_scanner.daily_read import holdings_facts
from workers.stock_scanner.digest_job import with_weekly_performance
from workers.stock_scanner.portfolio_engine import calculate_portfolio_overlays
from workers.stock_scanner.review_job import ReviewTarget, compose_review, compute_portfolio_performance
from workers.stock_scanner.supabase_repo import SupabaseRepository

NOW = datetime(2026, 12, 4, 21, 0, tzinfo=timezone.utc)
WEEK = date(2026, 11, 28)


def load(*rows):
    """Positions as the database read gives them."""

    class Query:
        def select(self, *_):
            return self

        def eq(self, *_):
            return self

        def execute(self):
            return NS(data=list(rows))

    repo = SupabaseRepository.__new__(SupabaseRepository)
    repo.client = NS(table=lambda _name: Query())
    return repo.load_portfolio_positions("u1")


def row(cost, fee=9.5, id="a", bought="2025-12-20"):
    return {"id": id, "symbol": "NVDA", "quantity": 10, "average_buy_price": cost, "brokerage_fee": fee, "purchase_date": bought, "user_id": "u1"}


def overlays(*positions):
    indicator = NS(close=150.0, rsi_14=80.0, candle_time=NOW)
    signal = NS(signal_status="neutral", signal_score=50.0, action_state="hold")
    return calculate_portfolio_overlays(list(positions), {"NVDA": indicator}, {"NVDA": signal})


def test_the_read_keeps_null_as_null():
    missing, zero, paid = load(row(None), row(0), row(100))
    assert missing.average_buy_price is None and zero.average_buy_price is None
    assert paid.average_buy_price == 100.0


def test_the_overlay_stores_value_and_no_gain():
    (overlay,) = overlays(*load(row(None)))
    record = overlay.to_record()
    assert record["market_value"] == 1500.0
    assert record["unrealised_pl"] is None and record["unrealised_pl_pct"] is None
    assert record["explanation"]["position"]["cost_base"] is None
    assert record["risk_state"] == "neutral"


def test_no_alert_fires_from_a_fee_alone():
    assert portfolio_alert_decisions(overlays(*load(row(None)))) == []


def test_an_alert_beside_a_lot_with_no_cost_says_so():
    decisions = portfolio_alert_decisions(overlays(*load(row(None, id="a"), row(100, fee=0, id="b"))))
    moves = [d for d in decisions if d.alert_type.startswith("portfolio_price_move")]
    assert moves and all("moved 50.0%" in d.reason and "no cost saved" in d.reason for d in moves)
    # The short message is drawn from figures, so the same caveat rides as one.
    assert all(d.payload["uncosted_lots"] is True and round(d.payload["current_move_pct"], 1) == 50.0 for d in moves)
    # And the hour the move was read, as text the app can turn into a day.
    assert all(datetime.fromisoformat(d.payload["candle_time"]).tzinfo is not None for d in moves)
    costed = [d for d in portfolio_alert_decisions(overlays(*load(row(100, fee=0, id="b")))) if d.alert_type.startswith("portfolio_price_move")]
    assert costed and all(d.payload["uncosted_lots"] is False for d in costed)


def test_no_tax_notice_for_a_gain_measured_from_a_fee():
    assert cgt_notices_for(load(row(None)), {"NVDA": 150.0}, date(2026, 12, 7)) == []


def test_a_tax_notice_beside_a_lot_with_no_cost_says_so():
    (notice,) = cgt_notices_for(load(row(None, id="a"), row(100, fee=0, id="b")), {"NVDA": 150.0}, date(2026, 12, 7))
    assert notice.position_id == "b"
    assert "lots with no cost saved are not in it" in compose_cgt_notice(notice)[1]


def line(*rows):
    facts = NS(tickers=[NS(symbol="NVDA", day_pct=1.0, score=60.0, status="neutral")])
    (result,) = holdings_facts([{"symbol": "NVDA"}], [{"symbol": "NVDA", "candle_time": NOW.isoformat(), **r} for r in rows], facts)
    return result


NEW_ROW = {"market_value": 1500, "unrealised_pl": None, "unrealised_pl_pct": None}
OLD_ROW = {"market_value": 1500, "unrealised_pl": 1500, "unrealised_pl_pct": 0}
PAID_ROW = {"market_value": 1500, "unrealised_pl": 500, "unrealised_pl_pct": 50}


def test_the_daily_read_prints_no_position_figure():
    for uncosted in (NEW_ROW, OLD_ROW):
        assert "position" not in line(uncosted).reader_text()
        assert "position" not in line(uncosted).sheet_text()


def test_the_daily_read_uses_only_the_lots_with_a_cost_and_says_so():
    for uncosted in (NEW_ROW, OLD_ROW):
        mixed = line(uncosted, PAID_ROW)
        assert mixed.position_pct == 50.0
        assert "(lots with a cost only)" in mixed.reader_text()
        assert "on the lots with a cost saved" in mixed.sheet_text()
    assert "lots with a cost" not in line(PAID_ROW).reader_text()


def performance(*rows, start=None):
    return compute_portfolio_performance(load(*rows), {"NVDA": start}, {"NVDA": 150.0}, WEEK)


def target():
    return ReviewTarget("monthly_review", "2026-11", "November 2026", datetime(2026, 11, 1, tzinfo=timezone.utc))


def test_bought_this_week_with_no_cost_gives_the_true_reason():
    for fee in (0, 9.5):
        perf = performance(row(None, fee=fee, bought="2026-12-01"))
        title, body, payload = compose_review(target(), perf)
        assert "1 position left out - no cost saved" in body
        assert "%" not in title + body and "price data" not in body
        assert "performance_pct" not in payload
        _, digest, digest_payload = with_weekly_performance("Week", "Line\nResearch, not advice.", {}, perf)
        assert "no return to show, 1 position left out - no cost saved" in digest
        assert "performance_pct" not in digest_payload


def test_the_return_uses_only_what_can_be_measured():
    perf = performance(row(None, id="a", bought="2026-12-01"), row(100, fee=0, id="b", bought="2026-12-01"))
    assert perf.performance_pct == 50.0 and perf.positions_skipped == 0
    assert "1 position left out - no cost saved" in compose_review(target(), perf)[1]


def test_a_holding_from_before_the_window_still_has_its_price_move():
    perf = performance(row(None, bought="2025-01-01"), start=100.0)
    assert perf.performance_pct == 50.0 and perf.positions_without_cost == 0
