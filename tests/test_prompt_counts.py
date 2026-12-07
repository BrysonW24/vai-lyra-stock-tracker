"""No model prompt states how many names Lyra follows: the fact sheet carries the day's real count."""
import re

import pytest

from workers.stock_scanner.daily_read import SYSTEM_PROMPT
from workers.stock_scanner.free_read import MARKET_READ_PROMPT

FIXED_COUNT = re.compile(
    r"\b(\d{2,}|(twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety)(-\w+)?|(a |one )?hundred)\b[^.\n]{0,40}\b(stocks|names|tickers|companies)\b",
    re.IGNORECASE,
)


@pytest.mark.parametrize("prompt", [MARKET_READ_PROMPT, SYSTEM_PROMPT], ids=["market read", "daily read"])
def test_no_fixed_count_of_names(prompt):
    assert FIXED_COUNT.search(prompt) is None
    assert "the facts say how many were scanned" in prompt


def test_the_pattern_would_catch_the_old_wording():
    for old in ("follows about sixty US-listed technology stocks", "scans about a hundred US-listed technology stocks", "about 60 US tech names"):
        assert FIXED_COUNT.search(old)
