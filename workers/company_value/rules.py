"""The year of profit and the two share counts behind "price for each $1 of profit" and "company value", worked out
from one company's SEC company-facts file. Pure: no reads, no writes. The only copy of these rules; the app reads the
result (src/lib/sec/company-value.ts) and multiplies by today's price.

Profit is the last four quarters' net income, each at the figure its newest filing gives. It is added a second way, from
the yearly report and the months since, and when the two are more than 2% apart there is no figure. A fourth quarter is
not filed on its own: it is the year less the first nine months. So the check catches a missing, doubled or restated
quarter, and cannot catch a wrong figure in the yearly report itself.

Two share counts:
- The newest quarter's diluted average gives the profit a share. It ends on the same day as the profit, and is kept
  only when it accounts for its own quarter's profit (count x profit a share), so one share class is never taken for the company.
- The report's cover page counts every share on a named day. The company is valued on it only when it is within 5% of
  the diluted average. Two counts further apart need a filing to explain them, not a guess.
"""

from __future__ import annotations

from datetime import date, timedelta
from typing import Any

SALES = (
    "RevenueFromContractWithCustomerExcludingAssessedTax",
    "Revenues",
    "RevenueFromContractWithCustomerIncludingAssessedTax",
    "SalesRevenueNet",
)
PROFIT = ("NetIncomeLoss", "ProfitLoss")
REPORTS = {"10-Q", "10-K", "10-Q/A", "10-K/A"}
QUARTER_DAYS = (80, 100)
NINE_MONTH_DAYS = (260, 285)
YEAR_DAYS = (350, 380)
# A quarterly report is due every three months or so; past this the newest one is not recent.
RECENT_DAYS = 200
# Company calendars move by up to about a week from one year to the next.
CALENDAR_DRIFT = 9
SAME_PROFIT = 0.02
SAME_SHARES = 0.05
# The company itself is the problem, not its share count: one reason for both figures.
COMPANY_REASONS = {"foreign_accounts", "not_with_sec", "unclear_company", "old_report", "share_classes"}

Row = dict[str, Any]
Splits = list[tuple[str, float]]
Shares = tuple[float, str]


def days(start: str, end: str) -> int:
    return (date.fromisoformat(end) - date.fromisoformat(start)).days


def within(length: int, span: tuple[int, int]) -> bool:
    return span[0] <= length <= span[1]


def apart(a: float, b: float) -> float:
    return abs(a - b) / max(abs(a), abs(b), 1e-9)


def _is_day(value: Any) -> bool:
    try:
        return isinstance(value, str) and len(value) == 10 and bool(date.fromisoformat(value))
    except ValueError:
        return False


def _rows(facts: dict[str, Any], book: str, concept: str, unit: str | None = None) -> list[Row]:
    units = ((facts.get("facts") or {}).get(book) or {}).get(concept, {}).get("units") or {}
    picked = units.get(unit) or [] if unit else [row for rows in units.values() for row in rows]
    return [
        row
        for row in picked
        if isinstance(row.get("val"), (int, float)) and _is_day(row.get("end")) and _is_day(row.get("filed")) and (row.get("start") is None or _is_day(row["start"]))
    ]


def _newest(rows: list[Row]) -> Row | None:
    """The row filed last."""
    return max(rows, key=lambda row: (row["filed"], row["end"]), default=None)


def _spans(facts: dict[str, Any], concept: str) -> dict[tuple[str, str], list[Row]]:
    """Every period one concept was reported for, each with its rows in the order filed."""
    spans: dict[tuple[str, str], list[Row]] = {}
    for row in sorted(_rows(facts, "us-gaap", concept, "USD"), key=lambda row: row["filed"]):
        if row.get("start") and row.get("form") in REPORTS and row.get("accn"):
            spans.setdefault((row["start"], row["end"]), []).append(row)
    return spans


def files_as_foreign(facts: dict[str, Any]) -> bool:
    """Files its accounts as a foreign company (20-F or 40-F): no quarterly US reports, and often another currency."""
    rows = [
        row
        for book, concept in (("dei", "EntityCommonStockSharesOutstanding"), ("us-gaap", "NetIncomeLoss"), ("us-gaap", "ProfitLoss"), ("ifrs-full", "ProfitLoss"))
        for row in _rows(facts, book, concept)
    ]
    newest = _newest(rows)
    return bool(newest) and str(newest.get("form") or "").startswith(("20-F", "40-F", "6-K"))


def newest_period_end(facts: dict[str, Any]) -> str | None:
    """The last day of the newest period with sales or profit reported, whether or not its quarter can be read."""
    ends = [end for concept in SALES + PROFIT for start, end in _spans(facts, concept) if days(start, end) >= QUARTER_DAYS[0]]
    return max(ends, default=None)


def _changed(rows: list[Row]) -> str:
    """The day a later filing last gave this period another figure, or "" when none did."""
    return max((after["filed"] for before, after in zip(rows, rows[1:]) if after["val"] != before["val"]), default="")


def _quarters(facts: dict[str, Any], concept: str) -> dict[str, tuple[str, float, bool]]:
    """{last day: (first day, profit, restated to an unknown figure)} for every quarter one concept gives."""
    spans = _spans(facts, concept)
    out: dict[str, tuple[str, float, bool] | None] = {}
    for (start, end), rows in spans.items():
        if within(days(start, end), QUARTER_DAYS):
            # Two periods of a quarter's length ending on one day: which is the quarter is not known.
            out[end] = None if end in out else (start, rows[-1]["val"], False)
    for (start, end), year in spans.items():
        if not within(days(start, end), YEAR_DAYS) or end in out:
            continue
        nine = [(e, rows) for (s, e), rows in spans.items() if s == start and within(days(s, e), NINE_MONTH_DAYS) and within(days(e, end), QUARTER_DAYS)]
        if len(nine) != 1:
            continue
        months_end, months = nine[0]
        # The year and its nine months are on one footing only when each was given again since the other last changed.
        joined = year[-1]["filed"] >= _changed(months) and months[-1]["filed"] >= _changed(year)
        first = (date.fromisoformat(months_end) + timedelta(days=1)).isoformat()
        # Not on one footing: the figures first filed, which were, stand in for comparing only.
        out[end] = (first, year[-1]["val"] - months[-1]["val"] if joined else year[0]["val"] - months[0]["val"], not joined)
    return {end: quarter for end, quarter in out.items() if quarter}


def profit_by_yearly_report(facts: dict[str, Any], end: str) -> float | None:
    """The year to `end` as the yearly report, plus the months since, less the same months a year earlier, each at its
    newest figure. None when one of them is not filed."""
    for concept in PROFIT:
        periods = [(s, e, rows[-1]["val"]) for (s, e), rows in _spans(facts, concept).items() if e <= end]
        year = max((period for period in periods if within(days(period[0], period[1]), YEAR_DAYS)), key=lambda period: period[1], default=None)
        if not year:
            continue
        if year[1] == end:
            return year[2]
        since = next((p for p in periods if p[1] == end and abs(days(year[1], p[0]) - 1) <= CALENDAR_DRIFT), None)
        before = since and next((p for p in periods if abs(days(p[0], since[0]) - 365) <= CALENDAR_DRIFT and abs(days(p[1], since[1]) - 365) <= CALENDAR_DRIFT), None)
        if since and before:
            return year[2] + since[2] - before[2]
    return None


def years_profit(facts: dict[str, Any], today: str) -> dict[str, Any]:
    """{"profit", "from", "to"} or {"reason"}; with "quarters" and "yearly" when the year could be added both ways."""
    if files_as_foreign(facts):
        return {"reason": "foreign_accounts"}
    end = newest_period_end(facts)
    if end and days(end, today) > RECENT_DAYS:
        return {"reason": "old_report"}
    by_concept = [_quarters(facts, concept) for concept in PROFIT]
    four: list[tuple[str, float, bool]] = []
    last = end
    while last and len(four) < 4:
        # A company may change concept between periods: the first that has the quarter gives it.
        found = next(((e, quarters[e]) for quarters in by_concept for e in quarters if abs(days(e, last)) <= (1 if four else 0)), None)
        if not found:
            break
        four.insert(0, found[1])
        last = (date.fromisoformat(found[1][0]) - timedelta(days=1)).isoformat()
    if end is None or len(four) < 4:
        return {"reason": "quarter_missing"}
    total = sum(quarter[1] for quarter in four)
    yearly = profit_by_yearly_report(facts, end)
    check = {} if yearly is None else {"quarters": total, "yearly": yearly}
    if yearly is None or apart(total, yearly) > SAME_PROFIT:
        return {"reason": "restated" if any(quarter[2] for quarter in four) else "does_not_add_up", **check}
    return {"profit": total, "from": four[0][0], "to": end, **check}


def _todays_shares(count: float, since: str, splits: Splits) -> float:
    for day, factor in splits:
        if day > since:
            count *= factor
    return count


def diluted_average(facts: dict[str, Any], splits: Splits, today: str) -> Shares | None:
    """(shares, last day averaged) for the newest quarter, or for the year when the newest report is the yearly one."""
    rows = [
        row
        for row in _rows(facts, "us-gaap", "WeightedAverageNumberOfDilutedSharesOutstanding", "shares")
        if row.get("start") and (within(days(row["start"], row["end"]), QUARTER_DAYS) or within(days(row["start"], row["end"]), YEAR_DAYS))
    ]
    if not rows:
        return None
    end = max(row["end"] for row in rows)
    # The later start is the shorter span: the quarter before the year.
    start = max(row["start"] for row in rows if row["end"] == end)
    average = _newest([row for row in rows if (row["start"], row["end"]) == (start, end)])
    if not average or average["val"] <= 0 or days(end, today) > RECENT_DAYS:
        return None
    # An older average than the newest results: shares issued or bought back since are not in it.
    newest = newest_period_end(facts)
    if not newest or abs(days(end, newest)) > 1:
        return None

    def in_report(concept: str, unit: str) -> float | None:
        return next((r["val"] for r in _rows(facts, "us-gaap", concept, unit) if (r.get("start"), r["end"], r.get("accn")) == (start, end, average.get("accn"))), None)

    per_share = in_report("EarningsPerShareDiluted", "USD/shares")
    profit = in_report("NetIncomeLoss", "USD")
    if profit is None:
        profit = in_report("ProfitLoss", "USD")
    if per_share is None or profit is None:
        return None
    # Profit a share is given to the cent, so half a cent on every share is rounding.
    if abs(per_share * average["val"] - profit) > SAME_SHARES * abs(profit) + 0.005 * average["val"]:
        return None
    # A report restates its averages for a split up to the day it is filed.
    return _todays_shares(average["val"], average["filed"], splits), end


def no_value_reason(no_profit_reason: str | None, diluted: Shares | None, cover: Shares | None) -> str | None:
    """Why the company cannot be valued on its cover page count, or None when it can."""
    if no_profit_reason in COMPANY_REASONS:
        return no_profit_reason
    if not diluted or not cover:
        return "shares_not_known"
    return "share_counts_differ" if apart(cover[0], diluted[0]) > SAME_SHARES else None


def cover_count(facts: dict[str, Any], splits: Splits, today: str) -> Shares | None:
    """(shares, day counted) from the newest report's cover page."""
    rows = _rows(facts, "dei", "EntityCommonStockSharesOutstanding", "shares")
    newest = _newest(rows)
    if not newest or newest["val"] <= 0 or days(newest["end"], today) > RECENT_DAYS:
        return None
    # Two counts in one report are two classes, and which of them make the company is not said.
    if len({row["val"] for row in rows if row.get("accn") == newest.get("accn")}) > 1:
        return None
    # Split between the day counted and the day filed: which side of it the count is on is not known.
    if any(newest["end"] < day <= newest["filed"] for day, _ in splits):
        return None
    return _todays_shares(newest["val"], newest["end"], splits), newest["end"]
