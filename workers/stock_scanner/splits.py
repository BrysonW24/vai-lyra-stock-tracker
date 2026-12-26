"""
Share splits against a reader's own record, before the portfolio overlay is worked out.

Prices from Yahoo are restated for a split; a recorded quantity and average price are not. Left
alone, a 10-for-1 split reads as a 90% loss and sends a loss alert for it. The record says which side
of the split it was written on: the price paid beside that day's restated close is either about the
split ratio (old shares: converted here, never written back) or about one (new shares). When it is
neither, the holding gets no overlay rather than a wrong one. A lot saved with no price paid has no
price to compare, so it converts on its buy date alone, or is left unchecked (and counted as such)
when the date is unknown too.

A price the reader typed (a watch level, a stop, the price when a name was added) carries no such
evidence, so it goes by date: divided by every split that took effect after it was set, never written
back. Both days, the one it was set on and today, are read on the symbol's own exchange session
(`set_day`, `session_today`): a split dated the 10th takes effect when that exchange opens on the
10th, whatever the reader's own date is. The reader's date is for display only. With no date and a split in the past year, or with a history that cannot be read, it is left
unchecked: no alert, no trigger. The web app words these lines the same way.

The same rules run in the web app: src/lib/holding-splits.ts.
"""
from __future__ import annotations

import io
import logging
import math
from contextlib import contextmanager, redirect_stderr, redirect_stdout
from dataclasses import replace
from datetime import date, datetime, timedelta, timezone
from zoneinfo import ZoneInfo

from workers.stock_scanner.models import PortfolioPosition, WatchlistItem
from workers.stock_scanner.same_company import CompanyCheck

LOGGER = logging.getLogger(__name__)

SMALL = math.log(1.25)
TOLERANCE = math.log(1.35)


class YahooSplits:
    """Split history and restated closes from yfinance, each symbol asked once a run.

    `names` is what Lyra calls each ticker. One the source now gives another company raises AnotherCompany, which the
    callers count as a history they could not read: another company's split restates nothing."""

    def __init__(self, names: dict[str, str] | None = None) -> None:
        self._company = CompanyCheck(names)
        self._splits: dict[str, list[tuple[str, float]]] = {}

    def splits(self, symbol: str) -> list[tuple[str, float]]:
        self._company.before_read(symbol)
        if symbol not in self._splits:
            import yfinance as yf

            # A lost connection comes back as an empty history, not an error. A share that trades has days, so
            # no days at all means unread, never "no splits". The callers count an error as not checked.
            listing = yf.Ticker(symbol)
            frame = listing.history(period="max")
            if frame.empty:
                raise ConnectionError("no split history came back")
            self._company.after_read(symbol, listing)
            self._splits[symbol] = [(stamp.date().isoformat(), float(factor)) for stamp, factor in frame["Stock Splits"].items() if factor > 0]
        return self._splits[symbol]

    def close_on(self, symbol: str, day: str) -> float | None:
        import yfinance as yf

        self._company.before_read(symbol)
        end = date.fromisoformat(day) + timedelta(days=1)
        listing = yf.Ticker(symbol)
        frame = listing.history(start=(end - timedelta(days=11)).isoformat(), end=end.isoformat(), auto_adjust=False, actions=False)
        self._company.after_read(symbol, listing)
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
    factor = 1.0
    for day, ratio in splits:
        if day <= today.isoformat() and (day > bought if bought else True):
            factor *= ratio
    if abs(math.log(factor)) <= SMALL:
        return "none", 1.0
    if position.average_buy_price is None or position.average_buy_price <= 0:
        # No price paid to compare with a close: the buy date alone says which side of the split the
        # shares were counted on. With no date either, the count cannot be checked.
        return ("before" if bought else "unknown"), factor
    if bought is None:
        # A split of any age may be missing from an undated record: only a price near today's says it is not.
        looks_new = bool(current_price and current_price > 0) and _near(position.average_buy_price / current_price, 1.0, factor)
        return ("none" if looks_new else "unknown"), factor
    close = close_on(position.symbol, bought)
    if not close or close <= 0:
        return "unknown", factor
    ratio = position.average_buy_price / close
    if _near(ratio, factor, factor):
        return "before", factor
    return ("after" if _near(ratio, 1.0, factor) else "unknown"), factor


def _exchange(symbol: str) -> tuple[ZoneInfo, int]:
    """(zone, minutes after local midnight the session opens) for the exchange a symbol trades on."""
    if symbol.upper().endswith(".AX"):
        return ZoneInfo("Australia/Sydney"), 10 * 60
    return ZoneInfo("America/New_York"), 9 * 60 + 30


def set_day(set_at: str | None, symbol: str = "") -> str | None:
    """The exchange day whose session a stored stamp belongs to; a bare date is taken as that day.

    A split dated the 11th takes effect when that exchange opens on the 11th: before the open the last
    price is still the session before. The web app reads it the same way (sessionDay in
    src/lib/saved-price-since.ts, setDay in src/lib/level-splits.ts). No symbol reads as New York.
    """
    text = str(set_at or "").strip()
    try:
        if len(text) == 10:
            return date.fromisoformat(text).isoformat()
        stamp = datetime.fromisoformat(text.replace("Z", "+00:00"))
    except ValueError:
        return None
    if not stamp.tzinfo:
        return stamp.date().isoformat()
    zone, opens = _exchange(symbol)
    return (stamp - timedelta(minutes=opens)).astimezone(zone).date().isoformat()


def session_today(symbol: str = "", now: datetime | None = None) -> date:
    """The exchange day whose session is the latest one for this symbol at `now`.

    The same rule as `set_day`: before the open it is still the session before. The web app's
    `sessionToday` (src/lib/level-splits.ts) gives the same day for the same instant, which
    tests/fixtures/level-split-parity.json holds both sides to. No symbol reads as New York.
    """
    zone, opens = _exchange(symbol)
    moment = now or datetime.now(timezone.utc)
    return (moment - timedelta(minutes=opens)).astimezone(zone).date()


def as_of(when: date | datetime | None, symbol: str = "") -> date:
    """The day splits count up to for this symbol. An instant (or nothing, meaning now) is read on the
    symbol's exchange session. A bare date is a day already decided and is taken as it is."""
    if when is None or isinstance(when, datetime):
        return session_today(symbol, when)
    return when


def level_factor(splits: list[tuple[str, float]], set_at: str | None, today: date | datetime | None = None, symbol: str = "") -> float | None:
    """What to divide a typed price by; None when there is no date and a split in the past year.
    `today` is the instant of the run (read per symbol by `as_of`), or a day already decided."""
    today = as_of(today, symbol)
    day = set_day(set_at, symbol)
    if day is None:
        year_ago = (today - timedelta(days=365)).isoformat()
        return None if any(year_ago <= when <= today.isoformat() and ratio != 1 for when, ratio in splits) else 1.0
    return math.prod(ratio for when, ratio in splits if day < when <= today.isoformat())


def unchecked_line(symbol: str, level: float, ask: bool = True) -> str:
    """`ask` is False for a holding's stop or take-profit: Lyra says it is not checking it, never what to place."""
    line = f"{symbol}: your ${level:,.2f} level was set before a share split, so Lyra is not checking it."
    return f"{line} Set it again at today's share price." if ask else line


def unread_line(symbol: str, level: float) -> str:
    """For a history that could not be read: it claims no split."""
    return f"{symbol}: share split history is unavailable, so your ${level:,.2f} level is not being checked."


def split_note(typed: float) -> str:
    """Beside an adjusted level inside a sentence that already states it."""
    return f" (${typed:,.2f} before the share split)"


def later_stamp(first: str | None, second: str | None) -> str | None:
    """The later of two stored stamps; the one that can be read when only one can."""
    held = [value for value in (first, second) if set_day(value)]
    return max(held, key=lambda value: (set_day(value), str(value)), default=None)


def _divided(price: float | None, factor: float | None) -> float | None:
    return price / factor if price and factor else (None if factor is None else price)


def adjust_watchlist_for_splits(items: list[WatchlistItem], history, today: date | datetime | None = None, symbols=None) -> list[WatchlistItem]:
    """Watch levels and add-time prices in today's shares. `symbols` limits the history reads to names
    that will be checked. A history that cannot be read leaves both unchecked. `today` is the instant
    of the run: each name reads it on its own exchange session, never on the reader's date."""
    adjusted: list[WatchlistItem] = []
    converted = unchecked = unread = 0
    for item in items:
        if not (item.target_price or item.reference_price) or (symbols is not None and item.symbol not in symbols):
            adjusted.append(item)
            continue
        try:
            with quiet_source():
                splits = history.splits(item.symbol)
        except Exception:  # noqa: BLE001 - counted below
            unread += 1
            note = unread_line(item.symbol, item.target_price) if item.target_price else ""
            adjusted.append(replace(item, target_price=None, reference_price=None, target_unchecked=bool(item.target_price), level_note=note))
            continue
        # Migration 086's column dates the level. Without it, the later of the two row stamps: a level
        # changed in place moves updated_at and not created_at.
        level_by = level_factor(splits, item.target_price_set_at or later_stamp(item.created_at, item.updated_at), today, item.symbol)
        price_by = level_factor(splits, item.created_at, today, item.symbol)
        note, lost = "", False
        if item.target_price and level_by is None:
            note, lost = unchecked_line(item.symbol, item.target_price), True
            unchecked += 1
        elif item.target_price and level_by != 1:
            note = split_note(item.target_price)
            converted += 1
        adjusted.append(
            replace(
                item,
                target_price=_divided(item.target_price, level_by),
                reference_price=_divided(item.reference_price, price_by),
                target_unchecked=lost,
                level_note=note,
            )
        )
    if converted or unchecked or unread:
        LOGGER.info("Share splits on watch levels: converted=%s unchecked=%s history_unread=%s", converted, unchecked, unread)
    return adjusted


def position_levels(position: PortfolioPosition, history, today: date | datetime | None = None) -> tuple[float | None, float | None, float] | None:
    """(stop, take-profit, factor) in today's shares, or None when they cannot be placed. A price paid
    with its date says which shares the record is written in; without both, the day the row was made."""
    today = as_of(today, position.symbol)
    splits = history.splits(position.symbol)
    if position.average_buy_price and position.average_buy_price > 0 and position.purchase_date:
        state, ratio = split_state(position, splits, history.close_on, today, None)
        factor = None if state == "unknown" else (ratio if state == "before" else 1.0)
    else:
        factor = level_factor(splits, position.created_at, today, position.symbol)
    if factor is None:
        return None
    return _divided(position.stop_loss_price, factor), _divided(position.take_profit_price, factor), factor


@contextmanager
def quiet_source():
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
    today: date | datetime | None = None,
) -> list[PortfolioPosition]:
    """Positions counted in today's shares. A history that cannot be read leaves the count and cost as they
    are, with no stop or take-profit to check, and marks the holding `splits_unread`: today's price must not be
    set against that count or cost. Every lot of that share is marked, because a gain or value from some of its
    lots would read as the whole holding's. `today` is the instant of the run: each holding reads it
    on its own exchange session."""
    adjusted: list[PortfolioPosition] = []
    converted = withheld = unread = 0
    for position in positions:
        if position.symbol not in current_prices:
            adjusted.append(position)
            continue
        uncosted = not (position.average_buy_price and position.average_buy_price > 0)
        # A lot with a buy date goes through split_state below, which converts it on that date alone.
        if uncosted and (position.stop_loss_price or position.take_profit_price) and not position.purchase_date:
            try:
                with quiet_source():
                    levels = position_levels(position, history, today)
            except Exception:  # noqa: BLE001 - counted below
                unread += 1
                adjusted.append(replace(position, stop_loss_price=None, take_profit_price=None, splits_unread=True))
                continue
            if levels is None:
                withheld += 1
                adjusted.append(replace(position, stop_loss_price=None, take_profit_price=None))
            else:
                converted += levels[2] != 1
                adjusted.append(replace(position, stop_loss_price=levels[0], take_profit_price=levels[1]))
            continue
        try:
            with quiet_source():
                state, factor = split_state(position, history.splits(position.symbol), history.close_on, as_of(today, position.symbol), current_prices[position.symbol])
        except Exception:  # noqa: BLE001 - counted below; no history is not a reason to drop a holding
            unread += 1
            adjusted.append(replace(position, stop_loss_price=None, take_profit_price=None, splits_unread=True))
            continue
        if state == "unknown":
            withheld += 1
        elif state == "before":
            converted += 1
            adjusted.append(
                replace(
                    position,
                    quantity=position.quantity * factor,
                    average_buy_price=position.average_buy_price / factor if position.average_buy_price else position.average_buy_price,
                    stop_loss_price=position.stop_loss_price / factor if position.stop_loss_price else position.stop_loss_price,
                    take_profit_price=position.take_profit_price / factor if position.take_profit_price else position.take_profit_price,
                )
            )
        else:
            adjusted.append(position)
    unread_names = {position.symbol for position in adjusted if position.splits_unread}
    if unread_names:
        adjusted = [replace(position, splits_unread=True) if position.symbol in unread_names else position for position in adjusted]
    # Counts only: these logs are public.
    if converted or withheld or unread:
        LOGGER.info("Share splits: converted=%s withheld=%s history_unread=%s", converted, withheld, unread)
    return adjusted
