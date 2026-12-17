"""
Per-ticker story counts for the news page.

What this measures: how many high or medium relevance stories the last news read matched to a
ticker. That is all. It is context, not a trade signal, and it is a count of one read's stories,
not a window of history (the read only fetches what the providers return at that moment).

What it deliberately does NOT produce (removed 2026-12-17):
- a 0-100 "hype" score: it stopped rising at five stories, so every busy name landed on 83 or 84,
  and a fifth of it came from an assumed 70% positive share that nothing measured;
- a trend (rising / steady / cooling): no earlier counts were ever passed in, so it was always
  "steady";
- a positive share: sentiment is not measured here.
Those fields stay on the HypeScore tuple and the hype_scores columns, always None, so the worker
overwrites any old invented value with null. Do not build a replacement score here.
"""

from __future__ import annotations

from typing import NamedTuple, Optional


class HypeScore(NamedTuple):
    """What the last news read counted for a ticker."""

    ticker: str
    hype_score: Optional[int]  # always None: no measured score exists
    recent_count: int  # high + medium relevance stories in the last news read
    positive_pct: Optional[int]  # always None: sentiment is not measured
    trend: Optional[str]  # always None: no earlier counts are kept
    acceleration: Optional[float]  # always None


def compute_hype_per_ticker(
    ticker: str,
    news_items: list[tuple[str, str, int]],  # (ticker, relevance, score)
) -> HypeScore:
    """Count a ticker's high and medium relevance stories from one news read."""
    count = sum(1 for _, relevance, _score in news_items if relevance in ("high", "medium"))
    return HypeScore(
        ticker=ticker,
        hype_score=None,
        recent_count=count,
        positive_pct=None,
        trend=None,
        acceleration=None,
    )


def build_hype_map(
    tickers_to_items: dict[str, list[tuple[str, str, int]]],
) -> dict[str, HypeScore]:
    """Counts for several tickers: ticker -> HypeScore."""
    return {ticker: compute_hype_per_ticker(ticker, items) for ticker, items in tickers_to_items.items()}
