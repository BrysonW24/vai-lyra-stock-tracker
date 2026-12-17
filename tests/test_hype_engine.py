"""
Deterministic unit tests for the per-ticker story count.
No network. Synthetic fixtures only.

The 0-100 score, the trend and the positive share were removed (2026-12-17): they were saturated,
assumed, or constant. These tests pin that they stay absent and that the count is honest.
"""

from workers.intelligence_worker.hype_engine import build_hype_map, compute_hype_per_ticker


class TestStoryCount:
    def test_no_items_counts_zero(self) -> None:
        hype = compute_hype_per_ticker("NVDA", [])
        assert hype.recent_count == 0

    def test_high_and_medium_are_counted_low_is_not(self) -> None:
        items = [("NVDA", "high", 80), ("NVDA", "medium", 60), ("NVDA", "low", 20)]
        assert compute_hype_per_ticker("NVDA", items).recent_count == 2

    def test_count_keeps_rising_past_five_stories(self) -> None:
        # The old score flat-lined here; the count must not.
        counts = [compute_hype_per_ticker("NVDA", [("NVDA", "high", 80)] * n).recent_count for n in (5, 18, 531)]
        assert counts == [5, 18, 531]

    def test_nothing_invented_is_produced(self) -> None:
        hype = compute_hype_per_ticker("NVDA", [("NVDA", "high", 80)] * 10)
        assert hype.hype_score is None
        assert hype.positive_pct is None
        assert hype.trend is None
        assert hype.acceleration is None

    def test_build_map_counts_each_ticker(self) -> None:
        hype_map = build_hype_map({
            "NVDA": [("NVDA", "high", 85)] * 3,
            "AMD": [("AMD", "high", 75)] * 2,
            "MSFT": [("MSFT", "medium", 60)],
        })
        assert {t: h.recent_count for t, h in hype_map.items()} == {"NVDA": 3, "AMD": 2, "MSFT": 1}

    def test_empty_map(self) -> None:
        assert build_hype_map({}) == {}

    def test_deterministic(self) -> None:
        items = [("NVDA", "high", 85), ("NVDA", "high", 80)]
        results = [compute_hype_per_ticker("NVDA", items) for _ in range(3)]
        assert all(r == results[0] for r in results)
