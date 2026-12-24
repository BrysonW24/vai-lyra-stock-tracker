"""Holdings bought before a share split, in the messages that value them: the weekly report and the reviews,
the goal line and the 12-month notice. A broker import saves each purchase as it was made."""
from __future__ import annotations

from datetime import date, datetime, timezone
from types import SimpleNamespace
from unittest.mock import MagicMock

import pytest

from tests.test_goal_standing import NOW as GOAL_NOW
from tests.test_goal_standing import _repo as goal_repo
from workers.stock_scanner import cgt_radar
from workers.stock_scanner.alert_engine import portfolio_alert_decisions
from workers.stock_scanner.digest_job import with_weekly_performance
from workers.stock_scanner.goal_standing import standing
from workers.stock_scanner.main import split_adjusted
from workers.stock_scanner.models import PortfolioPosition
from workers.stock_scanner.portfolio_engine import calculate_portfolio_overlays
from workers.stock_scanner.review_job import ReviewTarget, compose_review, portfolio_performance_for_user

NOW = datetime(2026, 12, 11, 12, 0, tzinfo=timezone.utc)


class Splits:
    """10-for-1 on 10 June 2026. 1,200 paid in January reads 120 in today's prices."""

    def splits(self, symbol):
        return [("2026-06-10", 10.0)] if symbol == "NVDA" else []

    def close_on(self, symbol, day):
        return 120.0


def lot(symbol="NVDA", quantity=1.0, paid=1200.0, bought="2026-01-05", lot_id="a"):
    return PortfolioPosition(id=lot_id, symbol=symbol, quantity=quantity, average_buy_price=paid, purchase_date=bought)


def performance(*lots, start, latest, history=Splits()):
    repo = SimpleNamespace(
        load_portfolio_positions=lambda user_id: list(lots),
        first_close_at_or_after=lambda symbol, timeframe, since: start.get(symbol),
        latest_close=lambda symbol, timeframe: latest.get(symbol),
    )
    return portfolio_performance_for_user(repo, SimpleNamespace(default_timeframe="1h"), "u1", datetime(2026, 12, 4, tzinfo=timezone.utc), history)


def test_a_lot_from_before_a_split_carries_its_full_weight():
    """10 shares today at 100 beside 1,000 of another name: half the book each, so +10% and 0% is +5%."""
    result = performance(lot(), lot("KO", 10, 100, "2026-01-05", "b"), start={"NVDA": 100, "KO": 100}, latest={"NVDA": 110, "KO": 100})
    assert result.performance_pct == pytest.approx(5.0)
    as_written = performance(lot(), lot("KO", 10, 100, "2026-01-05", "b"), start={"NVDA": 100, "KO": 100}, latest={"NVDA": 110, "KO": 100}, history=None)
    assert as_written.performance_pct == pytest.approx(0.909, abs=0.001)


def test_lots_of_one_share_are_one_position():
    result = performance(lot(lot_id="a"), lot(quantity=20, paid=150, bought="2026-07-01", lot_id="b"), start={"NVDA": 100}, latest={"NVDA": 110})
    assert (result.positions_measured, result.movers) == (1, (("NVDA", pytest.approx(10.0)),))


def test_a_count_that_cannot_be_told_is_left_out_and_said():
    unclear = lot(paid=420)  # neither the old price nor the new one
    beside = performance(unclear, lot("KO", 10, 100, "2026-01-05", "b"), start={"NVDA": 100, "KO": 100}, latest={"NVDA": 110, "KO": 102})
    target = ReviewTarget("monthly_review", "2026-11", "November 2026", NOW)
    body = compose_review(target, beside)[1]
    assert "+2.0% across 1 measured position." in body
    assert "1 position left out - share count unclear after a split." in body

    alone = performance(unclear, start={"NVDA": 100}, latest={"NVDA": 110})
    assert "No return to show this month: 1 position left out - share count unclear after a split." in compose_review(target, alone)[1]
    assert "no return to show, 1 position left out - share count unclear" in with_weekly_performance("t", "a\nb", {}, alone)[1]


def goal(position):
    row = {"user_id": "u1", "symbol": "NVDA", "currency": "USD", "is_active": True, **position}
    candles = [{"symbol": "NVDA", "timeframe": "1h", "close": 130.0, "candle_time": "2026-10-09T19:00:00+00:00"}]
    return standing(goal_repo(portfolio_positions=[row], stock_candles=candles), "1h", "u1", GOAL_NOW, Splits())


def test_the_goal_line_values_todays_shares():
    assert "holdings A$20,000" in goal({"quantity": 10, "average_buy_price": 1200, "purchase_date": "2026-01-05"})
    assert "holdings A$20,000" in goal({"quantity": 100, "average_buy_price": 121, "purchase_date": "2026-07-01"})
    assert "could not price every holding" in goal({"quantity": 10, "average_buy_price": 420, "purchase_date": "2026-01-05"})


def test_a_lot_from_before_a_split_still_gets_its_12_month_notice(monkeypatch):
    sent = MagicMock(return_value=SimpleNamespace(ok=True, deduped=False, reached_someone=True))
    monkeypatch.setattr(cgt_radar, "dispatch_notification", sent)
    monkeypatch.setattr(cgt_radar, "log_dispatch_outcome", lambda *a, **k: "sent")
    repo = SimpleNamespace(
        load_active_user_ids=lambda: ["u1"],
        load_portfolio_positions=lambda user_id: [lot(bought="2025-12-15")],
        latest_close=lambda symbol, timeframe: 150.0,
    )
    settings = SimpleNamespace(notification_dispatch_enabled=True, default_timeframe="1h", default_user_id=None)
    cgt_radar.send_cgt_notices(repo, settings, NOW, Splits())
    assert sent.call_args.kwargs["payload"]["gain_pct"] == 25.0

    sent.reset_mock()
    cgt_radar.send_cgt_notices(repo, settings, NOW)
    assert not sent.called  # as written, 1,200 paid against 150 reads as a loss


def test_the_anniversary_itself_does_not_move():
    [notice] = cgt_radar.cgt_notices_for([lot(quantity=10, paid=120, bought="2025-12-15")], {"NVDA": 150.0}, date(2026, 12, 11))
    assert (notice.days_left, notice.band) == (4, "7d")


class NoAnswer(Splits):
    """The source answers for every name but NVDA."""

    def splits(self, symbol):
        if symbol == "NVDA":
            raise ConnectionError("no split history came back")
        return []


def test_a_return_leaves_out_a_holding_whose_splits_could_not_be_read_and_says_so():
    """1,200 paid before the split against 110 today would read as a fall of 91%."""
    beside = performance(lot(), lot("KO", 10, 100, "2026-01-05", "b"), start={"NVDA": 100, "KO": 100}, latest={"NVDA": 110, "KO": 102}, history=NoAnswer())
    target = ReviewTarget("monthly_review", "2026-11", "November 2026", NOW)
    assert beside.movers == (("KO", pytest.approx(2.0)),)
    said = "1 position left out - share split history could not be read"
    body = compose_review(target, beside)[1]
    assert "+2.0% across 1 measured position." in body and said in body

    bought_this_week = performance(lot(bought="2026-12-07"), start={"NVDA": 100}, latest={"NVDA": 110}, history=NoAnswer())
    assert bought_this_week.performance_pct is None
    assert f"no return to show, {said}" in with_weekly_performance("t", "a\nb", {}, bought_this_week)[1]


def test_the_goal_line_gives_no_total_while_the_splits_cannot_be_read():
    row = {"user_id": "u1", "symbol": "NVDA", "currency": "USD", "is_active": True, "quantity": 10, "average_buy_price": 1200, "purchase_date": "2026-01-05"}
    candles = [{"symbol": "NVDA", "timeframe": "1h", "close": 130.0, "candle_time": "2026-10-09T19:00:00+00:00"}]
    line = standing(goal_repo(portfolio_positions=[row], stock_candles=candles), "1h", "u1", GOAL_NOW, NoAnswer())
    assert "could not price every holding" in line


def test_the_scan_saves_no_gain_for_a_holding_whose_splits_could_not_be_read():
    prices = {"NVDA": SimpleNamespace(symbol="NVDA", close=110.0, candle_time=NOW), "KO": SimpleNamespace(symbol="KO", close=102.0, candle_time=NOW)}
    signals = {symbol: SimpleNamespace(signal_score=50, signal_status="neutral", action_state="watch") for symbol in prices}
    lots = [lot(), lot("KO", 10, 100, "2026-01-05", "b")]

    def saved(history):
        held, _ = split_adjusted(lots, [], {"NVDA": 110.0, "KO": 102.0}, history, "u1", NOW)
        return {overlay.symbol: round(overlay.unrealised_pl_pct, 1) for overlay in calculate_portfolio_overlays(held, prices, signals)}

    assert saved(Splits()) == {"NVDA": -8.3, "KO": 2.0}
    assert saved(NoAnswer()) == {"KO": 2.0}


class Reverse(Splits):
    """1-for-10 on 10 June 2026. 12 paid in January reads 120 in today's prices."""

    def splits(self, symbol):
        return [("2026-06-10", 0.1)]


class ReverseUnread(Reverse):
    def splits(self, symbol):
        raise ConnectionError("no split history came back")


def move_told(position, close, history):
    """The gain the scan saves and the price-move alerts it raises, for one holding."""
    prices = {position.symbol: SimpleNamespace(symbol=position.symbol, close=close, candle_time=NOW, rsi_14=50.0)}
    signals = {position.symbol: SimpleNamespace(signal_score=50, signal_status="neutral", action_state="watch")}
    held, _ = split_adjusted([position], [], {position.symbol: close}, history, "u1", NOW)
    overlays = calculate_portfolio_overlays(held, prices, signals)
    return [round(overlay.unrealised_pl_pct, 1) for overlay in overlays], [decision.alert_type for decision in portfolio_alert_decisions(overlays)]


def test_no_price_move_is_told_while_the_splits_cannot_be_read():
    """10-for-1 split: 1,200 paid against 122 today is +1.7%, not a fall of 90%."""
    assert move_told(lot(), 122.0, Splits()) == ([1.7], [])
    assert move_told(lot(), 122.0, NoAnswer()) == ([], [])


def test_a_reverse_split_is_not_told_as_a_gain():
    """1-for-10: 12 paid against 122 today is +1.7%, not a gain of 917%."""
    before = lot(quantity=100, paid=12.0)
    assert move_told(before, 122.0, Reverse()) == ([1.7], [])
    assert move_told(before, 122.0, ReverseUnread()) == ([], [])


def test_no_12_month_notice_is_sent_on_a_gain_that_could_be_from_before_a_split(monkeypatch):
    sent = MagicMock()
    monkeypatch.setattr(cgt_radar, "dispatch_notification", sent)
    repo = SimpleNamespace(
        load_active_user_ids=lambda: ["u1"],
        load_portfolio_positions=lambda user_id: [lot(paid=100, bought="2025-12-15")],
        latest_close=lambda symbol, timeframe: 150.0,
    )
    settings = SimpleNamespace(notification_dispatch_enabled=True, default_timeframe="1h", default_user_id=None)
    cgt_radar.send_cgt_notices(repo, settings, NOW, NoAnswer())
    assert not sent.called


def test_one_unread_lot_leaves_out_every_lot_of_that_share():
    """Together the lots are up. The later lot alone is down 9.1%, which must not be told as the holding's move."""
    lots = [lot(quantity=100, paid=50.0, lot_id="a"), lot(quantity=1, paid=121.0, bought="2026-07-01", lot_id="b"), lot("KO", 10, 100, "2026-01-05", "c")]

    class Lost(Splits):
        reads = 0

        def splits(self, symbol):
            if symbol == "KO":
                return []
            self.reads += 1
            if self.reads == 1:
                raise ConnectionError("no split history came back")
            return []

    held, _ = split_adjusted(lots, [], {"NVDA": 110.0, "KO": 102.0}, Lost(), "u1", NOW)
    assert [(position.id, position.splits_unread) for position in held] == [("a", True), ("b", True), ("c", False)]


def test_no_weight_is_saved_while_part_of_the_book_is_unread():
    prices = {symbol: SimpleNamespace(symbol=symbol, close=100.0, candle_time=NOW, rsi_14=50.0) for symbol in ("NVDA", "KO")}
    signals = {symbol: SimpleNamespace(signal_score=50, signal_status="neutral", action_state="watch") for symbol in prices}
    lots = [lot(quantity=4), lot("KO", 10, 100, "2026-01-05", "b")]

    def weights(history):
        held, _ = split_adjusted(lots, [], {"NVDA": 100.0, "KO": 100.0}, history, "u1", NOW)
        return {overlay.symbol: overlay.portfolio_weight_pct for overlay in calculate_portfolio_overlays(held, prices, signals)}

    assert weights(Splits()) == {"NVDA": pytest.approx(80.0), "KO": pytest.approx(20.0)}
    assert weights(NoAnswer()) == {"KO": None}
