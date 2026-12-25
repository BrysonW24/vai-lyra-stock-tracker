"""The line a message carries beside a score while the score has not passed its market test."""

from __future__ import annotations

import pytest

from workers.stock_scanner import daily_read, free_read
from workers.stock_scanner.score_label import SCORE_UNTESTED


def test_the_words_are_the_ones_the_app_says() -> None:
    # src/lib/notifications/__tests__/telegram-cards.test.ts states the same sentence for the app's cards.
    assert SCORE_UNTESTED == "The Strong list is a reading list, not yet shown to beat the average scanned stock."


@pytest.mark.parametrize("prompt", [daily_read.SYSTEM_PROMPT, free_read.MARKET_READ_PROMPT])
def test_the_writer_is_not_told_a_strong_setup_is_proven(prompt: str) -> None:
    assert "conviction early-turn" not in prompt
    assert "not yet shown to beat the average scanned stock" in prompt
