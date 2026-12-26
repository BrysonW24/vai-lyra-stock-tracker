"""Whether a ticker with a "goes ex-dividend" notice is still the company Lyra means.

The dividends job keeps a refused name's old rows, and a notice already written stays in market_events, so whoever
writes or counts those notices asks here first. Nothing is deleted: a wrong refusal puts itself right on the next read.
"""

from __future__ import annotations

from typing import Any, NamedTuple

from workers.stock_scanner.logger import get_logger
from workers.stock_scanner.same_company import AnotherCompany, saved_names
from workers.stock_scanner.splits import YahooSplits, quiet_source

LOGGER = get_logger("market_events.companies")
EX_DIVIDEND = "ex-dividend:"


class Checked(NamedTuple):
    """Tickers the source now gives another company, and tickers whose check could not be made."""

    refused: set[str]
    unread: set[str]


def check_companies(client: Any, symbols: set[str]) -> Checked:
    refused: set[str] = set()
    unread: set[str] = set()
    if not symbols:
        return Checked(refused, unread)
    names = saved_names(client)
    history = YahooSplits(names)
    for symbol in sorted(symbols):
        if not names.get(symbol.upper()):
            unread.add(symbol)  # no saved name: nothing to compare
            continue
        try:
            with quiet_source():  # it names the ticker in its own errors, and this log is public
                history.splits(symbol)
        except AnotherCompany:
            refused.add(symbol)
        except Exception:  # noqa: BLE001 - one unread name must not stop the rest
            unread.add(symbol)
    if refused or unread:
        # Counted, not named: this log is public.
        LOGGER.warning("Ex-dividend company checks: another company's=%s not checked=%s", len(refused), len(unread))
    return Checked(refused, unread)
