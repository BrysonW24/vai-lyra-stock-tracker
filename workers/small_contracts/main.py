"""New US government contracts won by small listed companies.

Lyra's list of the week's new contracts (src/lib/ingestion/new-contracts.ts) holds the 25 largest, which small
companies are almost never among. This reads further down the same list, from the same source, and keeps a contract
only when its winner is surely one listed company worth under US$2 billion.

Two weeks are read each night: the last one, and the one that ended 90 days ago, because defence contracts are
published about 90 days late. Every row carries the day its contract was signed, so a late one never reads as new.

- The company: the winner's name must be the SEC's name for one company and no other (`company_of`). A doubtful
  name is left out: a missed contract is better than another company's.
- The size: Finnhub's market value, from the weekly list (reference_stocks, with the day it was read) or asked for
  now. A company with no value in US dollars is left out, never guessed.
- The rows go in gov_awards under a kind of their own, so the messages, the Track Record and the crossover job, which
  read the other kinds, do not change because more is read.

Run: python -m workers.small_contracts.main   (.github/workflows/nightly-maintenance.yml)
"""
from __future__ import annotations

import os
import re
import tempfile
import time
from datetime import date, datetime, timedelta, timezone
from typing import Any, Callable
from urllib.parse import quote

from workers.emerging_winner.fresh_events import SMALL_CONTRACT_KIND, symbol_of_winner
from workers.emerging_winner.universe_source import company_names_by_symbol
from workers.emerging_winner.usaspending_source import CONTRACT_AWARD_TYPE_CODES, USASPENDING_API, normalize_company_name
from workers.finnhub_http import FinnhubError, FinnhubKeyRefused, finnhub_get, skip_without_key
from workers.stock_scanner.config import load_settings
from workers.stock_scanner.log_safety import describe_error
from workers.stock_scanner.logger import get_logger
from workers.stock_scanner.supabase_repo import SupabaseRepository

LOGGER = get_logger("small_contracts")

SEARCH_URL = f"{USASPENDING_API}/search/spending_by_award/"
FIELDS = ["Award ID", "Recipient Name", "Recipient UEI", "Awarding Agency", "Award Amount", "Base Obligation Date", "Description", "PSC"]
# The largest contracts read in each week, 100 to a request.
MOST_READ = 500
PAGE = 100
WEEK_DAYS = 7
DEFENCE_DELAY_DAYS = 90
SMALL_UNDER_USD_M = 2_000
# The weekly list goes round every company in about a month.
SIZE_GOOD_FOR_DAYS = 35
# About a minute of asking. The rest are asked on the next night, while their week is still being read.
MOST_SIZES_ASKED = 60

# A different business registered under a listed company's exact name, by its federal number. The app keeps the same
# list (NAMESAKE_UEIS in src/lib/ingestion/usaspending.ts); a test fails when they drift.
NAMESAKE_UEIS = frozenset({"VEPWEWJ7J1L5"})
# Words a company adds to its name that say more than its legal form. "Lionheart Holdings" and "Lionheart LLC" are not
# surely one company, so a one-word name needs to match without them.
MORE_THAN_LEGAL = frozenset({"HOLDINGS", "HOLDING", "GROUP", "USA"})
# Listed companies whose whole name is one plain English word: the SEC's list held against a dictionary, 26 Dec 2026.
# Any business can be called "Progressive" or "Tidewater", so the name alone does not say which one won.
PLAIN_WORDS = frozenset("""
ACCELERANT ALEXANDERS ALKERMES ALPHABET AMBARELLA AMPLITUDE ANDERSONS ASSURANT ATLANTICA AUTHENTIC AWARENESS BASANITE
BLACKBERRY BOUNDLESS BRUNSWICK CAPSTONE CARNIVAL CATERPILLAR CELANESE CINGULATE COHERENT DREAMLAND EMBRACER EMPLOYERS
ENERGIZER ENHANCED EQUITABLE ESCALADE EXPONENT EYEPOINT FARMHOUSE FREQUENCY GRANDSTAND HARMONIC HUNTSMAN HYPERFINE
IMMERSION INNOVATE INTELLIGENT INTERDIGITAL INTERFACE INTRUSION LAKESIDE LEMONADE LIFEWARD LIONHEART MARKETWISE MESOBLAST
NAVIGATOR NEURAXIS NEWMARKET ORGANOGENESIS PENUMBRA POSITRON PROGRESSIVE PRUDENTIAL RECTITUDE REFORMATION RELIABILITY
RELIANCE SAFEHOLD SARTORIUS SCHOLASTIC SEABOARD SENTINEL SNOWFLAKE SOUTHERN SOUTHLAND SPECIFICITY STARBUCKS STEPSTONE
STEREOTAXIS STEWARDS STRATEGY SYNAPTICS SYNOPSYS TAPESTRY TIDEWATER TRANSOCEAN UNIVERSAL VISIONARY WATERDROP WHIRLPOOL
WOODWARD
""".split())
EMPTY_WORDS = re.compile(r"^(see (the )?(statement of work|sow|attached)|express report\b)", re.IGNORECASE)


def weeks(today: date) -> list[tuple[date, date]]:
    late = today - timedelta(days=DEFENCE_DELAY_DAYS)
    return [(end - timedelta(days=WEEK_DAYS), end) for end in (today, late)]


def fetch_page(start: date, end: date, page: int, post: Callable[..., Any] | None = None, sleep: Callable[[float], None] = time.sleep) -> dict[str, Any]:
    """One page of the contracts first signed in the window, largest first. Asked twice before it is a failure."""
    if post is None:
        import requests

        post = requests.post
    body = {
        "filters": {
            "award_type_codes": CONTRACT_AWARD_TYPE_CODES,
            "time_period": [{"start_date": start.isoformat(), "end_date": end.isoformat(), "date_type": "new_awards_only"}],
        },
        "fields": FIELDS,
        "sort": "Award Amount",
        "order": "desc",
        "limit": PAGE,
        "page": page,
    }
    for attempt in (1, 2):
        try:
            response = post(SEARCH_URL, json=body, timeout=30)
            response.raise_for_status()
            data = response.json()
            if not isinstance(data.get("results"), list):
                raise ValueError("no list of results in the answer")
            return data
        except Exception:  # noqa: BLE001 - the second failure is raised as it is
            if attempt == 2:
                raise
            sleep(5)
    raise AssertionError("unreachable")


def largest(start: date, end: date, page: Callable[[date, date, int], dict[str, Any]] = fetch_page, sleep: Callable[[float], None] = time.sleep) -> list[dict[str, Any]]:
    rows: list[dict[str, Any]] = []
    for number in range(1, MOST_READ // PAGE + 1):
        data = page(start, end, number)
        rows += data["results"]
        if not data["results"] or not (data.get("page_metadata") or {}).get("hasNext"):
            break
        sleep(0.6)
    return rows[:MOST_READ]


def _adds_more(name: str) -> bool:
    return bool(MORE_THAN_LEGAL & set(re.split(r"[^A-Z0-9]+", name.upper())))


def company_of(row: dict[str, Any], winners: dict[str, str], names: dict[str, dict]) -> str | None:
    """The listed company that surely won this contract, or None."""
    winner = str(row.get("Recipient Name") or "")
    if row.get("Recipient UEI") in NAMESAKE_UEIS:
        return None
    name = normalize_company_name(winner)
    symbol = winners.get(name) if name not in PLAIN_WORDS else None
    if symbol and " " not in name and (_adds_more(winner) or _adds_more(str(names[symbol].get("title") or ""))):
        return None
    return symbol


def stored_sizes(client: Any, symbols: list[str], now: datetime) -> dict[str, float]:
    """Market value in millions of US dollars, for the companies the weekly list read in the last month."""
    if not symbols:
        return {}
    rows = (
        client.table("reference_stocks").select("symbol,currency,market_cap_m,profiled_at")
        .in_("symbol", symbols).gte("profiled_at", (now - timedelta(days=SIZE_GOOD_FOR_DAYS)).isoformat())
        .limit(1000).execute().data or []
    )
    return {row["symbol"]: float(row["market_cap_m"]) for row in rows if row.get("market_cap_m") and row.get("currency") == "USD"}


def asked_size(symbol: str, api_key: str, get: Callable[..., Any] = finnhub_get) -> float | None:
    profile = get("stock/profile2", {"symbol": symbol}, api_key) or {}
    value = profile.get("marketCapitalization")
    # The profile must be this company's own: Finnhub can answer for another listing of it, in another currency.
    if profile.get("ticker") != symbol or profile.get("currency") != "USD" or not isinstance(value, (int, float)) or value <= 0:
        return None
    return float(value)


def sizes_of(client: Any, symbols: list[str], api_key: str, now: datetime, get: Callable[..., Any] = finnhub_get) -> tuple[dict[str, float], int, int]:
    """Sizes in US$ millions, how many were asked for, and how many of those calls failed."""
    sizes = stored_sizes(client, symbols, now)
    asked = failed = 0
    for symbol in [s for s in symbols if s not in sizes][:MOST_SIZES_ASKED]:
        asked += 1
        try:
            size = asked_size(symbol, api_key, get)
        except FinnhubKeyRefused:
            raise
        except FinnhubError:
            failed += 1
            continue
        if size is not None:
            sizes[symbol] = size
    return sizes, asked, failed


def amount_text(amount: float) -> str:
    """As the app writes it (formatUsd): $1.2B, $48M, $75K."""
    if amount >= 1_000_000_000:
        return f"${amount / 1_000_000_000:.1f}B"
    if amount >= 1_000_000:
        return f"${int(amount / 1_000_000 + 0.5)}M"
    if amount >= 1_000:
        return f"${int(amount / 1_000 + 0.5)}K"
    return f"${int(amount + 0.5)}"


def _own_words(row: dict[str, Any]) -> str:
    text = " ".join(str(row.get("Description") or "").split())
    if text and not EMPTY_WORDS.match(text):
        return text
    return " ".join(str((row.get("PSC") or {}).get("description") or "").split())


def award_row(row: dict[str, Any], symbol: str, start: date, end: date, read_at: datetime) -> dict[str, Any] | None:
    """The row to keep, or None: every figure needs its record, its buyer, a positive amount and a signing day in the week read."""
    record = row.get("generated_internal_id")
    agency = str(row.get("Awarding Agency") or "").strip()
    amount = row.get("Award Amount")
    signed = str(row.get("Base Obligation Date") or "")[:10]
    if not record or not agency or not isinstance(amount, (int, float)) or amount <= 0 or not start.isoformat() <= signed <= end.isoformat():
        return None
    return {
        "id": f"small-{record}",
        "region": "US",
        "kind": SMALL_CONTRACT_KIND,
        "agency": agency,
        "recipient": str(row["Recipient Name"]).strip(),
        "tickers": [symbol],
        "theme": None,
        "amount_text": amount_text(float(amount)),
        "amount_usd": amount,
        "award_date": signed,
        "summary": _own_words(row),
        "source_name": "USAspending",
        "source_url": f"https://www.usaspending.gov/award/{quote(str(record), safe='')}",
        "read_at": read_at.isoformat(),
    }


def run(
    client: Any,
    names: dict[str, dict],
    api_key: str,
    *,
    now: datetime,
    page: Callable[[date, date, int], dict[str, Any]] = fetch_page,
    get: Callable[..., Any] = finnhub_get,
    sleep: Callable[[float], None] = time.sleep,
) -> dict[str, int]:
    winners = symbol_of_winner(names)
    won: list[tuple[str, dict[str, Any], date, date]] = []
    read = weeks_failed = 0
    for start, end in weeks(now.date()):
        try:
            rows = largest(start, end, page, sleep)
        except Exception as exc:  # noqa: BLE001 - one week that did not answer must not cost the other
            weeks_failed += 1
            LOGGER.warning("a week of contracts was not read (%s)", describe_error(exc))
            continue
        read += len(rows)
        won += [(symbol, row, start, end) for row in rows if (symbol := company_of(row, winners, names))]
    symbols = list(dict.fromkeys(symbol for symbol, *_ in won))
    sizes, asked, sizes_failed = sizes_of(client, symbols, api_key, now, get)
    kept = {
        row["id"]: row
        for symbol, found, start, end in won
        if sizes.get(symbol, SMALL_UNDER_USD_M) < SMALL_UNDER_USD_M and (row := award_row(found, symbol, start, end, now))
    }
    if kept:
        client.table("gov_awards").upsert(list(kept.values()), on_conflict="id").execute()
    return {
        "read": read, "matched": len(won), "companies": len(symbols), "no_size": sum(s not in sizes for s in symbols),
        "sizes_asked": asked, "sizes_failed": sizes_failed, "kept": len(kept), "weeks_failed": weeks_failed,
    }


def main() -> None:
    repo = SupabaseRepository(load_settings())
    if not repo.enabled:
        LOGGER.info("Supabase not configured - nothing to store")
        return
    if skip_without_key("small contracts", repo):
        return
    run_id = repo.create_run("small_contracts", "1d")
    try:
        names = company_names_by_symbol(tempfile.mkdtemp())
        if not names:
            raise RuntimeError("SEC gave no company names")
        counts = run(repo.client, names, os.environ["FINNHUB_API_KEY"], now=datetime.now(timezone.utc))
        LOGGER.info("small contracts: %s", " ".join(f"{name}={count}" for name, count in counts.items()))
        # A night when a source did not answer must not look like a night when nobody small won anything.
        failed = counts["weeks_failed"] > 0 or counts["sizes_failed"] * 2 > counts["sizes_asked"]
        repo.finish_run(run_id, status="failed" if failed else "success", payload=counts)
    except Exception as exc:  # noqa: BLE001 - the reason goes in the log without a key or an address
        repo.finish_run(run_id, status="failed", error_message=describe_error(exc))
        LOGGER.error("Small contracts failed: %s", describe_error(exc))
        raise SystemExit(1) from None
    if failed:
        raise SystemExit(1)


if __name__ == "__main__":
    main()
