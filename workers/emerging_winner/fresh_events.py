"""The names Lyra has just read something new about, so they go first in tonight's Rising names run instead of
waiting up to ten weeks for their turn.

Only what other jobs have already stored is read: new US government contracts, insider purchases, company filings
and company news. No outside source is asked. The insider, filing and news jobs cover the companies Lyra already
scans, so a small company outside them can come forward through a contract only: its winner's name is stored
whether or not Lyra follows it, and is matched here to the SEC's own list of companies.

Going first says nothing about a company. It is read and scored like any other name.
"""
from __future__ import annotations

import logging
from datetime import date, datetime, timedelta, timezone
from typing import Any

from .usaspending_source import normalize_company_name, passes_single_token_guard

logger = logging.getLogger("emerging_winner.fresh")

# An event counts for a week, and a name read in the last week does not come forward again. The two are the same
# length on purpose: one event moves a company forward once, and a company in the news every day once a week.
FRESH_DAYS = 7
# A contract a small listed company won, kept by workers/small_contracts beside the week's 25 largest.
SMALL_CONTRACT_KIND = "small_contract"
# More than any table holds for a week today (47 contracts in the busiest), and under the 1,000 rows an answer is cut at.
_ROWS = 900


def symbol_of_winner(company_names: dict[str, dict]) -> dict[str, str]:
    """Company name -> symbol, for names that belong to one company only. A name two companies share, or one plain
    word, is left out: a missed contract is better than another company's."""
    companies: dict[str, dict[int, str]] = {}
    for symbol, company in company_names.items():
        name = normalize_company_name(str(company.get("title") or ""))
        if name and passes_single_token_guard(name) and symbol.isalpha():
            # The SEC lists a company's ordinary shares before its warrants and notes.
            companies.setdefault(name, {}).setdefault(company["cik"], symbol.upper())
    return {name: next(iter(found.values())) for name, found in companies.items() if len(found) == 1}


def _rows(client: Any, table: str, columns: str, day_column: str, since: date, **only: str) -> list[dict[str, Any]]:
    """One table's rows since a day, newest first. A table that cannot be read gives none: the run goes on without it."""
    try:
        query = client.table(table).select(columns).gte(day_column, since.isoformat())
        for column, value in only.items():
            query = query.eq(column, value)
        return query.order(day_column, desc=True).limit(_ROWS).execute().data or []
    except Exception:  # noqa: BLE001 - coming forward is extra; the rotation never depends on it
        logger.warning("%s could not be read: its names wait for their turn", table)
        return []


def fresh_names(client: Any, company_names: dict[str, dict], *, today: date | None = None) -> list[str]:
    """Names with something new in the last week, in the order they go forward: contracts, insider purchases,
    filings, then news, newest first in each. A name the run has read in the last week is left out."""
    if client is None:
        return []
    day = today or datetime.now(timezone.utc).date()
    since = day - timedelta(days=FRESH_DAYS - 1)
    winners = symbol_of_winner(company_names)

    found: list[str] = []
    contracts = [row for kind in ("new_contract", SMALL_CONTRACT_KIND) for row in _rows(client, "gov_awards", "recipient, tickers, award_date", "award_date", since, kind=kind)]
    for row in sorted(contracts, key=lambda row: str(row["award_date"]), reverse=True):
        matched = winners.get(normalize_company_name(str(row.get("recipient") or "")))
        found += row.get("tickers") or ([matched] if matched else [])
    for table, columns, day_column in (
        ("insider_buys", "symbol, filed_on", "filed_on"),
        ("filing_summaries", "symbol, filed", "filed"),
        ("ticker_news_map", "ticker, published_at", "published_at"),
    ):
        found += [row.get("symbol") or row.get("ticker") or "" for row in _rows(client, table, columns, day_column, since)]
    names = list(dict.fromkeys(name.upper() for name in found if name))
    if not names:
        return []

    try:
        read = (
            client.table("emerging_winner_predictions").select("symbol")
            .in_("symbol", names).gte("predicted_at", (day - timedelta(days=FRESH_DAYS)).isoformat())
            .limit(_ROWS).execute().data or []
        )
    except Exception:  # noqa: BLE001 - not knowing who was just read, nobody is moved forward
        logger.warning("the last week's names could not be read: nobody goes first tonight")
        return []
    done = {str(row["symbol"]).upper() for row in read}
    return [name for name in names if name not in done]
