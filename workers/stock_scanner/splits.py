"""
Share splits against a reader's own record, before the portfolio overlay is worked out.

Prices from Yahoo are restated for a split; a recorded quantity and average price are not. Left
alone, a 10-for-1 split reads as a 90% loss and sends a loss alert for it. The record says which side
of the split it was written on: the price paid beside that day's restated close is either about the
split ratio (old shares: converted here, never written back) or about one (new shares). When it is
neither, the holding gets no overlay rather than a wrong one.

The same rules run in the web app: src/lib/holding-splits.ts.
"""
from __future__ import annotations

import io
import logging
import math
from contextlib import contextmanager, redirect_stderr, redirect_stdout
from dataclasses import replace
from datetime import date, timedelta

from workers.stock_scanner.models import PortfolioPosition

LOGGER = logging.getLogger(__name__)

SMALL = math.log(1.25)
TOLERANCE = math.log(1.35)


class YahooSplits:
    """Split history and restated closes from yfinance, each symbol asked once a run."""

    def __init__(self) -> None:
        self._splits: dict[str, list[tuple[str, float]]] = {}

    def splits(self, symbol: str) -> list[tuple[str, float]]:
        if symbol not in self._splits:
            import yfinance as yf

            series = yf.Ticker(symbol).splits
            self._splits[symbol] = [(stamp.date().isoformat(), float(factor)) for stamp, factor in series.items() if factor > 0]
        return self._splits[symbol]

    def close_on(self, symbol: str, day: str) -> float | None:
        import yfinance as yf

        end = date.fromisoformat(day) + timedelta(days=1)
        frame = yf.Ticker(symbol).history(start=(end - timedelta(days=11)).isoformat(), end=end.isoformat(), auto_adjust=False, actions=False)
        closes = [float(value) for value in frame["Close"].tolist() if value == value and value > 0] if not frame.empty else []
        return closes[-1] if closes else None


def _near(ratio: float, target: float, factor: float) -> bool:
    return abs(math.log(ratio / target)) < min(TOLERANCE, abs(math.log(factor)) / 2)


def split_state(
    position: PortfolioPosition,
    splits: list[tuple[str, float]],
    close_on,
    today: date,
    current_price: float | None,
) -> tuple[str, float]:
    """('none' | 'before' | 'after' | 'unknown', factor)."""
    bought = str(position.purchase_date)[:10] if position.purchase_date else None
    year_ago = (today - timedelta(days=365)).isoformat()
    factor = 1.0
    for day, ratio in splits:
        if day <= today.isoformat() and (day > bought if bought else day >= year_ago):
            factor *= ratio
    if abs(math.log(factor)) <= SMALL or position.average_buy_price is None or position.average_buy_price <= 0:
        return "none", 1.0
    if bought is None:
        looks_old = bool(current_price and current_price > 0) and _near(position.average_buy_price / current_price, factor, factor)
        return ("unknown" if looks_old else "none"), factor
    close = close_on(position.symbol, bought)
    if not close or close <= 0:
        return "unknown", factor
    ratio = position.average_buy_price / close
    if _near(ratio, factor, factor):
        return "before", factor
    return ("after" if _near(ratio, 1.0, factor) else "unknown"), factor


@contextmanager
def _silent():
    """The source names the symbol in its own errors, a held name can be private, and these logs are public."""
    muted = logging.root.manager.disable
    logging.disable(logging.CRITICAL)
    try:
        with redirect_stdout(io.StringIO()), redirect_stderr(io.StringIO()):
            yield
    finally:
        logging.disable(muted)


def adjust_positions_for_splits(
    positions: list[PortfolioPosition],
    current_prices: dict[str, float | None],
    history,
    today: date,
) -> list[PortfolioPosition]:
    """Positions counted in today's shares. A history that cannot be read leaves the record as it is."""
    adjusted: list[PortfolioPosition] = []
    converted = withheld = unread = 0
    for position in positions:
        if position.symbol not in current_prices:
            adjusted.append(position)
            continue
        try:
            with _silent():
                state, factor = split_state(position, history.splits(position.symbol), history.close_on, today, current_prices[position.symbol])
        except Exception:  # noqa: BLE001 - counted below; no history is not a reason to drop a holding
            unread += 1
            adjusted.append(position)
            continue
        if state == "unknown":
            withheld += 1
        elif state == "before":
            converted += 1
            adjusted.append(
                replace(
                    position,
                    quantity=position.quantity * factor,
                    average_buy_price=position.average_buy_price / factor,
                    stop_loss_price=position.stop_loss_price / factor if position.stop_loss_price else position.stop_loss_price,
                    take_profit_price=position.take_profit_price / factor if position.take_profit_price else position.take_profit_price,
                )
            )
        else:
            adjusted.append(position)
    # Counts only: these logs are public.
    if converted or withheld or unread:
        LOGGER.info("Share splits: converted=%s withheld=%s history_unread=%s", converted, withheld, unread)
    return adjusted
