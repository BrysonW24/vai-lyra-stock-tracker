"""Where a reader stands against the money goal they set, for the weekly report and the monthly review.

The goal is operator_profiles.goal_target_amount (migration 037), an account value in the reader's base
currency. Standing is their holdings at stored closes plus the cash they entered, computed here. When
any holding cannot be priced or converted, no total is stated: a partial one would understate the
reader's position. Facts only - nothing about what to buy or sell.

OFF unless ENABLE_GOAL_STANDING is true. The figures go in the message body and the reader's own record
of it (ai_runs), and nowhere else: not the event payload, the alert log or the job log.
"""

from __future__ import annotations

from datetime import datetime, timedelta
from typing import Any

from workers.stock_scanner.daily_read import _number, _parse_time, _truthy
from workers.stock_scanner.generation_record import Generation, prompt_version, record_generation
from workers.stock_scanner.log_safety import describe_error
from workers.stock_scanner.logger import get_logger
from workers.stock_scanner.models import PortfolioPosition
from workers.stock_scanner.splits import YahooSplits, adjust_positions_for_splits

LOGGER = get_logger("stock_scanner.goal_standing")

AGENT = "goal_standing"
PRICE_MAX_AGE = timedelta(days=5)  # the same as the app's context card
SYMBOLS_PREFIX = {"AUD": "A$", "USD": "US$"}


def _amount(value: float, currency: str) -> str:
    return f"{SYMBOLS_PREFIX.get(currency, currency + ' ')}{value:,.0f}"


def _rows(query: Any) -> list[dict[str, Any]]:
    return query.execute().data or []


def _holdings_value(repo: Any, timeframe: str, user_id: str, base: str, now: datetime, history: YahooSplits | None = None) -> tuple[float, int] | None:
    """(value in the base currency, holdings counted), or None when any one cannot be valued."""
    client = repo.client
    positions = _rows(client.table("portfolio_positions").select("symbol,quantity,average_buy_price,purchase_date,currency").eq("user_id", user_id).eq("is_active", True).limit(1000))
    total, symbols, rate = 0.0, set(), None
    for row in positions:
        symbol = str(row.get("symbol") or "").upper()
        quantity = _number(row.get("quantity")) or 0.0
        if quantity <= 0:
            continue
        # A name listed anywhere but the US or the ASX (.L, .TO, a pence quote) is not valued in dollars:
        # with its own currency not known for certain, no total is made, the same as an unpriced holding.
        if "." in symbol and not symbol.endswith(".AX"):
            return None
        currency = "AUD" if symbol.endswith(".AX") else str(row.get("currency") or "USD").upper()
        if not (len(currency) == 3 and currency.isalpha()):
            return None
        latest = _rows(
            client.table("stock_candles").select("close,candle_time").eq("symbol", symbol).eq("timeframe", timeframe).order("candle_time", desc=True).limit(1)
        )
        close = _number(latest[0].get("close")) if latest else None
        seen = _parse_time(latest[0].get("candle_time")) if latest else None
        if not close or close <= 0 or seen is None or now - seen > PRICE_MAX_AGE:
            return None
        if history:
            # The close is restated for a split and the saved count is not.
            lot = PortfolioPosition(id=None, symbol=symbol, quantity=quantity, average_buy_price=_number(row.get("average_buy_price")), purchase_date=row.get("purchase_date"))
            counted = adjust_positions_for_splits([lot], {symbol: close}, history, now)
            if not counted or counted[0].splits_unread:
                return None
            quantity = counted[0].quantity
        value = close * quantity
        if currency != base:
            if {currency, base} != {"AUD", "USD"}:
                return None
            if rate is None:
                # US dollars per Australian dollar, and only from a snapshot of the last week.
                if not repo.load_snapshot_value_at_or_after("audusd_price", now - timedelta(days=7)):
                    return None
                rate = repo.load_latest_snapshot_value("audusd_price")
            if not rate or rate <= 0:
                return None
            value = value / rate if base == "AUD" else value * rate
        total += value
        symbols.add(symbol)
    return total, len(symbols)


def standing(repo: Any, timeframe: str, user_id: str, now: datetime, history: YahooSplits | None = None) -> str | None:
    """The line for this reader, or None when they set no goal or there is nothing to measure."""
    client = repo.client
    profile = _rows(client.table("operator_profiles").select("goal_target_amount,cash_available").eq("user_id", user_id).limit(1))
    target = _number(profile[0].get("goal_target_amount")) if profile else None
    if not target or target <= 0:
        return None
    account = _rows(client.table("profiles").select("base_currency").eq("id", user_id).limit(1))
    base = str((account[0].get("base_currency") if account else None) or "").upper()
    if not base:
        # No saved currency: the goal figure is given as written, never as US dollars, and nothing is compared with it.
        return f"Your goal: {target:,.0f} (your currency is not set, so no total is compared with it)."
    goal = _amount(target, base)

    held = _holdings_value(repo, timeframe, user_id, base, now, history)
    if held is None:
        return f"Your goal: {goal}. Lyra could not price every holding this time, so no total is compared with it."
    value, count = held
    cash = _number(profile[0].get("cash_available"))
    if not count and cash is None:
        return None

    parts = []
    if count:
        parts.append(f"holdings {_amount(value, base)} at the latest stored prices")
    parts.append(f"cash you entered {_amount(cash, base)}" if cash is not None else "no cash figure entered")
    total = value + (cash or 0.0)
    gap = target - total
    # Rounded down, so a goal is never shown as reached before it is.
    pct = int(total * 100 // target)
    where = f"{_amount(gap, base)} to go" if gap > 0 else "the goal figure is reached"
    return f"Your goal: {goal}. Now {_amount(total, base)} ({', '.join(parts)}): {pct}% of the goal, {where}."


def add_goal_standing(repo: Any, timeframe: str, user_id: str, body: str, now: datetime, history: YahooSplits | None = None) -> str:
    """The message body with the reader's standing before its closing line; unchanged when the switch is
    off, there is no goal, or anything cannot be read."""
    if not _truthy("ENABLE_GOAL_STANDING") or not getattr(repo, "client", None):
        return body
    try:
        line = standing(repo, timeframe, user_id, now, history)
    except Exception as exc:  # noqa: BLE001 - the review still goes without this line
        LOGGER.warning("could not work out a goal standing: %s", describe_error(exc))
        return body
    if line is None:
        return body
    record_generation(
        repo.client,
        Generation(agent_name=AGENT, prompt_version=prompt_version(AGENT, "v1"), input_text=line, text_parts=[line], user_id=user_id),
    )
    lines = body.split("\n")
    lines.insert(max(len(lines) - 1, 0), line)
    return "\n".join(lines)
