"""A new signal row keeps every reading used by live readers while old rows still work."""
import json
from datetime import datetime, timezone
from types import SimpleNamespace

from workers.stock_scanner.models import SignalResult
from workers.stock_scanner.supabase_repo import SupabaseRepository


class _Table:
    def __init__(self):
        self.record = None

    def upsert(self, record, **_kwargs):
        self.record = record
        return self

    def select(self, _column):
        return self

    def execute(self):
        return SimpleNamespace(data=[{"id": "stored"}])


class _Client:
    def __init__(self):
        self.signals = _Table()

    def table(self, name):
        assert name == "stock_signals"
        return self.signals


def test_new_signal_storage_keeps_all_reader_metrics_and_explanation():
    client = _Client()
    repo = object.__new__(SupabaseRepository)
    repo.client = client

    required = {
        key: index for index, key in enumerate(sorted(repo._STORED_SIGNAL_METRICS), 1)
    }
    old_payload = {
        **required,
        "volume": 1400,
        "sma_20": 99.1,
        "ema_12": 98.1,
        "previous_volume": 1300,
        "provider_symbol": "NVDA",
        "company_name": "Nvidia",
        "category": "ai_infrastructure",
    }
    signal = SignalResult(
        symbol="NVDA", timeframe="1h",
        candle_time=datetime(2026, 12, 13, tzinfo=timezone.utc),
        signal_type="momentum_recovery_v1", signal_status="strong_setup",
        signal_score=80, previous_signal_score=70, signal_score_delta=10,
        action_state="buy_review", lifecycle_state="upgrade",
        explanation={"triggered_because": ["RSI improved"]},
        raw_payload=old_payload,
    )
    assert repo.save_signal(signal) == "stored"
    saved = client.signals.record
    assert saved["raw_payload"] == required
    assert saved["explanation"] == signal.explanation
    assert saved["signal_score_delta"] == 10
    assert signal.raw_payload == old_payload  # alerts still receive the full in-memory metrics
    assert len(json.dumps(saved["raw_payload"])) < len(json.dumps(old_payload))
