"""The outcome backfill: reads past the API's 1,000-row cap, labels old setups, messages nobody."""

from dataclasses import replace
from datetime import datetime, timedelta, timezone
from types import SimpleNamespace

import pytest

from tests.test_outcome_job import SIGNAL_TIME, hourly_candles, signal_row
from tests.test_signal_engine import settings
from workers.stock_scanner import outcome_job
from workers.stock_scanner.supabase_repo import SupabaseRepository


class CappedTable:
    """A select that, like the real API, never returns more than 1,000 rows."""

    def __init__(self, rows: list[dict]) -> None:
        self.rows = rows
        self.window = (0, 999)

    def __getattr__(self, name):
        return lambda *args, **kwargs: self

    def range(self, start, end):
        self.window = (start, end)
        return self

    def execute(self):
        start, end = self.window
        return SimpleNamespace(data=self.rows[start : min(end + 1, start + 1000)])


def repo_over(rows: list[dict]) -> SupabaseRepository:
    repo = SupabaseRepository.__new__(SupabaseRepository)
    repo.client = SimpleNamespace(table=lambda name: CappedTable(rows))
    return repo


def test_signal_and_candle_reads_return_every_row() -> None:
    signals = [signal_row(SIGNAL_TIME + timedelta(hours=n)) for n in range(2300)]
    assert len(repo_over(signals).load_signals_for_outcomes(SIGNAL_TIME, ("strong_setup",), "1h")) == 2300

    candles = [candle.to_record() for candle in hourly_candles(SIGNAL_TIME, [100.0] * 1125)]
    for record in candles:
        record["candle_time"] = str(record["candle_time"])
    assert len(repo_over(candles).load_candles_from("NVDA", "1h", SIGNAL_TIME)) == 1125


def test_nightly_window_is_longer_than_the_prune_cutoff_and_can_be_overridden(monkeypatch) -> None:
    monkeypatch.delenv("OUTCOME_LOOKBACK_DAYS", raising=False)
    # scripts/prune-old-rows.sql deletes signals older than 120 days and refuses while a measurable setup
    # past that is unlabelled: the nightly window must reach beyond it.
    assert outcome_job.lookback_days() == 125 > 120
    monkeypatch.setenv("OUTCOME_LOOKBACK_DAYS", "365")
    assert outcome_job.lookback_days() == 365
    monkeypatch.setenv("OUTCOME_LOOKBACK_DAYS", "a year")
    with pytest.raises(SystemExit):
        outcome_job.lookback_days()


class JobRepo:
    enabled = True

    def __init__(self, signal_time: datetime) -> None:
        self.signals = [signal_row(signal_time)]
        self.candles = hourly_candles(signal_time, [100.0] + [110.0] * 420 + [500.0] * 50)
        self.since: datetime | None = None
        self.saved: list[dict] = []
        self.older: list[dict] = []
        self.job = ""
        self.alerts = 0

    def create_run(self, job_name, timeframe):
        self.job = job_name
        return "run"

    def finish_run(self, run_id, **kwargs):
        self.status = kwargs["status"]

    def load_signals_for_outcomes(self, since, statuses, timeframe):
        self.since = since
        return self.signals

    def load_candles_from(self, symbol, timeframe, start):
        return self.candles

    def load_active_tickers(self):
        return []

    def load_saved_outcomes(self, since):
        return []

    def load_outcomes_without_yardsticks(self):
        return self.older

    def save_signal_outcomes(self, records):
        self.saved = self.saved + records
        return len(records)

    def followup_already_sent(self, symbol, signal_time_iso):
        return False

    def save_alert(self, **kwargs):
        self.alerts += 1


def run_job(monkeypatch, repo: JobRepo, lookback: str) -> list[str]:
    """Run main() with follow-ups fully switched on, and return the symbols messaged."""
    sent: list[str] = []
    live = replace(
        settings(),
        default_user_id="operator",
        notification_dispatch_url="https://app.example/api/notifications/dispatch",
        notification_dispatch_secret="test-secret",
    )
    assert live.notification_dispatch_enabled
    monkeypatch.setenv("OUTCOME_LOOKBACK_DAYS", lookback)
    monkeypatch.setattr(outcome_job, "load_settings", lambda: live)
    monkeypatch.setattr(outcome_job, "SupabaseRepository", lambda _settings: repo)
    monkeypatch.setattr(
        outcome_job,
        "dispatch_notification",
        lambda *args, **kwargs: sent.append(kwargs["symbol"])
        or SimpleNamespace(log_status="sent", error_message=None, deduped=False, reached_someone=True),
    )
    monkeypatch.setattr(outcome_job, "create_provider", lambda _name: SimpleNamespace(fetch_ohlcv=lambda *_args: []))
    outcome_job.main()
    return sent


def test_the_nightly_job_writes_no_component_efficacy(monkeypatch) -> None:
    """Row 285: nothing read that ledger, so the job no longer rebuilds it from the full score history."""
    touched: list[str] = []
    repo = JobRepo(datetime.now(timezone.utc) - timedelta(days=3))
    repo.client = SimpleNamespace(table=lambda name: touched.append(name))
    # The owner's call record and the pretend buys ride the same run and have their own tests
    # (test_call_outcomes.py, test_paper_idea_outcomes.py, test_paper_idea_levels.py).
    monkeypatch.setattr(outcome_job, "label_calls", lambda _client: 0)
    monkeypatch.setattr(outcome_job, "label_pretend_buys", lambda _client: 0)
    monkeypatch.setattr(outcome_job, "label_levels", lambda _client: 0)
    run_job(monkeypatch, repo, "120")
    assert repo.status == "success" and touched == []


def test_backfill_labels_old_setups_and_sends_nothing(monkeypatch) -> None:
    repo = JobRepo(datetime.now(timezone.utc) - timedelta(days=3))  # recent enough to follow up
    assert run_job(monkeypatch, repo, "365") == []
    assert repo.alerts == 0
    assert repo.job == "outcome_backfill" and repo.status == "success"
    assert len(repo.saved) == 1
    assert datetime.now(timezone.utc) - repo.since >= timedelta(days=364)
    # Measured to the 60-day horizon only: the later spike to 500 is not this setup's upside.
    assert repo.saved[0]["max_upside_pct"] == pytest.approx(10.0)


def test_nightly_run_still_follows_up(monkeypatch) -> None:
    repo = JobRepo(datetime.now(timezone.utc) - timedelta(days=3))
    assert run_job(monkeypatch, repo, "") == ["NVDA"]
    assert repo.job == "nightly_outcomes"


def test_followups_are_capped_and_one_per_symbol(monkeypatch) -> None:
    repo = JobRepo(datetime.now(timezone.utc) - timedelta(days=3))
    start = repo.candles[0].candle_time
    repo.signals = []
    candles = {}
    for n, symbol in enumerate(["A", "B", "C", "D", "E"]):
        for hour in (0, 1):
            repo.signals.append({**signal_row(start + timedelta(hours=hour)), "symbol": symbol, "signal_score": 70 + n})
        candles[symbol] = [replace(c, symbol=symbol) for c in repo.candles]
    repo.load_candles_from = lambda symbol, timeframe, from_time: candles[symbol]
    assert run_job(monkeypatch, repo, "") == ["E", "D", "C"]


def test_backfill_measures_outcomes_whose_signal_is_pruned_and_the_nightly_leaves_them(monkeypatch) -> None:
    now = datetime.now(timezone.utc)
    pruned = {"symbol": "AMD", "signal_candle_time": (now - timedelta(days=180)).isoformat(), "signal_type": "t", "signal_status": "strong_setup", "signal_score": 77}

    repo = JobRepo(now - timedelta(days=3))
    # The one still labelled from its signal is listed too, and must not be written a second time.
    labelled = {**pruned, "symbol": "NVDA", "signal_candle_time": repo.signals[0]["candle_time"], "signal_type": repo.signals[0]["signal_type"]}
    repo.older = [pruned, labelled]
    run_job(monkeypatch, repo, "365")
    assert [row["symbol"] for row in repo.saved] == ["NVDA", "AMD"]
    assert "return_1d" not in repo.saved[1] and "scan_return_1d" in repo.saved[1]

    nightly = JobRepo(now - timedelta(days=3))
    nightly.older = [pruned]
    monkeypatch.setattr(outcome_job, "label_calls", lambda _client: 0)
    run_job(monkeypatch, nightly, "")
    assert [row["symbol"] for row in nightly.saved] == ["NVDA"]
