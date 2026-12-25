"""New US government contracts won by small listed companies.

Lyra's list of the week's new contracts (src/lib/ingestion/new-contracts.ts) holds the 25 largest, which small
companies are almost never among. This reads further down the same list, from the same source, and keeps a contract
only when its winner is surely one listed company worth under US$2 billion.

Two weeks are read each night: the last one, and the one that ended 90 days ago, because defence contracts are
published about 90 days late. Every row carries the day its contract was signed, so a late one never reads as new.
A week that stops early keeps what was read, and the run says how far it got (`weeks` in its payload), which the
Small Caps page repeats (src/lib/small-contracts.ts).

- The company: the winner's name must be the SEC's name for one company and no other (`company_of`). A doubtful
  name is left out: a missed contract is better than another company's.
- The size: Finnhub's market value, from the weekly list (reference_stocks, with the day it was read) or asked for
  now and added to that list. A company with no value in US dollars is left out and counted, never guessed.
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
from workers.reference_stocks.main import row_from_profile
from workers.stock_scanner.config import load_settings
from workers.stock_scanner.log_safety import describe_error
from workers.stock_scanner.logger import get_logger
from workers.stock_scanner.supabase_repo import SupabaseRepository

LOGGER = get_logger("small_contracts")

SEARCH_URL = f"{USASPENDING_API}/search/spending_by_award/"
FIELDS = ["Award ID", "Recipient Name", "Recipient UEI", "Awarding Agency", "Award Amount", "Base Obligation Date", "Description", "PSC"]
# The largest contracts read in each week, 100 to a request.
MOST_READ = 2_000
PAGE = 100
PAUSE_SECONDS = 0.6
# A week takes about 46 seconds. One that is slower stops here and keeps what it has.
WEEK_SECONDS = 80
WEEK_DAYS = 7
DEFENCE_DELAY_DAYS = 90
SMALL_UNDER_USD_M = 2_000
# The weekly list goes round every company in about a month.
SIZE_GOOD_FOR_DAYS = 35
# Finnhub's free plan allows 60 calls a minute, shared with the other jobs. A full wait before each call keeps these at
# about 27 a minute: `finnhub_get` counts its own 1.1 seconds from the start of the call before, so a shorter wait here
# would take its place and not add to it. Every profile found is kept, so the companies past the limit are asked on the
# next nights, while their week is still being read. A company Finnhub has no profile for is asked again each night.
MOST_SIZES_ASKED = 40
SIZE_PAUSE_SECONDS = 2.2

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
            response = post(SEARCH_URL, json=body, timeout=20)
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


def largest(
    start: date,
    end: date,
    page: Callable[[date, date, int], dict[str, Any]] = fetch_page,
    sleep: Callable[[float], None] = time.sleep,
    clock: Callable[[], float] = time.monotonic,
) -> tuple[list[dict[str, Any]], bool]:
    """The week's largest contracts, one page at a time, and whether all that were wanted were read."""
    rows: list[dict[str, Any]] = []
    stop_at = clock() + WEEK_SECONDS
    for number in range(1, MOST_READ // PAGE + 1):
        if number > 1:
            sleep(PAUSE_SECONDS)
        if clock() >= stop_at:
            LOGGER.warning("a week of contracts was slow: stopped after %s", len(rows))
            return rows, False
        try:
            data = page(start, end, number)
        except Exception as exc:  # noqa: BLE001 - what was read so far is kept
            LOGGER.warning("a week of contracts stopped after %s (%s)", len(rows), describe_error(exc))
            return rows, False
        rows += data["results"]
        if not data["results"] or not (data.get("page_metadata") or {}).get("hasNext"):
            return rows, bool(rows)
    return rows, True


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


def usd_size(row: dict[str, Any]) -> float | None:
    """Market value in millions of US dollars, from a row of the weekly list. None when it is not surely in US dollars.

    Finnhub's currency word is not proof: on 26 Dec 2026 it said USD beside Bank Negara Indonesia at 381 trillion and
    Maersk at 306 billion, which fit rupiah and kroner. So the company must be a US one as well.
    """
    sure = row.get("currency") == "USD" and row.get("country") == "US"
    return float(row["market_cap_m"]) if row.get("market_cap_m") and sure else None


def stored_sizes(client: Any, symbols: list[str], now: datetime) -> dict[str, float | None]:
    """The companies the weekly list read in the last month. None is an answer too: it has no usable size."""
    if not symbols:
        return {}
    rows = (
        client.table("reference_stocks").select("symbol,currency,country,market_cap_m,profiled_at")
        .in_("symbol", symbols).gte("profiled_at", (now - timedelta(days=SIZE_GOOD_FOR_DAYS)).isoformat())
        .limit(1000).execute().data or []
    )
    return {row["symbol"]: usd_size(row) for row in rows}


def sizes_of(
    client: Any, names: dict[str, dict], symbols: list[str], api_key: str, now: datetime,
    get: Callable[..., Any] = finnhub_get, sleep: Callable[[float], None] = time.sleep,
) -> tuple[dict[str, float | None], dict[str, int]]:
    """Sizes in US$ millions, asked for in the order given, and what could not be learned."""
    sizes = stored_sizes(client, symbols, now)
    unknown = [symbol for symbol in symbols if symbol not in sizes]
    learned: list[dict[str, Any]] = []
    asked = failed = 0
    for symbol in unknown[:MOST_SIZES_ASKED]:
        sleep(SIZE_PAUSE_SECONDS)
        asked += 1
        try:
            profile = get("stock/profile2", {"symbol": symbol}, api_key) or {}
        except FinnhubKeyRefused:
            failed += 1
            LOGGER.warning("Finnhub refused the key: no more sizes are asked for")
            break
        except FinnhubError:
            failed += 1
            continue
        # The profile must be this company's own: Finnhub can answer for another listing of it, in another currency.
        row = row_from_profile(symbol, str(names[symbol].get("title") or symbol), profile, now)
        if row is None or profile.get("ticker") != symbol:
            sizes[symbol] = None
            continue
        learned.append(row)
        sizes[symbol] = usd_size(row)
    if learned:
        # The weekly list's own rows, a few weeks early, so no company is asked about twice in a month.
        client.table("reference_stocks").upsert(learned, on_conflict="symbol").execute()
    return sizes, {"sizes_asked": asked, "sizes_failed": failed, "sizes_waiting": len(unknown) - asked}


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
) -> dict[str, Any]:
    winners = symbol_of_winner(names)
    won: list[tuple[str, dict[str, Any], date, date]] = []
    read: list[dict[str, Any]] = []
    for start, end in weeks(now.date()):
        rows, whole = largest(start, end, page, sleep)
        read.append({"from": start.isoformat(), "to": end.isoformat(), "read": len(rows), "whole": whole})
        won += [(symbol, row, start, end) for row in rows if (symbol := company_of(row, winners, names))]
    # Smallest contract first: those winners are the ones the week's 25 largest never reach.
    won.sort(key=lambda found: found[1].get("Award Amount") or 0)
    symbols = list(dict.fromkeys(symbol for symbol, *_ in won))
    sizes, asking = sizes_of(client, names, symbols, api_key, now, get, sleep)
    kept: dict[str, dict[str, Any]] = {}
    for symbol, found, start, end in won:
        size = sizes.get(symbol)
        if size is not None and size < SMALL_UNDER_USD_M and (row := award_row(found, symbol, start, end, now)):
            kept[row["id"]] = row
    if kept:
        client.table("gov_awards").upsert(list(kept.values()), on_conflict="id").execute()
    return {
        "wanted": MOST_READ, "weeks": read, "matched": len(won), "companies": len(symbols),
        "no_size": sum(sizes.get(symbol) is None for symbol in symbols), **asking, "kept": len(kept),
    }


def went_wrong(counts: dict[str, Any]) -> bool:
    """A source that did not answer must not look like a night when nobody small won anything. A part read is said on the page instead."""
    return any(week["read"] == 0 for week in counts["weeks"]) or counts["sizes_failed"] * 2 > counts["sizes_asked"]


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
        failed = went_wrong(counts)
        repo.finish_run(run_id, status="failed" if failed else "success", payload=counts)
    except Exception as exc:  # noqa: BLE001 - the reason goes in the log without a key or an address
        repo.finish_run(run_id, status="failed", error_message=describe_error(exc))
        LOGGER.error("Small contracts failed: %s", describe_error(exc))
        raise SystemExit(1) from None
    if failed:
        raise SystemExit(1)


if __name__ == "__main__":
    main()
