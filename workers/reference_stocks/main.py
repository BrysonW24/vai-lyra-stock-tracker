"""The weekly reference stock list: symbol, name, exchange, currency, market cap and website domain
for US and ASX common stocks, from Finnhub (board row 442).

Finnhub lists symbols in one call per exchange but gives market cap and website only per company,
one call each at about 54 a minute. A run therefore profiles a bounded batch, never-profiled names
first and then the oldest, so the list fills in over a few weeks and stays fresh after that. Every
scanned name (from the stored scan list) and the kept starter and large company lists go first, every week.

Run: python -m workers.reference_stocks.main
"""

from __future__ import annotations

import csv
import io
import json
import os
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Callable
from urllib.parse import urlparse

from workers.finnhub_http import FinnhubError, FinnhubKeyRefused, finnhub_get
from workers.stock_scanner.config import load_settings
from workers.stock_scanner.logger import get_logger
from workers.stock_scanner.supabase_repo import SupabaseRepository, every_row

LOGGER = get_logger("reference_stocks")

# Finnhub exchange code -> the suffix a Yahoo-style symbol carries. US names carry none. Finnhub's
# code for the ASX is "AX".
ASX_EXCHANGE = "AX"
EXCHANGES = {"US": "", ASX_EXCHANGE: ".AX"}
# Kept list of large US companies: profiled first, so ticker search finds them.
LARGE_US_COMPANIES = Path(__file__).resolve().parents[2] / "content" / "large-us-companies.json"
# Profile calls per run (about 54 a minute): 2,400 is about 45 minutes.
BATCH = int(os.environ.get("REFERENCE_STOCKS_BATCH", "2400"))
COMMON = "Common Stock"
# The ASX's own listed-companies file is a fallback for names Finnhub will not list. OFF until the founder
# has confirmed the ASX website terms allow storing the names and codes: set REFERENCE_STOCKS_ASX_FILE=1.
ASX_FALLBACK_ON = os.environ.get("REFERENCE_STOCKS_ASX_FILE", "") == "1"


def domain_of(url: str | None) -> str | None:
    """'https://www.commbank.com.au/personal' -> 'commbank.com.au'."""
    if not url:
        return None
    host = urlparse(url if "//" in url else f"//{url}").hostname or ""
    host = host.lower().removeprefix("www.")
    return host or None


# Endings that say what kind of company it is in law, not which one. "Holdings" and "Group" are not here: Acme
# Holdings and Acme Group can be two companies.
_LEGAL_ENDINGS = {"inc", "incorporated", "corp", "corporation", "co", "company", "ltd", "limited", "plc", "llc", "lp", "nv", "sa", "ag", "se", "ab"}


def _company_key(name: str) -> str:
    text = name.casefold().replace(".", "").replace("'", "").replace("&", " and ")
    words = "".join(ch if ch.isalnum() else " " for ch in text).split()
    if len(words) > 1 and words[0] == "the":
        words = words[1:]
    while len(words) > 1 and words[-1] in _LEGAL_ENDINGS:
        words.pop()
    return "".join(words)  # with no spaces, so "A. O. Smith" is "A.O. Smith"


def same_company(one: str | None, other: str | None) -> bool:
    """Whether two names are one company's, whatever their case, full stops or legal ending. Strict about every other
    word: a detail dropped by mistake is a gap, and one kept by mistake is a wrong fact. A missing name matches nothing."""
    key = _company_key(one or "")
    return bool(key) and key == _company_key(other or "")


def symbol_of(raw: str, suffix: str) -> str:
    """Finnhub writes ASX names as 'CBA.AX' already; US names bare. Never double the suffix."""
    raw = raw.strip().upper()
    return raw if (not suffix or raw.endswith(suffix.upper())) else f"{raw}{suffix}"


ASX_FILE = "https://www.asx.com.au/asx/research/ASXListedCompanies.csv"


def asx_listed(fetch: Callable[[str], str] | None = None) -> dict[str, str]:
    """Every ASX-listed company from the ASX's own public listed-companies file, as {CODE.AX: name}.

    Used when Finnhub will not list the ASX on this key. The file is the exchange's own list (company
    name, code, GICS group), refreshed daily; only the name and code are kept, no prices or sizes.
    """
    if fetch is None:
        import requests

        def fetch(url: str) -> str:
            response = requests.get(url, headers={"User-Agent": "Lyra research (listed names only)"}, timeout=60)
            response.raise_for_status()
            return response.text

    lines = fetch(ASX_FILE).splitlines()
    start = next((i for i, line in enumerate(lines) if line.lower().startswith("company name,")), None)
    if start is None:
        raise FinnhubError("ASX listed-companies file: header row not found")
    found: dict[str, str] = {}
    for row in csv.DictReader(io.StringIO("\n".join(lines[start:]))):
        code = (row.get("ASX code") or "").strip().upper()
        name = (row.get("Company name") or "").strip().rstrip(".")
        if 2 <= len(code) <= 5 and code.isalnum() and name:
            found[f"{code}.AX"] = name.title()
    return found


def listed(
    api_key: str,
    get=finnhub_get,
    refused: dict[str, str] | None = None,
    asx: Callable[[], dict[str, str]] = asx_listed,
    asx_fallback: bool | None = None,
) -> dict[str, str]:
    """Every common stock listed on the exchanges above, as {symbol: name}.

    One exchange refusing (a free key is not allowed every exchange's list) does not stop the others:
    the refusal is named, logged and recorded in `refused`, and the ASX falls back to its own public
    file. It raises only when no exchange answered at all.

    Finnhub answers a list the plan does not cover with HTTP 401, the same status as a wrong key (its
    free plan lists US names only, so the ASX list is always a 401). A 401 therefore means "the key is
    refused" only when no exchange answered: once one list came back, the key works and the 401 was
    that exchange's plan. Every 10 Dec 2026 run died here, after the US list had already answered.
    """
    found: dict[str, str] = {}
    refused = refused if refused is not None else {}
    asx_fallback = ASX_FALLBACK_ON if asx_fallback is None else asx_fallback
    answered = False
    key_refusal: FinnhubKeyRefused | None = None
    for exchange, suffix in EXCHANGES.items():
        try:
            rows = get("stock/symbol", {"exchange": exchange}, api_key, timeout=60) or []
        except FinnhubKeyRefused as exc:
            key_refusal = key_refusal or exc
            refused[exchange] = f"stock/symbol: HTTP 401 - the {exchange} list is not on this Finnhub plan"
            LOGGER.warning("Finnhub refused the %s symbol list (HTTP 401)", exchange)
            continue
        except FinnhubError as exc:
            refused[exchange] = str(exc)
            LOGGER.warning("Finnhub refused the %s symbol list (%s)", exchange, exc)
            continue
        answered = True
        for row in rows:
            if row.get("type") != COMMON or not row.get("symbol"):
                continue
            found[symbol_of(str(row["symbol"]), suffix)] = str(row.get("description") or row["symbol"]).title()
    if key_refusal is not None and not answered:
        raise key_refusal  # no list answered and at least one said 401: the key itself is refused, write nothing
    if asx_fallback and (ASX_EXCHANGE in refused or not any(s.endswith(".AX") for s in found)):
        try:
            from_asx = asx()
            found.update(from_asx)
            LOGGER.info("ASX names from the ASX's own listed-companies file: %s", len(from_asx))
        except Exception as exc:  # noqa: BLE001 - a missing fallback must not hide the Finnhub answer
            LOGGER.warning("ASX listed-companies file unavailable (%s)", type(exc).__name__)
    if not found:
        raise FinnhubError("no exchange answered: " + "; ".join(f"{k}: {v}" for k, v in refused.items()))
    return found


def row_from_profile(symbol: str, listed_name: str, profile: dict[str, Any], now: datetime) -> dict[str, Any] | None:
    """One table row, or None when Finnhub has no profile for the name (nothing about it is invented)."""
    if not profile or not profile.get("ticker"):
        return None
    cap = profile.get("marketCapitalization")
    size = float(cap) if isinstance(cap, (int, float)) and cap > 0 else None
    return {
        "symbol": symbol,
        "name": str(profile.get("name") or listed_name),
        "exchange": str(profile.get("exchange") or ""),
        # The currency is the size's own: with no size there is nothing for it to describe.
        "currency": (profile.get("currency") or None) if size is not None else None,
        "country": profile.get("country") or None,
        "market_cap_m": size,
        "domain": domain_of(profile.get("weburl")),
        "industry": profile.get("finnhubIndustry") or None,
        "profiled_at": now.isoformat(),
    }


def listing_row(symbol: str, name: str, now: datetime, answered: bool = False) -> dict[str, Any] | None:
    """The row for a listed name with no profile: only what the listing itself says.

    `answered` means Finnhub replied and holds no profile. A US name is stored by name only then: after a
    failed call it is left out, so the next run asks for it again."""
    if not symbol.endswith(".AX"):
        if not answered:
            return None
        return {"symbol": symbol, "name": name, "exchange": "", "currency": None, "country": None, "market_cap_m": None, "domain": None, "industry": None, "profiled_at": now.isoformat()}
    return {"symbol": symbol, "name": name, "exchange": "ASX", "currency": "AUD", "country": "AU", "market_cap_m": None, "domain": None, "industry": None, "profiled_at": now.isoformat()}


def order(symbols: dict[str, str], profiled: dict[str, str], priority: set[str]) -> list[str]:
    """Priority names first, then never-profiled, then the stalest. Stable and deterministic."""
    def key(symbol: str) -> tuple[int, str, str]:
        return (0 if symbol in priority else 1, profiled.get(symbol, ""), symbol)

    return sorted(symbols, key=key)


def table_missing(client: Any) -> bool:
    try:
        client.table("reference_stocks").select("symbol").limit(1).execute()
        return False
    except Exception as exc:  # noqa: BLE001 - only "no such table" means "not applied yet"
        if getattr(exc, "code", "") == "PGRST205":
            return True
        raise


def stored_rows(client: Any) -> list[dict[str, Any]]:
    """Every stored symbol with its name, when it was last asked for, its website and its industry, page by page,
    so past 1000 names none are mistaken for new. A failed read stops the run before anything is written."""
    return every_row(lambda: client.table("reference_stocks").select("symbol,name,profiled_at,domain,industry").order("symbol"))


def run(client: Any, api_key: str, priority: set[str], get=finnhub_get, batch: int = BATCH, now: datetime | None = None, asx: Callable[[], dict[str, str]] = asx_listed, asx_fallback: bool | None = None) -> dict[str, int]:
    now = now or datetime.now(timezone.utc)
    refused: dict[str, str] = {}
    symbols = listed(api_key, get, refused, asx, asx_fallback)
    # A name listed only by the ASX file (Finnhub refused the ASX) would be refused a profile too:
    # it is stored by name and code alone, and no profile call is spent on it.
    unprofilable = {s for s in symbols if s.endswith(".AX")} if ASX_EXCHANGE in refused else set()
    saved = {row["symbol"]: row for row in stored_rows(client)}
    profiled = {symbol: str(row["profiled_at"]) for symbol, row in saved.items()}
    written = skipped = failed = 0
    for symbol in order(symbols, profiled, priority)[:batch]:
        profile: Any = None  # None: not asked, or the call failed. {}: Finnhub answered and holds no profile.
        if symbol not in unprofilable:
            try:
                profile = get("stock/profile2", {"symbol": symbol}, api_key)
            except FinnhubError:
                failed += 1
        answered = profile == {}
        row = row_from_profile(symbol, symbols[symbol], profile, now)
        if row is None and symbol in profiled:
            # A failed or empty call must never overwrite a name that was profiled before: its size and
            # domain are real, and this week's silence is not news. After a failed call it keeps its old
            # profiled_at, so it is retried first next run. After an empty answer only that date moves, so
            # it waits its turn again and does not take a call every week.
            if answered:
                client.table("reference_stocks").update({"profiled_at": now.isoformat()}).eq("symbol", symbol).execute()
            skipped += 1
            continue
        if row is None:
            # A name Finnhub lists but will not profile (its free plan profiles US names only, and it holds
            # nothing for some of those) is still worth finding by name: it is stored with no size or domain,
            # never with invented ones. On 20 December 2026, 589 of 2,400 calls stored nothing.
            row = listing_row(symbol, symbols[symbol], now, answered)
            if row is None:
                skipped += 1
                continue
        # Finnhub sometimes answers without a website or industry it gave before: the saved one stays. A size it
        # leaves out does go blank, because an old one would carry no date. A symbol can pass to another company, so
        # they stay only under the same company's name.
        before = saved.get(symbol, {})
        if same_company(before.get("name"), row["name"]):
            for detail in ("domain", "industry"):
                row[detail] = row[detail] or before.get(detail)
        client.table("reference_stocks").upsert(row, on_conflict="symbol").execute()
        written += 1
    return {"listed": len(symbols), "written": written, "skipped": skipped, "failed": failed, "refused": len(refused)}


def known_symbols(client: Any) -> set[str]:
    """The names read first every week: all the scanned ones, then the starter and large company lists.

    The scanned names come from the stored scan list, so a longer list needs no change here. A name Finnhub does not
    call a common stock is still not in the reference list, wherever it stands: ARM and ASML were missing on
    26 December 2026 although both are read first.
    """
    from workers.market_events.main import universe_symbols
    from workers.stock_scanner.universe import NASDAQ_TECH_UNIVERSE

    large = json.loads(LARGE_US_COMPANIES.read_text())["companies"]
    scanned = {symbol.upper() for symbol in universe_symbols(client)}
    return scanned | {ticker.symbol.upper() for ticker in NASDAQ_TECH_UNIVERSE} | {company["symbol"] for company in large}


def main() -> None:
    api_key = os.environ.get("FINNHUB_API_KEY", "")
    repo = SupabaseRepository(load_settings())
    if not repo.enabled:
        print("::notice::reference stocks skipped: the database is not set, so there is nothing real to store.")
        return
    if table_missing(repo.client):
        print("::notice::reference_stocks does not exist yet (migration 089 not applied), so nothing was recorded.")
        return
    asx_error = None
    if os.environ.get("REFERENCE_STOCKS_EODHD_DIRECTORY") == "1":
        from .asx_directory import DirectoryUnavailable, fetch_directory, persist_directory

        try:
            names = fetch_directory(os.environ.get("APP_BASE_URL", ""), os.environ.get("UPDATES_PUBLISH_SECRET", ""))
            if names is None:
                LOGGER.info("EODHD ASX directory is disabled in the app; stored rows kept")
            else:
                written = persist_directory(repo.client, names)
                LOGGER.info("EODHD ASX directory: listed=%s changed=%s", len(names), written)
        except DirectoryUnavailable as exc:
            asx_error = str(exc)
            LOGGER.warning("EODHD ASX directory unavailable (%s); stored rows kept", asx_error)
        except Exception as exc:  # noqa: BLE001 - no response body, URL or credential reaches public Actions logs
            asx_error = type(exc).__name__
            LOGGER.warning("EODHD ASX directory persistence failed (%s)", asx_error)

    if not api_key:
        print("::notice::reference stocks Finnhub refresh skipped: FINNHUB_API_KEY is not set.")
        if asx_error:
            raise SystemExit(f"reference stocks: ASX directory failed ({asx_error})")
        return
    try:
        counts = run(repo.client, api_key, known_symbols(repo.client))
    except FinnhubKeyRefused as exc:
        raise SystemExit(f"reference stocks: key refused, nothing written ({exc})") from None
    LOGGER.info(
        "Reference stocks: listed=%s written=%s skipped=%s failed=%s exchanges_refused=%s",
        counts["listed"], counts["written"], counts["skipped"], counts["failed"], counts["refused"],
    )
    if counts["written"] == 0 and (counts["failed"] > 0 or counts["refused"] > 0):
        raise SystemExit("reference stocks: every profile call failed")
    if asx_error:
        raise SystemExit(f"reference stocks: ASX directory failed ({asx_error})")


if __name__ == "__main__":
    main()
