"""A stored watchlist overlay carries the time of the scan that wrote it.

One row is kept per watched name per candle and every scan of that candle rewrites it, so the row's
created_at is the first scan's time. The page says "Alert rule met at the last scan, <time>", and read
from created_at a later scan showed an earlier time. The scan's own time is stored with the row.
"""
from __future__ import annotations

from datetime import datetime, timezone
from unittest.mock import MagicMock

from workers.stock_scanner.models import WatchlistOverlay
from workers.stock_scanner.supabase_repo import SupabaseRepository, watchlist_overlay_record


def _overlay() -> WatchlistOverlay:
    return WatchlistOverlay(
        watchlist_item_id="w1",
        symbol="NVDA",
        candle_time=datetime(2026, 12, 18, tzinfo=timezone.utc),
        current_price=100.0,
        distance_to_target_price_pct=-4.0,
        signal_score=73.0,
        signal_status="strong_setup",
        watchlist_trigger_state="triggered",
        explanation={"trigger_state": "triggered"},
    )


def test_a_stored_overlay_carries_the_time_of_the_scan_that_wrote_it() -> None:
    overlay = _overlay()

    record = watchlist_overlay_record(overlay, "2026-12-18T20:32:00+00:00")

    assert record["explanation"] == {"trigger_state": "triggered", "scanned_at": "2026-12-18T20:32:00+00:00"}
    assert record["candle_time"] == "2026-12-18T00:00:00+00:00"
    # The overlay the scan goes on to decide alerts from is as it was.
    assert overlay.explanation == {"trigger_state": "triggered"}


def test_every_overlay_of_one_save_carries_that_scans_time() -> None:
    repo = SupabaseRepository.__new__(SupabaseRepository)
    repo.client = MagicMock()
    before = datetime.now(timezone.utc)

    assert repo.save_watchlist_overlays([_overlay(), _overlay()]) == 2

    repo.client.table.assert_called_once_with("watchlist_signal_overlay")
    rows = repo.client.table.return_value.upsert.call_args.args[0]
    times = {row["explanation"]["scanned_at"] for row in rows}
    assert len(times) == 1
    at = datetime.fromisoformat(times.pop())
    assert at.tzinfo is not None
    assert before <= at <= datetime.now(timezone.utc)
