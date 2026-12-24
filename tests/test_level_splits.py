"""A price the reader typed before a share split: divided by it, or left unchecked. Never a false alert."""
from __future__ import annotations

import json
from datetime import date, datetime, timezone
from pathlib import Path
from types import SimpleNamespace

import pytest

from workers.stock_scanner import morning_guide as mg
from workers.stock_scanner import reader_guide as rg
from workers.stock_scanner.alert_engine import reader_level_decisions, watchlist_alert_decisions
from workers.stock_scanner.models import IndicatorSnapshot, PortfolioPosition, SignalResult, WatchlistItem
from workers.stock_scanner.splits import adjust_positions_for_splits, adjust_watchlist_for_splits, level_factor, session_today, set_day
from workers.stock_scanner.watchlist_engine import calculate_watchlist_overlays

TODAY = date(2026, 12, 7)
NOW = datetime(2026, 12, 7, 20, tzinfo=timezone.utc)
BEFORE, AFTER = "2026-10-01T00:00:00+00:00", "2026-11-20T00:00:00+00:00"
SPLIT = " ($1,000.00 before the share split)"
LOST = "XYZ: your $1,000.00 level was set before a share split, so Lyra is not checking it. Set it again at today's share price."
UNREAD = "XYZ: share split history is unavailable, so your $1,000.00 level is not being checked."


class History:
    """XYZ split 10-for-1 on 10 November 2026."""

    def __init__(self, splits=(("2026-11-10", 10.0),), close: float = 100.0) -> None:
        self._splits, self._close = list(splits), close

    def splits(self, symbol: str):
        return self._splits

    def close_on(self, symbol: str, day: str):
        return self._close


def item(**over) -> WatchlistItem:
    values = {"id": "w1", "symbol": "XYZ", "target_price": 1000.0, "reference_price": 1200.0, "created_at": BEFORE, "rsi_max": 100.0}
    return WatchlistItem(**{**values, **over})


def overlays(watched: WatchlistItem, price: float = 110.0):
    indicator = IndicatorSnapshot(**{**{f: None for f in IndicatorSnapshot.__dataclass_fields__}, "symbol": "XYZ", "candle_time": NOW, "close": price, "rsi_14": 45.0, "volume_ratio": 1.0})
    signal = SimpleNamespace(signal_score=90.0, signal_status="watchlist_setup")
    return calculate_watchlist_overlays([watched], {"XYZ": indicator}, {"XYZ": signal})


def alerts(watched: WatchlistItem, price: float = 110.0, before: float = 105.0) -> list[str]:
    found = overlays(watched, price)
    settings = SimpleNamespace(enable_watchlist_alerts=True)
    return [d.reason for d in reader_level_decisions(found, {"XYZ": before}) + watchlist_alert_decisions(found, settings)]


def test_a_level_set_before_a_split_is_divided_and_sends_nothing_false() -> None:
    [adjusted] = adjust_watchlist_for_splits([item()], History(), TODAY)
    assert (adjusted.target_price, adjusted.reference_price) == (100.0, 120.0)
    sent = alerts(adjusted)
    assert not any("triggered" in line or "-90" in line for line in sent)
    assert sent == ["Watchlist item XYZ moved -8.3% from its add-time price, crossing -5%."]
    # The move rides with the hour it was read, so the short message can say its day.
    [move] = watchlist_alert_decisions(overlays(adjusted), SimpleNamespace(enable_watchlist_alerts=True))
    assert move.payload["candle_time"] == NOW.isoformat() and move.payload["current_price"] == 110.0


def test_an_adjusted_level_says_what_was_typed() -> None:
    [adjusted] = adjust_watchlist_for_splits([item(reference_price=None)], History(), TODAY)
    crossed = reader_level_decisions(overlays(adjusted, 99.0), {"XYZ": 101.0})
    assert crossed[0].reason == f"XYZ closed the hour at US$99.00, below the US$100.00 level you set{SPLIT}."


def test_a_level_set_after_the_split_is_left_alone() -> None:
    [kept] = adjust_watchlist_for_splits([item(target_price=100.0, target_price_set_at=AFTER)], History(), TODAY)
    assert (kept.target_price, kept.reference_price, kept.level_note) == (100.0, 120.0, "")


def test_without_the_set_date_a_level_changed_in_place_goes_by_updated_at() -> None:
    [kept] = adjust_watchlist_for_splits([item(target_price=100.0, updated_at=AFTER)], History(), TODAY)
    assert (kept.target_price, kept.reference_price) == (100.0, 120.0)


def test_with_no_date_the_level_is_unchecked_no_alert_and_no_trigger() -> None:
    [lost] = adjust_watchlist_for_splits([item(created_at=None)], History(), TODAY)
    assert lost.target_unchecked and lost.target_price is None and lost.reference_price is None
    assert overlays(lost)[0].watchlist_trigger_state != "triggered"
    assert alerts(lost) == []
    assert lost.level_note == LOST


def test_the_set_day_is_the_session_day_on_the_names_exchange() -> None:
    splits = [("2026-11-10", 10.0)]
    # 11am on the 10th in Sydney is still the 9th in New York: before the split.
    assert level_factor(splits, "2026-11-10T00:00:00+00:00", TODAY, "NVDA") == 10.0
    # 9am in New York on the 10th: the split-day session has not opened yet.
    assert level_factor(splits, "2026-11-10T14:00:00+00:00", TODAY, "NVDA") == 10.0
    assert level_factor(splits, "2026-11-10T15:00:00+00:00", TODAY, "NVDA") == 1.0
    # With no symbol it reads as New York, as it always did after the open.
    assert level_factor(splits, "2026-11-10T15:00:00+00:00", TODAY) == 1.0


def test_an_asx_name_is_read_on_the_sydney_session() -> None:
    splits = [("2026-11-10", 10.0)]
    # 11:30am in Sydney on the 10th, after the ASX opened on the split day (the 9th in New York).
    assert set_day("2026-11-10T00:30:00+00:00", "BHP.AX") == "2026-11-10"
    assert level_factor(splits, "2026-11-10T00:30:00+00:00", TODAY, "BHP.AX") == 1.0
    # 9am in Sydney on the 10th, before the open: still the session of the 9th.
    assert set_day("2026-11-09T22:00:00+00:00", "BHP.AX") == "2026-11-09"
    assert level_factor(splits, "2026-11-09T22:00:00+00:00", TODAY, "BHP.AX") == 10.0
    assert set_day("2026-11-10", "BHP.AX") == "2026-11-10"


# A 10-for-1 split dated 10 December 2026 in New York, and the instants around it.
DEC_SPLIT = (("2026-12-10", 10.0),)
SYDNEY_0030_ON_THE_10TH = datetime(2026, 12, 9, 13, 30, tzinfo=timezone.utc)  # 08:30 on the 9th in New York
NEW_YORK_0900_ON_THE_10TH = datetime(2026, 12, 10, 14, 0, tzinfo=timezone.utc)
NEW_YORK_1000_ON_THE_10TH = datetime(2026, 12, 10, 15, 0, tzinfo=timezone.utc)


def test_today_is_the_exchange_session_not_the_readers_date() -> None:
    # 00:30 on the 10th in Sydney: the reader's date is the split date, but New York has not opened
    # on the 10th, so the split is not in effect. The scanner used to divide here, a day before the app.
    assert session_today("NVDA", SYDNEY_0030_ON_THE_10TH).isoformat() == "2026-12-08"
    assert level_factor(list(DEC_SPLIT), BEFORE, SYDNEY_0030_ON_THE_10TH, "NVDA") == 1.0
    assert level_factor(list(DEC_SPLIT), BEFORE, NEW_YORK_0900_ON_THE_10TH, "NVDA") == 1.0
    assert session_today("NVDA", NEW_YORK_1000_ON_THE_10TH).isoformat() == "2026-12-10"
    assert level_factor(list(DEC_SPLIT), BEFORE, NEW_YORK_1000_ON_THE_10TH, "NVDA") == 10.0
    # An ASX name opens its 10th while New York is still on the 9th.
    asx_open = datetime(2026, 12, 9, 23, 30, tzinfo=timezone.utc)
    assert (session_today("BHP.AX", asx_open).isoformat(), session_today("NVDA", asx_open).isoformat()) == ("2026-12-10", "2026-12-09")


def test_the_scan_reads_a_watch_level_on_the_exchange_day_end_to_end() -> None:
    # Through main.split_adjusted, as the hourly scan calls it, for a reader in Sydney.
    from workers.stock_scanner import main

    def scanned(now: datetime):
        lot = PortfolioPosition(id="p", symbol="XYZ", quantity=1, average_buy_price=None, stop_loss_price=900.0, created_at=BEFORE)
        positions, items = main.split_adjusted([lot], [item(reference_price=None)], {"XYZ": 110.0}, History(DEC_SPLIT), "sydney-reader", now=now)
        return items[0].target_price, items[0].level_note, positions[0].stop_loss_price

    assert scanned(SYDNEY_0030_ON_THE_10TH) == (1000.0, "", 900.0)
    assert scanned(NEW_YORK_0900_ON_THE_10TH) == (1000.0, "", 900.0)
    assert scanned(NEW_YORK_1000_ON_THE_10TH) == (100.0, SPLIT, 90.0)


def test_the_morning_guide_reads_levels_on_the_exchange_day() -> None:
    client = Client({"portfolio_positions": [position(average_buy_price=None, purchase_date=None, created_at=BEFORE, take_profit_price=None)], "watchlist_items": [WATCH]})
    early = (mg.load_holdings(client, "u", History(DEC_SPLIT), SYDNEY_0030_ON_THE_10TH), mg.load_watchlist(client, "u", History(DEC_SPLIT), SYDNEY_0030_ON_THE_10TH))
    assert (early[0][0].stop, early[1][0].target) == (900.0, 1000.0)
    late = (mg.load_holdings(client, "u", History(DEC_SPLIT), NEW_YORK_1000_ON_THE_10TH), mg.load_watchlist(client, "u", History(DEC_SPLIT), NEW_YORK_1000_ON_THE_10TH))
    assert (late[0][0].stop, late[1][0].target) == (90.0, 100.0)


PARITY = json.loads((Path(__file__).parent / "fixtures" / "level-split-parity.json").read_text())["cases"]


@pytest.mark.parametrize("case", PARITY, ids=[case["name"] for case in PARITY])
def test_the_scanner_and_the_web_app_read_a_level_the_same(case) -> None:
    # The web app reads the same table: src/lib/__tests__/level-splits-parity.test.ts.
    now = datetime.fromisoformat(case["now"])
    factor = level_factor([(day, float(ratio)) for day, ratio in case["splits"]], case["setAt"], now, case["symbol"])
    read = None if factor is None else case["level"] / factor
    assert read == (None if case["expected"] is None else pytest.approx(case["expected"]))


class Down(History):
    def splits(self, symbol: str):
        raise RuntimeError("down")


def test_an_unreadable_split_history_checks_nothing_and_claims_no_split() -> None:
    [lost] = adjust_watchlist_for_splits([item()], Down(), TODAY)
    assert alerts(lost) == []
    assert lost.level_note == UNREAD
    lot = PortfolioPosition(id="p", symbol="XYZ", quantity=1, average_buy_price=1000.0, stop_loss_price=900.0)
    [held] = adjust_positions_for_splits([lot], {"XYZ": 110.0}, Down(), TODAY)
    assert (held.quantity, held.average_buy_price, held.stop_loss_price) == (1, 1000.0, None)
    holdings, *_, lines = guide({"portfolio_positions": [position(take_profit_price=None, stop_loss_price=1000.0)]}, Down())
    assert holdings[0].stop is None and lines == [UNREAD]


def test_a_stop_on_a_lot_with_no_price_paid_is_divided_by_date() -> None:
    lot = PortfolioPosition(id="p", symbol="XYZ", quantity=1, average_buy_price=None, stop_loss_price=900.0, take_profit_price=1500.0, created_at=BEFORE)
    [adjusted] = adjust_positions_for_splits([lot], {"XYZ": 110.0}, History(), TODAY)
    assert (adjusted.stop_loss_price, adjusted.take_profit_price) == (90.0, 150.0)


class Client:
    def __init__(self, tables: dict[str, list[dict]]) -> None:
        self.tables = tables

    def table(self, name: str):
        query = SimpleNamespace(execute=lambda: SimpleNamespace(data=self.tables.get(name, [])))
        query.select = query.eq = query.limit = lambda *args, **kwargs: query
        return query


def guide(tables: dict[str, list[dict]], history: History, price: float = 110.0):
    client = Client(tables)
    holdings = mg.load_holdings(client, "u", history, TODAY)
    watchlist = mg.load_watchlist(client, "u", history, TODAY)
    quotes = {"XYZ": mg.Quote("XYZ", price, 1.0, date(2026, 12, 4), True)}
    inputs = mg.GuideInputs(today=TODAY, first_name="", facts=None, holdings=holdings, watchlist=watchlist, quotes=quotes, earnings={}, events=[], ai_last_night={}, now=NOW)
    return holdings, watchlist, quotes, mg.priorities(inputs)


def position(**over) -> dict:
    return {"symbol": "XYZ", "quantity": 1, "average_buy_price": 1000.0, "purchase_date": "2026-10-01", "stop_loss_price": 900.0, "take_profit_price": 1050.0, **over}


WATCH = {"symbol": "XYZ", "target_price": 1000.0, "created_at": BEFORE}


def test_the_morning_guide_reads_stop_target_and_buy_level_in_todays_shares() -> None:
    *_, lines = guide({"portfolio_positions": [position()], "watchlist_items": [WATCH]}, History())
    assert lines == ["XYZ closed at $110.00, at or above the $105.00 take-profit level you set ($1,050.00 before the share split)."]


def test_the_morning_guide_asks_for_a_level_it_cannot_place() -> None:
    # The price paid is neither the old nor the new close; the watch level has no date at all.
    holdings, watchlist, quotes, lines = guide(
        {"portfolio_positions": [position(average_buy_price=350.0)], "watchlist_items": [{"symbol": "XYZ", "target_price": 1000.0}]}, History()
    )
    held = LOST.replace(" Set it again at today's share price.", "")
    assert lines == [held.replace("$1,000.00", "$900.00"), held.replace("$1,000.00", "$1,050.00"), LOST]
    assert rg._levels_line(holdings, watchlist, quotes) is None


def test_the_short_update_uses_the_adjusted_level() -> None:
    _, watchlist, quotes, _ = guide({"watchlist_items": [WATCH]}, History(), price=99.0)
    message = rg.compose_update(rg.MORNING, NOW, mg.ZoneInfo("Australia/Sydney"), ["XYZ"], quotes, {w.symbol: w.target for w in watchlist}, [], 0, {w.symbol: w for w in watchlist})
    assert f"at or below the $100.00 level you set{SPLIT}" in message.body


def test_the_digest_never_calls_an_unchecked_level_not_crossed(monkeypatch) -> None:
    from workers.stock_scanner import digest_job
    from workers.stock_scanner.notification_dispatch import DispatchResult
    from workers.stock_scanner.splits import YahooSplits

    bodies: list[str] = []
    monkeypatch.setattr(digest_job, "guide_replaces_digest", lambda client, user_id: False)
    monkeypatch.setattr(digest_job, "dispatch_notification", lambda settings, **kw: bodies.append(kw["body"]) or DispatchResult(attempted=True, ok=True, delivered=True))
    monkeypatch.setattr(YahooSplits, "splits", lambda self, symbol: [("2026-11-10", 10.0)])
    repo = SimpleNamespace(
        client=None,
        load_active_user_ids=lambda: ["u"],
        load_latest_signals_snapshot=lambda *a: [],
        load_user_alert_preferences=lambda user_id: {},
        load_alerts_since=lambda since, user_id=None: [],
        load_watchlist_items=lambda user_id=None: [item(created_at=None)],
        load_active_tickers=lambda: [SimpleNamespace(symbol="XYZ")],
        save_alert=lambda **kw: None,
    )
    settings = SimpleNamespace(notification_dispatch_enabled=True, default_user_id=None, default_timeframe="1h")
    digest_job.send_digests(repo, settings, datetime(2026, 12, 7, 22, tzinfo=timezone.utc))
    assert LOST in bodies[0]
    assert "not crossed" not in bodies[0]


def test_a_holdings_stop_is_never_told_to_be_set_again() -> None:
    # A stop is the reader's plan for a holding: Lyra says it is not checking it, and does not tell them what to place.
    holdings, *_, lines = guide({"portfolio_positions": [position(average_buy_price=350.0)]}, History())
    assert lines and all("Set it again" not in line for line in lines[:2])
    assert lines[0] == LOST.replace("$1,000.00", "$900.00").replace(" Set it again at today's share price.", "")
