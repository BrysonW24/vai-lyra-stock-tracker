from dataclasses import replace
from datetime import datetime, timedelta, timezone
from types import SimpleNamespace

import pytest

from workers.stock_scanner.digest_job import compose_digest
from workers.stock_scanner.models import Candle
from workers.stock_scanner import outcome_job
from workers.stock_scanner.outcome_engine import OutcomeResult
from workers.stock_scanner.outcome_job import (
    build_followup_body,
    cohort_figures,
    cohort_line,
    label_outcomes,
    parse_ts,
    similar_moves,
)
from tests.test_signal_engine import settings
from tests.trading_bars import bar_times


SIGNAL_TIME = datetime(2026, 7, 1, 14, 0, tzinfo=timezone.utc)


class FakeRepo:
    """Minimal stand-in exposing exactly the repo surface label_outcomes touches."""

    def __init__(self, signals: list[dict], candles: list[Candle]) -> None:
        self.signals = signals
        self.candles = candles

    def load_signals_for_outcomes(self, since, statuses, timeframe):
        return [row for row in self.signals if row["signal_status"] in statuses]

    def load_candles_from(self, symbol, timeframe, start):
        return [c for c in self.candles if c.symbol == symbol and c.candle_time >= start]

    def load_saved_outcomes(self, since):
        return []


def hourly_candles(start: datetime, closes: list[float]) -> list[Candle]:
    return [
        Candle(
            symbol="NVDA",
            timeframe="1h",
            candle_time=start + timedelta(hours=offset),
            open=close,
            high=close,
            low=close,
            close=close,
            adjusted_close=close,
            volume=1000.0,
            source="test",
        )
        for offset, close in enumerate(closes)
    ]


def trading_candles(start: datetime, closes: list[float]) -> list[Candle]:
    """The same candles at the hours an exchange trades: seven a day, none at night, at weekends or on holidays."""
    return [replace(candle, candle_time=at) for candle, at in zip(hourly_candles(start, closes), bar_times(start, len(closes)))]


def signal_row(candle_time: datetime = SIGNAL_TIME, status: str = "strong_setup") -> dict:
    return {
        "symbol": "NVDA",
        "candle_time": candle_time.isoformat(),
        "signal_type": "momentum_recovery_v1",
        "signal_status": status,
        "signal_score": 82,
    }


def test_parse_ts_handles_offset_and_zulu() -> None:
    assert parse_ts("2026-07-01T14:00:00+00:00") == SIGNAL_TIME
    assert parse_ts("2026-07-01T14:00:00Z") == SIGNAL_TIME


def test_label_outcomes_computes_forward_returns_from_stored_candles() -> None:
    # Entry candle at 100, then 40 bars climbing, seven to a trading day: the same hour a day on is the 7th bar.
    closes = [100.0] + [100.0 + bar for bar in range(1, 41)]
    repo = FakeRepo([signal_row()], trading_candles(SIGNAL_TIME, closes))

    outcomes, followups = label_outcomes(repo, settings(), now=SIGNAL_TIME + timedelta(days=3))

    assert len(outcomes) == 1
    outcome = outcomes[0]
    assert outcome.symbol == "NVDA"
    assert outcome.signal_score == 82
    assert outcome.return_1d == pytest.approx(7.0)  # bar 7 closed at 107 from a 100 entry
    assert outcome.return_5d == pytest.approx(35.0)  # bar 35 closed at 135
    # 5d horizon resolved and the signal is recent, so it is a follow-up candidate.
    assert len(followups) == 1


def test_label_outcomes_skips_too_young_signals() -> None:
    closes = [100.0, 101.0, 102.0]  # only 2 bars after entry - below the 1d horizon
    repo = FakeRepo([signal_row()], hourly_candles(SIGNAL_TIME, closes))

    outcomes, followups = label_outcomes(repo, settings(), now=SIGNAL_TIME + timedelta(hours=3))

    assert outcomes == []
    assert followups == []


def test_label_outcomes_does_not_follow_up_on_old_signals() -> None:
    closes = [100.0] * 40
    repo = FakeRepo([signal_row()], hourly_candles(SIGNAL_TIME, closes))

    # 60 days later the 5d horizon resolved long ago - labeling still happens,
    # but no follow-up message (a first-ever backfill must not spam history).
    outcomes, followups = label_outcomes(repo, settings(), now=SIGNAL_TIME + timedelta(days=60))

    assert len(outcomes) == 1
    assert followups == []


def test_followup_body_is_engine_owned_and_says_how_similar_setups_went() -> None:
    closes = [100.0] + [100.0 + bar * 0.2 for bar in range(1, 41)]
    repo = FakeRepo([signal_row()], trading_candles(SIGNAL_TIME, closes))
    outcomes, _ = label_outcomes(repo, settings(), now=SIGNAL_TIME + timedelta(days=3))
    body = build_followup_body(outcomes[0], [-1.0, 0.3, 4.0])

    assert "NVDA strong setup from 2026-07-01" in body
    assert "+7.0% after 5 trading days" in body
    # The research line closes the body on a line of its own, so each renderer that adds its own
    # drops this one whole and the reader sees it once.
    figures, research = body.split("\n")
    assert research == "Research, not advice."
    assert "Research" not in figures
    # The results sit beside the word that the list they come from is untested, in the app's own words.
    assert figures.endswith("). 1 of 3 similar setups rose more than 0.3% in 5 trading days. A reading list: not yet shown to beat the average stock.")
    # With no similar setup measured yet, nothing is said of them.
    assert build_followup_body(outcomes[0], []).split("\n")[0].endswith("). A reading list: not yet shown to beat the average stock.")


# The same lines are asserted of the short message in telegram-cards.test.ts.
@pytest.mark.parametrize(
    ("moves", "line"),
    [
        ([], ""),
        ([0.4], "The one similar setup rose more than 0.3% in 5 trading days."),
        ([0.3], "The one similar setup did not rise more than 0.3% in 5 trading days."),
        ([1.0] * 4 + [-1.0] * 2, "4 of 6 similar setups rose more than 0.3% in 5 trading days."),
        ([1.0] * 19, "19 of 19 similar setups rose more than 0.3% in 5 trading days."),
        ([3.2] * 26 + [-1.0] * 15, "26 of 41 similar setups (63%) rose more than 0.3% in 5 trading days. The middle one moved +3.2%."),
        ([-0.04] * 20, "0 of 20 similar setups (0%) rose more than 0.3% in 5 trading days. The middle one moved 0.0%."),
    ],
)
def test_similar_setups_are_a_real_count_at_any_size(moves: list[float], line: str) -> None:
    assert cohort_line(moves) == line


def test_the_short_message_gets_both_counts_at_any_size_above_nought() -> None:
    assert cohort_figures([]) == {}
    assert cohort_figures([0.4]) == {"cohort_setups": 1, "cohort_rose": 1, "cohort_median_pct": 0.4, "cohort_win_threshold_pct": 0.3}


def result(symbol: str, days: float, return_5d: float | None, status: str = "strong_setup") -> OutcomeResult:
    return OutcomeResult(
        symbol=symbol, signal_candle_time=SIGNAL_TIME + timedelta(days=days), signal_type="momentum_recovery_v1",
        signal_status=status, signal_score=80, return_1d=None, return_5d=return_5d, return_20d=None, return_60d=None,
        max_upside_pct=None, max_drawdown_pct=None, sample_horizon_bars={},
    )


def test_similar_setups_count_each_stock_once_and_never_the_setup_itself() -> None:
    about = result("NVDA", 40, 9.0)
    night = [
        about,
        result("NVDA", 39, 8.0),  # the same stock, flagged the day before
        *[result("AMD", hour / 24, 5.0 + hour) for hour in range(30)],  # one setup, flagged for thirty hours
        result("AMD", 29, -2.0),  # and a new one, four weeks on
        result("MSFT", 1, 1.0),
        result("ORCL", 38, None),  # its five days are not up
        result("CRM", 1, 7.0, status="watchlist_setup"),
    ]
    assert similar_moves(about, night) == [-2.0, 1.0, 5.0]
    # On its own that night, it has no similar setup: its own result is not told as one.
    assert similar_moves(about, [about]) == []


def test_the_message_sent_carries_the_count_in_its_words_and_its_figures(monkeypatch: pytest.MonkeyPatch) -> None:
    sent: list[dict] = []

    def dispatch(_settings, **kwargs):
        sent.append(kwargs)
        return SimpleNamespace(log_status="sent", error_message=None, deduped=False, reached_someone=True)

    monkeypatch.setattr(outcome_job, "dispatch_notification", dispatch)
    repo = SimpleNamespace(followup_already_sent=lambda *_: False, save_alert=lambda **_: None)
    about = result("NVDA", 0, 9.0)
    on = replace(settings(), default_user_id="operator", notification_dispatch_url="https://app.test/d", notification_dispatch_secret="s")
    assert outcome_job.send_followups(repo, on, [{"outcome": about}], [about, result("AMD", 0, 2.0), result("MSFT", 0, -2.0)]) == 1
    assert "1 of 2 similar setups rose more than 0.3% in 5 trading days." in sent[0]["body"]
    assert (sent[0]["payload"]["cohort_rose"], sent[0]["payload"]["cohort_setups"]) == (1, 2)


def test_compose_digest_summarises_engine_rows() -> None:
    latest_signals = [
        {"symbol": "NVDA", "signal_status": "strong_setup", "signal_score": 82, "signal_score_delta": 6},
        {"symbol": "AMD", "signal_status": "watchlist_setup", "signal_score": 61, "signal_score_delta": None},
        {"symbol": "MSFT", "signal_status": "inactive", "signal_score": 22, "signal_score_delta": -3},
    ]
    alerts = [
        {"symbol": "NVDA", "alert_type": "strong_setup", "sent_status": "sent"},
        {"symbol": "AMD", "alert_type": "score_jump", "sent_status": "failed"},
    ]

    title, body, payload = compose_digest(latest_signals, alerts, "today")

    assert title == "1 strong setup and 1 to watch today"
    assert "3 symbols scored, 1 strong setup, 1 watchlist setup, 1 alert sent." in body
    assert "Top setups: NVDA 82/100 (+6), AMD 61/100.\nA reading list: not yet shown to beat the average stock.\nResearch, not advice." in body
    # A day with no setup names no list, so it says nothing of one.
    assert "reading list" not in compose_digest([], [], "today")[1]
    assert "Research, not advice." in body
    assert payload["top_setups"][0]["symbol"] == "NVDA"


def test_compose_digest_handles_a_quiet_day() -> None:
    title, body, payload = compose_digest([], [], "today")

    assert title == "No active setups today"
    assert "nothing in the reset band" in body
    assert payload["strong_setups"] == 0
