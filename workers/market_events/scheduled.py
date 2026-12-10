"""Scheduled events the day before: rate decisions, earnings and ex-dividend dates, from sources already read.

Rate decision dates are the seeded, runway-tested lists in macro_calendar.py and rba_schedule.py. Earnings
come from company_events and ex-dividend dates from dividends (both already filled by their own workers).
Pure: no network. A row says a date is coming, never what will happen.
"""

from __future__ import annotations

from datetime import date, timedelta
from typing import Any

from workers.market_events.names import region_of
from workers.stock_scanner.macro_calendar import FOMC_DECISION_DATES
from workers.stock_scanner.rba_schedule import RBA_DECISION_DATES

RBA_URL = "https://www.rba.gov.au/schedules-events/board-meeting-schedules.html"
FOMC_URL = "https://www.federalreserve.gov/monetarypolicy/fomccalendars.htm"


def _row(subject: str, day: str, region: str, tickers: list[str], title: str, source_name: str, source_url: str, read_at: str, **evidence: Any) -> dict[str, Any]:
    return {
        "id": f"scheduled:{subject}:{day}",
        "kind": "scheduled",
        "subject": subject,
        "region": region,
        "session_date": day,
        "direction": None,
        "move_pct": None,
        "threshold_pct": None,
        "strength": None,
        "tickers": tickers,
        "themes": [],
        "evidence": {"title": title, **evidence},
        "thread_key": f"scheduled:{subject}",
        "thread_day": 1,
        "previous_event_id": None,
        "source_name": source_name,
        "source_url": source_url,
        "read_at": read_at,
    }


def due_days(today: date, notice_days: int) -> list[str]:
    """Today and the next `notice_days` calendar days: an event is on the record from the day before."""
    return [(today + timedelta(days=n)).isoformat() for n in range(notice_days + 1)]


def scheduled_events(
    today: date,
    read_at: str,
    notice_days: int,
    earnings: list[dict[str, Any]],
    dividends: list[dict[str, Any]],
    universe: set[str],
) -> list[dict[str, Any]]:
    """Rows for events dated within the notice window. `earnings` are company_events rows, `dividends` dividends rows."""
    window = set(due_days(today, notice_days))
    out: list[dict[str, Any]] = []
    for day in sorted(window & set(RBA_DECISION_DATES)):
        out.append(_row("rba-decision", day, "asia", [], "RBA interest rate decision", "Reserve Bank of Australia board meeting schedule", RBA_URL, read_at))
    for day in sorted(window & set(FOMC_DECISION_DATES)):
        out.append(_row("fomc-decision", day, "us", [], "US Federal Reserve rate decision", "Federal Reserve FOMC calendar", FOMC_URL, read_at))
    for item in earnings:
        ticker, day = item.get("ticker"), str(item.get("event_date") or "")[:10]
        if ticker and ticker in universe and day in window and item.get("event_type") == "earnings":
            out.append(_row(f"earnings:{ticker}", day, region_of(ticker), [ticker], str(item.get("title") or f"{ticker} earnings"), "Finnhub earnings calendar", f"https://finnhub.io/api/v1/calendar/earnings?symbol={ticker}", read_at, event_id=item.get("event_id")))
    for item in dividends:
        symbol, day = item.get("symbol"), str(item.get("ex_date") or "")[:10]
        if symbol and symbol in universe and day in window:
            out.append(_row(f"ex-dividend:{symbol}", day, region_of(symbol), [symbol], f"{symbol} goes ex-dividend", item.get("source_name") or "Yahoo Finance dividend history", item.get("source_url") or f"https://finance.yahoo.com/quote/{symbol}/history/", str(item.get("read_at") or read_at), amount=item.get("amount"), currency=item.get("currency")))
    # No row without where it came from.
    return [row for row in out if row["source_name"] and row["source_url"]]
