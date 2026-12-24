"""send_digests loop tests - the seam that crashed production every night for months.

Only the pure helpers (compose_digest, with_weekly_performance) were tested; the loop that
gates per-user prefs, branches on Friday, builds the dedupe key, and writes stock_alerts had
ZERO coverage. Its documented regression: it once wrote save_alert(symbol="MARKET"), a value
that violates the stock_tickers foreign key, and that crashed the whole digest job nightly.
These pin the loop so that class of bug goes red instead of silently killing the digest.
"""

from __future__ import annotations

from datetime import datetime, timezone
from types import SimpleNamespace

import pytest

from workers.stock_scanner import digest_job
from workers.stock_scanner.config import Settings
from workers.stock_scanner.notification_dispatch import DispatchResult
from workers.stock_scanner.supabase_repo import SupabaseRepository


def utc(y: int, m: int, d: int) -> datetime:
    return datetime(y, m, d, 12, 0, tzinfo=timezone.utc)


# 2026-07-31 is a Friday (weekly report fires); 2026-07-30 is a Thursday (daily only).
FRIDAY = utc(2026, 7, 31)
THURSDAY = utc(2026, 7, 30)


class FakeRepo:
    """Exactly the repo surface send_digests touches. No network, no DB."""

    def __init__(self, prefs: dict | None = None) -> None:
        self.prefs = prefs or {}
        self.saved_alerts: list[dict] = []

    def load_watchlist_items(self, user_id=None):
        return []

    def load_active_tickers(self):
        return []

    def load_active_user_ids(self):
        return ["u1"]

    def load_user_alert_preferences(self, user_id):
        return self.prefs

    def load_latest_signals_snapshot(self, timeframe, since):
        return [{"symbol": "NVDA", "signal_status": "strong_setup", "signal_score": 82, "signal_score_delta": 3}]

    def load_alerts_since(self, since, user_id=None):
        return []

    def load_closes_from(self, symbol, timeframe, start):
        return []

    # Weekly performance path: no positions, so performance is None and the plain digest sends.
    def load_portfolio_positions(self, user_id):
        return []

    def load_snapshot_value_at_or_after(self, key, start):
        return None

    def load_latest_snapshot_value(self, key):
        return None

    def save_alert(self, **kwargs):
        self.saved_alerts.append(kwargs)


def _snapshot(rows: list[dict]) -> list[dict]:
    """The repository's own snapshot read, over stored rows (newest first, as the database gives them)."""

    class Query:
        def __getattr__(self, _name):
            return lambda *_args, **_kwargs: self

        def range(self, start, end):
            self.page = rows[start : end + 1]
            return self

        def execute(self):
            return SimpleNamespace(data=self.page)

    repo = SupabaseRepository.__new__(SupabaseRepository)
    repo.client = Query()
    return repo.load_latest_signals_snapshot("1h", THURSDAY)


def dispatch_settings() -> Settings:
    return Settings(
        supabase_url="",
        supabase_service_role_key="",
        telegram_bot_token="",
        telegram_chat_id="",
        market_data_provider="yfinance",
        ticker_symbols=(),
        default_timeframe="1h",
        lookback_period_days=180,
        alert_score_threshold=75,
        watchlist_score_threshold=60,
        signal_change_threshold=8,
        enable_telegram_alerts=False,
        enable_watchlist_alerts=False,
        enable_hourly_digest=False,
        enable_market_hours_guard=False,
        force_scan=True,
        notification_dispatch_url="https://example.test/api/notifications/dispatch",
        notification_dispatch_secret="secret",
    )


def _capture(monkeypatch, *, ok: bool = True, deduped: bool = False) -> list[dict]:
    calls: list[dict] = []

    def fake_dispatch(settings, **kwargs):
        calls.append(kwargs)
        return DispatchResult(attempted=True, ok=ok, deduped=deduped)

    monkeypatch.setattr(digest_job, "dispatch_notification", fake_dispatch)
    return calls


class TestSendDigests:
    def test_daily_digest_writes_alert_with_null_symbol_not_market(self, monkeypatch):
        """THE regression: the market-wide digest must save_alert(symbol=None). A non-null
        'MARKET' sentinel violates the stock_alerts -> stock_tickers FK and crashed the job."""
        calls = _capture(monkeypatch)
        repo = FakeRepo()
        sent = digest_job.send_digests(repo, dispatch_settings(), now=THURSDAY)

        assert sent == 1
        assert len(repo.saved_alerts) == 1
        assert repo.saved_alerts[0]["symbol"] is None  # never "MARKET"
        assert calls[0]["notification_type"] == "daily_digest"
        assert calls[0]["payload"]["dedupe_key"] == "daily_digest:u1:2026-07-30"
        assert repo.saved_alerts[0]["sent_status"] == "sent"

    def test_the_why_line_writes_the_readers_day_in_words(self, monkeypatch):
        calls = _capture(monkeypatch)
        digest_job.send_digests(FakeRepo(), dispatch_settings(), now=THURSDAY)

        assert calls[0]["reason"] == "Scheduled daily digest for Thursday 30 July"
        # The dedupe key still carries the ISO date, so one digest a day stays one.
        assert calls[0]["payload"]["dedupe_key"] == "daily_digest:u1:2026-07-30"

    def test_the_digest_says_research_once_at_its_close(self, monkeypatch):
        calls = _capture(monkeypatch)
        digest_job.send_digests(FakeRepo(), dispatch_settings(), now=FRIDAY)

        for call in calls:
            assert call["body"].count("Research, not advice.") == 1
            assert call["body"].split("\n")[-1] == "Research, not advice."

    def test_on_friday_the_weekly_report_stands_in_for_the_days_digest(self, monkeypatch):
        # One message, not two (ruled 24 Dec 2026): a reader with both on hears the week, not the day as well.
        calls = _capture(monkeypatch)
        repo = FakeRepo()
        sent = digest_job.send_digests(repo, dispatch_settings(), now=FRIDAY)

        assert [c["notification_type"] for c in calls] == ["weekly_report"]
        assert sent == 1
        assert all(a["symbol"] is None for a in repo.saved_alerts)

    def test_a_reader_with_the_weekly_off_keeps_fridays_digest_and_one_with_the_digest_off_keeps_the_weekly(self, monkeypatch):
        calls = _capture(monkeypatch)
        digest_job.send_digests(FakeRepo(prefs={"weekly_digest_enabled": False}), dispatch_settings(), now=FRIDAY)
        digest_job.send_digests(FakeRepo(prefs={"digest_enabled": False}), dispatch_settings(), now=FRIDAY)
        assert [c["notification_type"] for c in calls] == ["daily_digest", "weekly_report"]

    def test_the_weekly_report_stores_the_day_its_week_ends_on(self, monkeypatch):
        calls = _capture(monkeypatch)
        repo = FakeRepo()
        # Friday's US close is Saturday morning in UTC+11 and still Friday in New York: the week ends on the Friday.
        repo.load_latest_signals_snapshot = lambda timeframe, since: [
            {"symbol": "NVDA", "candle_time": "2026-07-31T19:30:00+00:00", "signal_status": "strong_setup", "signal_score": 82},
            {"symbol": "AMD", "candle_time": "2026-07-31T19:30:00+00:00", "signal_status": "no_signal", "signal_score": 40},
            {"symbol": "BHP.AX", "candle_time": "2026-07-31T05:00:00+00:00", "signal_status": "no_signal", "signal_score": 30},
        ]
        digest_job.send_digests(repo, dispatch_settings(), now=FRIDAY)
        assert calls[0]["payload"]["session_date"] == "2026-07-31"
        assert calls[0]["payload"]["strong_setups"] == 1

    def test_a_name_strong_on_tuesday_and_not_on_friday_is_one_of_the_weeks_setups(self, monkeypatch):
        calls = _capture(monkeypatch)
        repo = FakeRepo()
        repo.load_latest_signals_snapshot = lambda timeframe, since: [
            {"symbol": "NVDA", "candle_time": "2026-07-31T19:30:00+00:00", "signal_status": "inactive", "signal_score": 40, "statuses": ["inactive", "strong_setup"]},
            {"symbol": "AMD", "candle_time": "2026-07-31T19:30:00+00:00", "signal_status": "inactive", "signal_score": 30, "statuses": ["inactive"]},
        ]
        digest_job.send_digests(repo, dispatch_settings(), now=FRIDAY)
        assert calls[0]["notification_type"] == "weekly_report"
        assert calls[0]["payload"]["strong_setups"] == 1
        assert "2 symbols scored, 1 strong setup, 0 watchlist setups" in calls[0]["body"]
        # The day's digest says how each name stands now, so there the same name is not counted.
        digest_job.send_digests(repo, dispatch_settings(), now=THURSDAY)
        assert calls[1]["notification_type"] == "daily_digest"
        assert calls[1]["payload"]["strong_setups"] == 0

    def test_the_snapshot_keeps_the_last_reading_and_every_status_of_the_window(self):
        rows = [
            {"symbol": "NVDA", "candle_time": "2026-07-31T19:30:00+00:00", "signal_status": "inactive", "signal_score": 40, "signal_score_delta": -5},
            {"symbol": "NVDA", "candle_time": "2026-07-28T19:30:00+00:00", "signal_status": "strong_setup", "signal_score": 82, "signal_score_delta": 9},
            {"symbol": "NVDA", "candle_time": "2026-07-28T18:30:00+00:00", "signal_status": "strong_setup", "signal_score": 80, "signal_score_delta": 7},
        ]
        [found] = _snapshot(rows)
        assert found["signal_score"] == 40 and found["signal_status"] == "inactive"
        assert found["statuses"] == ["inactive", "strong_setup"]

    def test_thursday_sends_daily_only(self, monkeypatch):
        calls = _capture(monkeypatch)
        sent = digest_job.send_digests(FakeRepo(), dispatch_settings(), now=THURSDAY)
        assert [c["notification_type"] for c in calls] == ["daily_digest"]
        assert sent == 1

    def test_digest_disabled_pref_suppresses_the_daily(self, monkeypatch):
        calls = _capture(monkeypatch)
        repo = FakeRepo(prefs={"digest_enabled": False})
        sent = digest_job.send_digests(repo, dispatch_settings(), now=THURSDAY)
        assert sent == 0
        assert calls == []

    def test_weekly_report_disabled_pref_keeps_daily_on_friday(self, monkeypatch):
        # weekly_digest_enabled is the REAL schema column (migration 024) - the one the settings
        # PATCH writes and the JS router reads. The old fixture injected the phantom key
        # "weekly_report_enabled" (exists in no schema), so this test passed for the wrong reason
        # while the actual opt-out was ignored and the weekly report fired for everyone.
        calls = _capture(monkeypatch)
        repo = FakeRepo(prefs={"weekly_digest_enabled": False})
        sent = digest_job.send_digests(repo, dispatch_settings(), now=FRIDAY)
        assert [c["notification_type"] for c in calls] == ["daily_digest"]
        assert sent == 1

    def test_deduped_result_is_not_counted_but_still_recorded(self, monkeypatch):
        _capture(monkeypatch, deduped=True)
        repo = FakeRepo()
        sent = digest_job.send_digests(repo, dispatch_settings(), now=THURSDAY)
        assert sent == 0  # deduped is not fresh
        assert len(repo.saved_alerts) == 1  # but the attempt is recorded honestly

    def test_failed_dispatch_is_recorded_as_failed(self, monkeypatch):
        _capture(monkeypatch, ok=False)
        repo = FakeRepo()
        sent = digest_job.send_digests(repo, dispatch_settings(), now=THURSDAY)
        assert sent == 0
        assert repo.saved_alerts[0]["sent_status"] == "failed"

    def test_unconfigured_dispatch_is_a_clean_noop(self, monkeypatch):
        calls = _capture(monkeypatch)
        settings = Settings(**{**dispatch_settings().__dict__, "notification_dispatch_secret": ""})
        sent = digest_job.send_digests(FakeRepo(), settings, now=THURSDAY)
        assert sent == 0
        assert calls == []


class TestShortDigestFigures:
    """The figures the short Telegram digest is drawn from: each named setup with its own day's move."""

    SIGNALS = [
        {"symbol": "NVDA", "candle_time": "2026-07-30T19:30:00+00:00", "signal_status": "strong_setup", "signal_score": 82},
        {"symbol": "AMD", "candle_time": "2026-07-30T19:30:00+00:00", "signal_status": "strong_setup", "signal_score": 90},
        {"symbol": "TXN", "candle_time": "2026-07-30T19:30:00+00:00", "signal_status": "watchlist_setup", "signal_score": 95},
    ]

    def _repo(self, closes):
        repo = FakeRepo()
        repo.load_latest_signals_snapshot = lambda timeframe, since: self.SIGNALS
        repo.load_closes_from = closes
        return repo

    def test_each_strong_setup_is_named_with_its_move_on_its_own_day_best_score_first(self, monkeypatch):
        calls = _capture(monkeypatch)

        def closes(symbol, timeframe, start):
            last = {"NVDA": 103.4, "AMD": 98.0}[symbol]
            return [
                (datetime(2026, 7, 29, 19, 30, tzinfo=timezone.utc), 100.0),
                (datetime(2026, 7, 30, 14, 30, tzinfo=timezone.utc), 101.0),
                (datetime(2026, 7, 30, 19, 30, tzinfo=timezone.utc), last),
            ]

        digest_job.send_digests(self._repo(closes), dispatch_settings(), now=THURSDAY.replace(hour=22))
        payload = calls[0]["payload"]
        # A setup still forming (TXN) is counted, not named: the short message names strong setups only.
        assert payload["strong_names"] == [
            {"symbol": "AMD", "day_change_pct": -2.0, "day": "2026-07-30"},
            {"symbol": "NVDA", "day_change_pct": 3.4, "day": "2026-07-30"},
        ]
        assert payload["session_date"] == "2026-07-30"
        assert payload["session_closed"] is True
        assert (payload["strong_setups"], payload["watchlist_setups"]) == (2, 1)

    def test_two_days_move_is_left_off_and_a_day_not_read_to_its_close_says_so(self, monkeypatch):
        calls = _capture(monkeypatch)
        early = [{**row, "candle_time": "2026-07-30T18:30:00+00:00"} for row in self.SIGNALS]  # 2:30pm in New York

        def closes(symbol, timeframe, start):
            if symbol == "AMD":  # Wednesday is not stored, so Thursday against Tuesday is two days' move
                return [(datetime(2026, 7, 28, 19, 30, tzinfo=timezone.utc), 100.0), (datetime(2026, 7, 30, 19, 30, tzinfo=timezone.utc), 92.0)]
            return [(datetime(2026, 7, 29, 19, 30, tzinfo=timezone.utc), 100.0), (datetime(2026, 7, 30, 18, 30, tzinfo=timezone.utc), 103.4)]

        repo = self._repo(closes)
        repo.load_latest_signals_snapshot = lambda timeframe, since: early
        digest_job.send_digests(repo, dispatch_settings(), now=THURSDAY.replace(hour=22))
        payload = calls[0]["payload"]
        assert payload["strong_names"] == [{"symbol": "AMD"}, {"symbol": "NVDA"}]
        assert payload["session_date"] == "2026-07-30" and payload["session_closed"] is False

    def test_a_name_whose_closes_cannot_be_read_is_still_named_and_the_digest_still_goes(self, monkeypatch):
        calls = _capture(monkeypatch)

        def closes(symbol, timeframe, start):
            if symbol == "AMD":
                raise RuntimeError("read failed")
            return [(datetime(2026, 7, 30, 19, 30, tzinfo=timezone.utc), 103.4)]  # one day only: no move to give

        sent = digest_job.send_digests(self._repo(closes), dispatch_settings(), now=THURSDAY.replace(hour=22))
        assert sent == 1
        assert calls[0]["payload"]["strong_names"] == [{"symbol": "AMD"}, {"symbol": "NVDA"}]

    def test_the_closes_are_read_once_a_run_not_once_a_reader(self, monkeypatch):
        _capture(monkeypatch)
        reads: list[str] = []
        repo = self._repo(lambda symbol, timeframe, start: reads.append(symbol) or [])
        repo.load_active_user_ids = lambda: ["u1", "u2", "u3"]
        digest_job.send_digests(repo, dispatch_settings(), now=THURSDAY.replace(hour=22))
        assert sorted(reads) == ["AMD", "NVDA"]

    def test_the_level_counts_say_only_what_was_checked(self, monkeypatch):
        from types import SimpleNamespace

        calls = _capture(monkeypatch)
        repo = FakeRepo()
        level = lambda symbol, **extra: SimpleNamespace(symbol=symbol, target_price=10.0, target_unchecked=False, level_note="", **extra)  # noqa: E731
        monkeypatch.setattr(digest_job, "adjust_watchlist_for_splits", lambda items, history, now: items)
        repo.load_watchlist_items = lambda user_id=None: [
            level("NVDA"),
            level("AMD"),
            SimpleNamespace(symbol="TXN", target_price=10.0, target_unchecked=True, level_note="TXN split: check your level."),
            level("ZZZZ"),  # not a name Lyra scans
            SimpleNamespace(symbol="MU", target_price=None, target_unchecked=False, level_note=""),
        ]
        repo.load_active_tickers = lambda: [SimpleNamespace(symbol=symbol) for symbol in ("NVDA", "AMD", "TXN", "MU")]
        digest_job.send_digests(repo, dispatch_settings(), now=THURSDAY)
        payload = calls[0]["payload"]
        assert (payload["levels_checked"], payload["levels_unchecked"], payload["level_crossed"]) == (2, 2, False)

        repo.load_alerts_since = lambda since, user_id=None: [{"alert_type": "reader_level_below", "sent_status": "sent"}]
        digest_job.send_digests(repo, dispatch_settings(), now=THURSDAY)
        assert calls[1]["payload"]["level_crossed"] is True


class TestDigestWords:
    """The digest's title and count line read as English (18 Dec message review)."""

    def test_the_title_is_a_sentence_for_every_mix_of_setups(self):
        assert digest_job.digest_title(2, 1, "today") == "2 strong setups and 1 to watch today"
        assert digest_job.digest_title(1, 0, "today") == "1 strong setup today"
        assert digest_job.digest_title(0, 3, "this week") == "3 setups to watch this week"
        assert digest_job.digest_title(0, 1, "today") == "1 setup to watch today"
        assert digest_job.digest_title(0, 0, "this week") == "No active setups this week"

    def test_every_count_agrees_with_its_number(self):
        one = [{"symbol": "NVDA", "signal_status": "strong_setup", "signal_score": 82, "signal_score_delta": 3}]
        title, body, _ = digest_job.compose_digest(one, [{"sent_status": "sent"}], "today")
        assert title == "1 strong setup today"
        assert body.split("\n")[0] == "Scanner today: 1 symbol scored, 1 strong setup, 0 watchlist setups, 1 alert sent."

        two = one + [{"symbol": "AMD", "signal_status": "strong_setup", "signal_score": 75, "signal_score_delta": None}]
        _, body, _ = digest_job.compose_digest(two, [{"sent_status": "sent"}] * 2, "this week")
        assert body.split("\n")[0] == "Scanner this week: 2 symbols scored, 2 strong setups, 0 watchlist setups, 2 alerts sent."
