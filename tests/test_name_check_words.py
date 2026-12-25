"""The owner's name check (src/lib/notifications/names-to-check.ts) reads the scan's reasons for a held-back name.

These two sentences are the ones its own test reads. If one changes here, change both there, or the owner is not told.
"""

from __future__ import annotations

from datetime import datetime, timezone

import pytest

from workers.stock_scanner.models import Ticker
from workers.stock_scanner.ticker_health import unhealthy_reason


@pytest.mark.parametrize(("called", "kind", "said"), [
    ("Harbor Mining Limited", "EQUITY", 'the provider calls it "Harbor Mining Limited", we call it "Kestrel Launch"'),
    ("Harbor Daily ETF", "ETF", "the symbol now trades as a fund (Harbor Daily ETF)"),
])
def test_the_reason_for_a_name_that_no_longer_matches_keeps_its_words(called: str, kind: str, said: str) -> None:
    ticker = Ticker(symbol="KSTL", provider_symbol="KSTL", company_name="Kestrel Launch")
    assert unhealthy_reason(ticker, [], {"name": called, "type": kind}, datetime(2026, 12, 23, tzinfo=timezone.utc)) == said
