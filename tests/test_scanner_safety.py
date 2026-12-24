"""The scanner's safety net: a blind scan goes red, one bad ticker does not take the others down,
and an error never routes one account's holdings to anybody else (or onto the public log)."""
from __future__ import annotations

from dataclasses import replace
from datetime import datetime, timedelta, timezone
from unittest.mock import MagicMock

import pytest

from tests.test_signal_engine import settings as base_settings
from workers.stock_scanner import main as scanner
from workers.stock_scanner.alert_engine import AlertDecision, in_quiet_hours
from workers.stock_scanner.log_safety import describe_error
from workers.stock_scanner.models import Candle, PortfolioPosition, Ticker
from workers.stock_scanner.notification_dispatch import DispatchResult
from workers.stock_scanner.supabase_repo import SupabaseRepository
from workers.stock_scanner.telegram import TelegramResult

OPERATOR = "11111111-1111-1111-1111-111111111111"
FRIEND = "22222222-2222-2222-2222-222222222222"
SYMBOLS = ("AAA", "BBB", "CCC")
TWO_AM_SYDNEY = datetime(2026, 6, 17, 16, 0, tzinfo=timezone.utc)


def _candles(symbol: str, count: int = 90) -> list[Candle]:
    # Ending now: the scanner refuses to score bars that have stopped arriving.
    start = datetime.now(timezone.utc).replace(minute=0, second=0, microsecond=0) - timedelta(hours=count + 1)
    return [
        Candle(symbol=symbol, timeframe="1h", candle_time=start + timedelta(hours=i), open=100 + i % 7, high=102 + i % 7,
               low=98 + i % 7, close=100 + i % 7, adjusted_close=100 + i % 7, volume=1_000 + i, source="test")
        for i in range(count)
    ]


class _Provider:
    def __init__(self, empty=(), broken=(), short=(), unpriced=()):
        self.empty, self.broken = set(empty), set(broken)
        self.short, self.unpriced = set(short), set(unpriced)

    def fetch_ohlcv(self, symbol, timeframe, lookback_days):
        if symbol in self.broken:
            raise ConnectionError("rate limited")
        if symbol in self.empty:
            return []
        candles = _candles(symbol, 2 if symbol in self.short or symbol in self.unpriced else 90)
        return [replace(c, close=None) for c in candles] if symbol in self.unpriced else candles


def _repo(user_ids=(), positions=()):
    repo = MagicMock(spec=SupabaseRepository)
    repo.create_run.return_value = "run-1"
    repo.load_active_tickers.return_value = [Ticker(symbol=s, provider_symbol=s) for s in SYMBOLS]
    repo.get_previous_signal.return_value = None
    repo.latest_stored_candle.return_value = None
    repo.save_candles.return_value = 1
    repo.save_indicator.return_value = 1
    repo.save_signal.return_value = "signal-1"
    repo.load_active_user_ids.return_value = list(user_ids)
    repo.load_portfolio_positions.return_value = list(positions)
    repo.load_watchlist_items.return_value = []
    repo.load_added_tickers.return_value = []
    # Nothing in these books is new: each scanned holding has an overlay from before baselines were kept.
    repo.load_alert_baselines.side_effect = lambda table, column, ids, unrecorded=None: {} if unrecorded is None else {i: unrecorded for i in ids}
    repo.save_portfolio_overlays.side_effect = len
    repo.save_watchlist_overlays.side_effect = len
    repo.recently_alerted.return_value = False
    repo.load_user_alert_preferences.return_value = {}
    repo.load_ticker_alert_preferences.return_value = {}
    repo.load_notification_channel.return_value = None
    return repo


def _run(monkeypatch, repo, provider=None, settings=None, dispatch=None, sends=None, decide=None):
    """Run the real scanner against fakes. Returns the Telegram sends as (message, chat_id)."""
    sends = [] if sends is None else sends

    def fake_send(message, _settings, chat_id=None, **_):
        sends.append((message, chat_id))
        return TelegramResult(sent_status="sent")

    monkeypatch.setattr(scanner, "load_settings", lambda: settings or base_settings())
    monkeypatch.setattr(scanner, "SupabaseRepository", lambda _s: repo)
    monkeypatch.setattr(scanner, "create_provider", lambda _n: provider or _Provider())
    monkeypatch.setattr(scanner, "should_run_now", lambda _s: True)
    monkeypatch.setattr(scanner, "_capture_market_context", lambda _r: None)
    monkeypatch.setattr(scanner, "send_telegram_message", fake_send)
    monkeypatch.setattr(scanner, "signal_alert_decision", decide or (lambda *a: MagicMock(should_send=False)))
    if dispatch is not None:
        monkeypatch.setattr(scanner, "dispatch_notification", dispatch)
    scanner.main()
    return sends


def _finished(repo) -> dict:
    return repo.finish_run.call_args.kwargs


# --------------------------------------------------------------------------------------------
# The safety net.


def test_a_scan_that_gets_nothing_for_every_ticker_goes_red(monkeypatch) -> None:
    repo = _repo()
    with pytest.raises(SystemExit) as stop:
        _run(monkeypatch, repo, provider=_Provider(empty=SYMBOLS))

    assert stop.value.code == 1
    assert _finished(repo)["status"] == "failed"
    assert "scored 0 of 3" in _finished(repo)["error_message"]


def test_one_ticker_failing_does_not_fail_the_scan(monkeypatch) -> None:
    repo = _repo()
    _run(monkeypatch, repo, provider=_Provider(broken=["BBB"]))

    assert _finished(repo)["status"] == "success"
    assert _finished(repo)["tickers_scanned"] == 2
    assert _finished(repo)["payload"]["symbols_failed"] == ["BBB"]


def test_public_coverage_counts_only_same_run_usable_prices_without_scores(monkeypatch) -> None:
    repo = _repo(user_ids=[FRIEND], positions=[_losing_position(FRIEND)])
    _run(monkeypatch, repo, provider=_Provider(short=["BBB"], broken=["CCC"]))

    finished = _finished(repo)
    assert finished["status"] == "success"
    assert finished["payload"]["scan_coverage"] == {
        "version": 1,
        "universe": "active_scan_tickers",
        "listed_count": 3,
        "scored_count": 1,
        "price_only_count": 1,
        "price_only_symbols": ["BBB"],
    }
    assert finished["payload"]["symbols_scanned"] == ["AAA"]
    assert finished["payload"]["symbols_failed"] == ["CCC"]
    assert FRIEND not in str(finished["payload"])


def test_unpriced_and_empty_symbols_never_count_as_price_only(monkeypatch) -> None:
    repo = _repo()
    with pytest.raises(SystemExit):
        _run(monkeypatch, repo, provider=_Provider(unpriced=["BBB"], empty=["CCC"]))

    assert _finished(repo)["status"] == "failed"
    coverage = _finished(repo)["payload"]["scan_coverage"]
    assert coverage["listed_count"] == 3
    assert coverage["scored_count"] == 1
    assert coverage["price_only_count"] == 0
    assert coverage["price_only_symbols"] == []


def test_recent_null_close_does_not_make_an_old_price_usable() -> None:
    repo = _repo()
    provider = MagicMock()
    old, recent = _candles("BBB", 2)
    provider.fetch_ohlcv.return_value = [
        replace(old, candle_time=datetime.now(timezone.utc) - timedelta(days=14)),
        replace(recent, close=None),
    ]

    scan = scanner._scan_ticker(repo, provider, base_settings(), Ticker(symbol="BBB", provider_symbol="BBB"))

    assert scan.has_history is False
    assert scan.signal is None and scan.not_scored
    repo.save_candles.assert_not_called()


def test_a_database_write_failing_for_one_ticker_is_isolated_too(monkeypatch) -> None:
    repo = _repo()
    repo.save_signal.side_effect = [RuntimeError("boom"), "signal-2", "signal-3"]
    _run(monkeypatch, repo)

    assert _finished(repo)["status"] == "success"
    assert _finished(repo)["payload"]["symbols_failed"] == ["AAA"]


def test_most_of_the_universe_going_dark_goes_red(monkeypatch) -> None:
    repo = _repo()
    with pytest.raises(SystemExit):
        _run(monkeypatch, repo, provider=_Provider(empty=["AAA", "BBB"]))

    assert _finished(repo)["status"] == "failed"
    assert _finished(repo)["tickers_scanned"] == 1


# --------------------------------------------------------------------------------------------
# Routing fails closed.


def _losing_position(user_id: str | None) -> PortfolioPosition:
    return PortfolioPosition(id="pos-1", symbol="AAA", quantity=10, average_buy_price=500.0, user_id=user_id)


def test_a_failed_account_list_read_raises_instead_of_looking_empty() -> None:
    repo = SupabaseRepository(base_settings())
    repo.client = MagicMock()
    repo.client.table.side_effect = RuntimeError("database is paused")

    with pytest.raises(RuntimeError):
        repo.load_active_user_ids()


def test_the_scan_loads_no_books_when_the_account_list_cannot_be_read(monkeypatch) -> None:
    repo = _repo()
    repo.load_active_user_ids.side_effect = RuntimeError("database is paused")

    with pytest.raises(RuntimeError):
        _run(monkeypatch, repo)

    repo.load_portfolio_positions.assert_not_called()
    assert _finished(repo)["status"] == "failed"


def test_single_operator_mode_only_reads_rows_that_belong_to_no_account(monkeypatch) -> None:
    repo = _repo()
    _run(monkeypatch, repo)

    repo.load_portfolio_positions.assert_called_once_with(unowned_only=True)
    repo.load_watchlist_items.assert_called_once_with(unowned_only=True)


def test_unowned_only_filters_on_a_null_user_id() -> None:
    repo = SupabaseRepository(base_settings())
    repo.client = MagicMock()
    query = repo.client.table.return_value.select.return_value.eq.return_value
    query.is_.return_value.execute.return_value.data = []

    assert repo.load_portfolio_positions(unowned_only=True) == []
    query.is_.assert_called_once_with("user_id", "null")


def _dispatching_settings():
    return replace(base_settings(), default_user_id=OPERATOR, notification_dispatch_url="https://app.test/d",
                   notification_dispatch_secret="s", telegram_chat_id="operator-chat")


def _failing_dispatch(*_a, **_k) -> DispatchResult:
    return DispatchResult(attempted=True, ok=False, error_message="dispatch http 500")


@pytest.mark.parametrize("channel", [None, {"destination": "friend-chat"}])
def test_a_failed_dispatch_for_another_account_never_falls_back_to_telegram(monkeypatch, channel) -> None:
    repo = _repo(user_ids=[FRIEND], positions=[_losing_position(FRIEND)])
    repo.load_notification_channel.return_value = channel

    sends: list = []
    with pytest.raises(SystemExit):  # nothing delivered is not a successful run
        _run(monkeypatch, repo, settings=_dispatching_settings(), dispatch=_failing_dispatch, sends=sends)

    assert sends == []
    assert {call.kwargs["sent_status"] for call in repo.save_alert.call_args_list} == {"failed"}


def test_the_operators_own_alert_still_falls_back_to_the_operator_chat(monkeypatch) -> None:
    repo = _repo(user_ids=[OPERATOR], positions=[_losing_position(OPERATOR)])

    sends: list = []
    with pytest.raises(SystemExit):
        _run(monkeypatch, repo, settings=_dispatching_settings(), dispatch=_failing_dispatch, sends=sends)

    assert sends  # the router is down, so the operator still hears it, and the run says it failed


def test_without_a_router_another_account_with_no_channel_gets_nothing_sent_anywhere(monkeypatch) -> None:
    repo = _repo(user_ids=[FRIEND], positions=[_losing_position(FRIEND)])
    settings = replace(base_settings(), default_user_id=OPERATOR, telegram_chat_id="operator-chat")

    assert _run(monkeypatch, repo, settings=settings) == []


def test_one_account_failing_does_not_stop_the_others_and_the_run_goes_red(monkeypatch) -> None:
    repo = _repo(user_ids=[FRIEND, OPERATOR])
    repo.load_portfolio_positions.side_effect = [ValueError("bad row"), []]

    with pytest.raises(SystemExit):
        _run(monkeypatch, repo)

    assert repo.load_portfolio_positions.call_count == 2
    assert "1 account(s) failed" in _finished(repo)["error_message"]


# --------------------------------------------------------------------------------------------
# What the public can read.


def test_neither_the_log_nor_the_run_record_names_an_account_or_a_holding(monkeypatch, caplog) -> None:
    position = replace(_losing_position(FRIEND), symbol="CCC")
    repo = _repo(user_ids=[FRIEND], positions=[position])
    repo.load_user_alert_preferences.return_value = {"alerts_enabled": False}
    repo.load_active_tickers.return_value = [Ticker(symbol=s, provider_symbol=s) for s in SYMBOLS]
    caplog.set_level("INFO")

    _run(monkeypatch, repo)

    user_lines = [r.getMessage() for r in caplog.records if "user" in r.getMessage().lower()]
    assert user_lines  # the gate did log something
    assert not any(FRIEND in line or "CCC" in line for line in user_lines)
    assert set(_finished(repo)["payload"]) == {"symbols_scanned", "symbols_failed", "symbols_not_scored", "not_scored_reasons", "scan_coverage"}


def test_database_errors_are_stripped_of_ids_and_row_values() -> None:
    error = RuntimeError(f"duplicate Key (user_id, symbol)=({FRIEND}, NVDA) already exists for {FRIEND}")

    said = describe_error(error)

    assert FRIEND not in said and "NVDA" not in said
    assert said.startswith("RuntimeError:")


def test_a_reused_symbol_is_reported_and_none_of_its_bars_are_stored(monkeypatch) -> None:
    repo = _repo()
    provider = _Provider()
    provider.listings = {"AAA": {"name": "Harbor Short Daily ETF", "type": "ETF"}}
    repo.load_active_tickers.return_value = [
        Ticker(symbol="AAA", provider_symbol="AAA", company_name="Ansys"),
        *[Ticker(symbol=s, provider_symbol=s, company_name=s) for s in SYMBOLS if s != "AAA"],
    ]

    _run(monkeypatch, repo, provider=provider)

    assert _finished(repo)["payload"]["symbols_not_scored"] == ["AAA"]
    assert "AAA" not in _finished(repo)["payload"]["symbols_scanned"]
    assert all(c.symbol != "AAA" for call in repo.save_candles.call_args_list for c in call.args[0])


def test_unreadable_preferences_send_nothing_and_the_run_goes_red(monkeypatch) -> None:
    repo = _repo(user_ids=[OPERATOR], positions=[_losing_position(OPERATOR)])
    repo.load_user_alert_preferences.side_effect = RuntimeError("db timeout")
    sends: list = []

    with pytest.raises(SystemExit):
        _run(monkeypatch, repo, settings=_dispatching_settings(), dispatch=_failing_dispatch, sends=sends)

    assert sends == [] and repo.save_alert.call_args_list == []


# --------------------------------------------------------------------------------------------
# Quiet hours without a router: the message still goes, without a sound.


@pytest.mark.parametrize("saved", [{}, {"quiet_start": "00:00", "quiet_end": "23:59"}], ids=["default", "saved"])
def test_a_message_inside_quiet_hours_is_sent_silently_never_dropped(monkeypatch, saved) -> None:
    repo = _repo(user_ids=[OPERATOR], positions=[_losing_position(OPERATOR)])
    repo.load_user_alert_preferences.return_value = saved
    monkeypatch.setattr(scanner, "in_quiet_hours", lambda prefs: in_quiet_hours(prefs, TWO_AM_SYDNEY))
    monkeypatch.setattr(scanner, "portfolio_alert_decisions", lambda _o: [
        AlertDecision(True, "AAA", "portfolio_risk", "telegram", "AAA fell through your stop", 6, {}, user_id=OPERATOR),
    ])
    sent = []

    def fake_send(message, _settings, chat_id=None, silent=False):
        sent.append(silent)
        return TelegramResult(sent_status="sent")

    monkeypatch.setattr(scanner, "load_settings", lambda: replace(base_settings(), default_user_id=OPERATOR))
    monkeypatch.setattr(scanner, "SupabaseRepository", lambda _s: repo)
    monkeypatch.setattr(scanner, "create_provider", lambda _n: _Provider())
    monkeypatch.setattr(scanner, "should_run_now", lambda _s: True)
    monkeypatch.setattr(scanner, "_capture_market_context", lambda _r: None)
    monkeypatch.setattr(scanner, "send_telegram_message", fake_send)
    monkeypatch.setattr(scanner, "signal_alert_decision", lambda *a: MagicMock(should_send=False))
    scanner.main()

    assert sent == [True]


def test_a_setup_alert_carries_its_days_move_and_whether_the_day_had_closed(monkeypatch) -> None:
    """The short Telegram message shows both. They travel with the alert, not with every stored signal."""
    figures = {"session_closed": False, "day_change_pct": 3.4}
    routed: list[tuple] = []
    monkeypatch.setattr(scanner, "reading_figures", lambda closes, zone: figures)
    monkeypatch.setattr(scanner, "_route_signal_alert", lambda _r, _s, _id, _t, signal, decision, _m: routed.append((signal, decision)) or 1)

    def strong(signal, *_):
        return AlertDecision(True, signal.symbol, "strong_setup", "telegram", "New strong setup.", 6, signal.raw_payload, user_id=None)

    repo = _repo()
    repo.load_active_tickers.return_value = [Ticker(symbol="AAA", provider_symbol="AAA")]
    _run(monkeypatch, repo, decide=strong)

    [(signal, decision)] = routed
    assert {key: decision.payload[key] for key in figures} == figures
    assert decision.payload["close"] == signal.raw_payload["close"]
    assert not figures.keys() & signal.raw_payload.keys()


# --------------------------------------------------------------------------------------------
# Briefings only: the scheduled reads, and one alert about a stock, a level the reader set.


def _level(user_id: str) -> AlertDecision:
    return AlertDecision(True, "AAA", "reader_level_below", "multi_channel", "AAA closed the hour at US$99.00, below the US$100.00 level you set.", 12,
                         {"target_price": 100.0, "current_price": 99.0, "dedupe_key": "reader_level:AAA:below:100.00:2026-12-22"}, user_id=user_id)


def _briefings_scan(monkeypatch, prefs, settings=None, ok=True):
    """One whole scan where a holding is in trouble and a level is crossed: what the router was given, and the direct sends."""
    repo = _repo(user_ids=[OPERATOR], positions=[_losing_position(OPERATOR)])
    repo.load_user_alert_preferences.return_value = prefs
    repo.load_notification_channel.return_value = {"destination": "own-chat"}
    monkeypatch.setattr(scanner, "reader_level_decisions", lambda *_a: [_level(OPERATOR)])
    routed: list[tuple] = []

    def dispatch(_settings, **event):
        routed.append((event["alert_type"], event["payload"].get("dedupe_key")))
        return DispatchResult(attempted=True, ok=ok, error_message=None if ok else "dispatch timed out")

    sends: list = []
    try:
        _run(monkeypatch, repo, settings=settings or _dispatching_settings(), dispatch=dispatch, sends=sends)
    except SystemExit:
        assert not ok
    return routed, sends


def test_on_briefings_only_the_scan_sends_a_crossed_level_and_nothing_else(monkeypatch) -> None:
    everyone, _ = _briefings_scan(monkeypatch, {})
    assert {kind for kind, _ in everyone} > {"reader_level_below"}  # the same scan has other alerts to give

    routed, sends = _briefings_scan(monkeypatch, {"frequency": "briefings_only"})
    assert routed == [("reader_level_below", "reader_level:AAA:below:100.00:2026-12-22")]
    assert sends == []


@pytest.mark.parametrize("router", [True, False], ids=["the dispatch failed", "there is no router"])
def test_on_briefings_only_a_level_never_goes_round_the_router(monkeypatch, router) -> None:
    # A direct send knows no mute and no "told once" key, and a dispatch that timed out may have arrived.
    settings = _dispatching_settings() if router else replace(base_settings(), default_user_id=OPERATOR, telegram_chat_id="operator-chat")
    assert _briefings_scan(monkeypatch, {}, settings, ok=False)[1]  # the fallback is there for an account on alerts
    assert _briefings_scan(monkeypatch, {"frequency": "briefings_only"}, settings, ok=False)[1] == []


def test_on_briefings_only_the_accounts_own_alerts_switch_still_stops_a_level(monkeypatch) -> None:
    assert _briefings_scan(monkeypatch, {"frequency": "briefings_only", "alerts_enabled": False}) == ([], [])
