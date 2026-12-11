"""The event-risk worker must see the latest signal for every ticker beyond PostgREST's 1,000-row page."""
from types import SimpleNamespace

from workers.events_worker.main import _load_latest_signals


class CappedSignals:
    def __init__(self) -> None:
        self.rows = [
            {"id": f"{i:04d}", "symbol": f"T{i:04d}", "signal_status": "inactive", "created_at": f"2026-12-11T{23 - i // 100:02d}:00:00Z"}
            for i in range(1500)
        ]
        self.rows[1200]["symbol"] = "NVDA"
        self.rows[1200]["signal_status"] = "strong_setup"
        self.window = (0, 999)
        self.calls = 0

    def select(self, *_args): return self
    def order(self, *_args, **_kwargs): return self
    def range(self, start, end):
        self.window = (start, min(end, start + 999))
        return self
    def execute(self):
        self.calls += 1
        start, end = self.window
        return SimpleNamespace(data=self.rows[start:end + 1])


def test_event_risk_reads_signals_beyond_first_page() -> None:
    table = CappedSignals()
    repo = SimpleNamespace(client=SimpleNamespace(table=lambda name: table))
    latest = _load_latest_signals(repo)
    assert table.calls == 2
    assert len(latest) == 1500
    assert next(row for row in latest if row["symbol"] == "NVDA")["status"] == "strong_setup"
