"""The weekly reference stock list: symbol, name, exchange, currency, market cap and website domain
for US and ASX common stocks, from Finnhub (board row 442).

Finnhub lists symbols in one call per exchange but gives market cap and website only per company,
one call each at about 54 a minute. A run therefore profiles a bounded batch, never-profiled names
first and then the oldest, so the list fills in over a few weeks and stays fresh after that. Symbols
Lyra already knows (the scanner's names, the type-ahead seed) go first.

Run: python -m workers.reference_stocks.main
"""

from __future__ import annotations

import csv
import io
import os
from datetime import datetime, timezone
from typing import Any, Callable
from urllib.parse import urlparse

from workers.finnhub_http import FinnhubError, FinnhubKeyRefused, finnhub_get
from workers.stock_scanner.config import load_settings
from workers.stock_scanner.logger import get_logger
from workers.stock_scanner.supabase_repo import SupabaseRepository

LOGGER = get_logger("reference_stocks")

# Finnhub exchange code -> the suffix a Yahoo-style symbol carries. US names carry none.
ASX_EXCHANGE = "AX"
EXCHANGES = {"US": "", ASX_EXCHANGE: ".AX"}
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
    """
    found: dict[str, str] = {}
    key_verified = False
    refused = refused if refused is not None else {}
    asx_fallback = ASX_FALLBACK_ON if asx_fallback is None else asx_fallback
    for exchange, suffix in EXCHANGES.items():
        try:
            rows = get("stock/symbol", {"exchange": exchange}, api_key, timeout=60) or []
        except FinnhubKeyRefused as exc:
            if not key_verified:
                # A symbol-list 401 can be specific to the endpoint or exchange. General news
                # is a separate, known-working endpoint for the same repository secret.
                try:
                    get("news", {"category": "general"}, api_key)
                except FinnhubKeyRefused:
                    raise FinnhubKeyRefused(
                        "Finnhub returned HTTP 401 on stock/symbol and general news; "
                        "check the active FINNHUB_API_KEY in GitHub Actions"
                    ) from None
                except FinnhubError as probe_error:
                    raise FinnhubError(
                        f"{exchange} stock/symbol returned HTTP 401; "
                        f"general news could not verify the key ({probe_error})"
                    ) from None
                key_verified = True
                LOGGER.info("Finnhub accepted the key on general news")
            refused[exchange] = f"{exc}; key accepted on general news"
            LOGGER.warning("Finnhub refused the %s symbol list (HTTP 401)", exchange)
            continue
        except FinnhubError as exc:
            refused[exchange] = str(exc)
            LOGGER.warning("Finnhub refused the %s symbol list (%s)", exchange, exc)
            rows = []
        for row in rows:
            if row.get("type") != COMMON or not row.get("symbol"):
                continue
            found[symbol_of(str(row["symbol"]), suffix)] = str(row.get("description") or row["symbol"]).title()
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
    """One table row, or None when Finnhub has no profile for the name (it is skipped, not invented)."""
    if not profile or not profile.get("ticker"):
        return None
    cap = profile.get("marketCapitalization")
    return {
        "symbol": symbol,
        "name": str(profile.get("name") or listed_name),
        "exchange": str(profile.get("exchange") or ""),
        "currency": profile.get("currency") or None,
        "country": profile.get("country") or None,
        "market_cap_m": float(cap) if isinstance(cap, (int, float)) and cap > 0 else None,
        "domain": domain_of(profile.get("weburl")),
        "industry": profile.get("finnhubIndustry") or None,
        "profiled_at": now.isoformat(),
    }


def listing_row(symbol: str, name: str, now: datetime) -> dict[str, Any] | None:
    """The row for a listed name with no profile: only what the listing itself says."""
    if not symbol.endswith(".AX"):
        return None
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


PAGE_ROWS = 1000  # PostgREST caps a response at 1000 rows whatever .limit() says


def stored_rows(client: Any) -> list[dict[str, Any]]:
    """Every stored (symbol, profiled_at), page by page, so past 1000 names none are mistaken for new."""
    rows: list[dict[str, Any]] = []
    while True:
        page = (
            client.table("reference_stocks").select("symbol,profiled_at").order("symbol")
            .range(len(rows), len(rows) + PAGE_ROWS - 1).execute().data
        ) or []
        if not page:
            return rows
        rows.extend(page)
        if len(page) < PAGE_ROWS:
            return rows


def run(client: Any, api_key: str, priority: set[str], get=finnhub_get, batch: int = BATCH, now: datetime | None = None, asx: Callable[[], dict[str, str]] = asx_listed, asx_fallback: bool | None = None) -> dict[str, int]:
    now = now or datetime.now(timezone.utc)
    refused: dict[str, str] = {}
    symbols = listed(api_key, get, refused, asx, asx_fallback)
    # A name listed only by the ASX file (Finnhub refused the ASX) would be refused a profile too:
    # it is stored by name and code alone, and no profile call is spent on it.
    unprofilable = {s for s in symbols if s.endswith(".AX")} if ASX_EXCHANGE in refused else set()
    profiled = {row["symbol"]: str(row["profiled_at"]) for row in stored_rows(client)}
    written = skipped = failed = 0
    for symbol in order(symbols, profiled, priority)[:batch]:
        if symbol in unprofilable:
            profile = {}
        else:
            try:
                profile = get("stock/profile2", {"symbol": symbol}, api_key)
            except FinnhubError:
                profile = {}
                failed += 1
        row = row_from_profile(symbol, symbols[symbol], profile, now)
        if row is None and symbol in profiled:
            # A failed or empty call must never overwrite a name that was profiled before: its size and
            # domain are real, and this week's silence is not news. It keeps its old profiled_at, so it
            # is retried first next run.
            skipped += 1
            continue
        if row is None:
            # A name Finnhub lists but will not profile (its free plan profiles US names only) is still
            # worth finding by name: it is stored with no size or domain, never with invented ones.
            row = listing_row(symbol, symbols[symbol], now)
            if row is None:
                skipped += 1
                continue
        client.table("reference_stocks").upsert(row, on_conflict="symbol").execute()
        written += 1
    return {"listed": len(symbols), "written": written, "skipped": skipped, "failed": failed, "refused": len(refused)}


def known_symbols() -> set[str]:
    from workers.stock_scanner.universe import NASDAQ_TECH_UNIVERSE

    return {ticker.symbol.upper() for ticker in NASDAQ_TECH_UNIVERSE}


def main() -> None:
    api_key = os.environ.get("FINNHUB_API_KEY", "").strip()
    if os.environ.get("REFERENCE_STOCKS_CHECK_ONLY") == "true":
        if not api_key:
            raise SystemExit("Finnhub check failed: FINNHUB_API_KEY is unset")
        refused: dict[str, str] = {}
        try:
            symbols = listed(api_key, refused=refused, asx_fallback=False)
            for exchange, suffix in EXCHANGES.items():
                if exchange in refused:
                    continue
                symbol = next((name for name in symbols if name.endswith(".AX") == bool(suffix)), None)
                if symbol is None:
                    refused[exchange] = "no common stocks returned"
                    continue
                try:
                    profile = finnhub_get("stock/profile2", {"symbol": symbol}, api_key)
                except FinnhubError as exc:
                    refused[exchange] = str(exc)
                    continue
                if not isinstance(profile, dict) or not profile.get("name"):
                    refused[exchange] = "sample company profile was empty"
        except FinnhubError as exc:
            raise SystemExit(f"Finnhub check failed: {exc}") from None
        LOGGER.info("Finnhub check: listed=%s, database writes=0", len(symbols))
        if refused:
            raise SystemExit("Finnhub check found incomplete access: " + "; ".join(
                f"{exchange}: {reason}" for exchange, reason in refused.items()
            ))
        return
    repo = SupabaseRepository(load_settings())
    if not api_key or not repo.enabled:
        print("::notice::reference stocks skipped: FINNHUB_API_KEY or the database is not set, so there is nothing real to fetch or store.")
        return
    if table_missing(repo.client):
        print("::notice::reference_stocks does not exist yet (migration 089 not applied), so nothing was recorded.")
        return
    try:
        counts = run(repo.client, api_key, known_symbols())
    except FinnhubKeyRefused as exc:
        raise SystemExit(f"reference stocks: key refused, nothing written ({exc})") from None
    LOGGER.info(
        "Reference stocks: listed=%s written=%s skipped=%s failed=%s exchanges_refused=%s",
        counts["listed"], counts["written"], counts["skipped"], counts["failed"], counts["refused"],
    )
    if counts["written"] == 0 and (counts["failed"] > 0 or counts["refused"] > 0):
        raise SystemExit("reference stocks: every profile call failed")


if __name__ == "__main__":
    main()
