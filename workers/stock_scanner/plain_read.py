"""The plain read under a score: up to three sentences, written by the engine from its own facts.

A fixed rule, no AI: the score's band, the MACD state and where the price sits against its
60-bar low. No advice and no buy or sell words. The live daily engine writes the same sentences
from the same facts (src/lib/engine-read.ts); contracts/trend-read-vectors.json holds both to it.
"""

from __future__ import annotations

import math

# The score's band as the read's headline: the same bands as the score tag on the ticker page.
BAND_SENTENCE = {
    "strong_setup": "Beaten down and turning up.",
    "watchlist_setup": "Beaten down and starting to turn.",
    "no_signal": "No setup here right now.",
    "weakening": "The setup is weakening.",
    "invalidated": "The earlier setup no longer holds.",
}

# The MACD state (derived_features.macd_state) as one sentence. Neutral says nothing.
MOMENTUM_SENTENCE = {
    "bearish_but_improving": "Momentum is improving but has not confirmed.",
    "bullish_cross": "Momentum has just turned up.",
    "bearish_cross": "Momentum has just turned down.",
    "weakening": "Momentum is fading.",
}


def low_span(timeframe: str) -> str:
    """"60-day" on daily bars. Any other scan counts bars, so it says "60-bar" (an hourly scan's 60 bars are about 9 days)."""
    return "60-day" if timeframe in ("1d", "daily") else "60-bar"


def _whole(value: float) -> int:
    """Round half up, as JavaScript's Math.round does for a positive number. Python's round() halves to even."""
    return math.floor(value + 0.5)


def plain_read(
    signal_status: str,
    macd_state: str | None,
    distance_from_60_period_low: float | None,
    timeframe: str,
) -> list[str]:
    """Up to three sentences: the band, momentum, then where the price sits against its low.

    A fact the engine does not hold is left out, never guessed.
    """
    lines: list[str] = []
    band = BAND_SENTENCE.get(signal_status)
    if band:
        lines.append(band)
    momentum = MOMENTUM_SENTENCE.get(macd_state or "")
    if momentum:
        lines.append(momentum)
    distance = distance_from_60_period_low
    if distance is not None and math.isfinite(distance):
        whole = _whole(abs(distance))
        span = low_span(timeframe)
        if whole == 0:
            lines.append(f"It sits at its {span} low.")
        elif distance > 0:
            lines.append(f"It sits {whole}% above its {span} low.")
        else:
            lines.append(f"It sits {whole}% below its {span} low.")
    return lines
