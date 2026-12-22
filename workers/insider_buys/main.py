"""Nightly insider purchases: when a director, officer or large owner of a scanned US company buys its shares on the
open market, keep one small row of it (`insider_buys`).

Only purchases. Insiders sell for many reasons (tax, a house, a set plan) and those trades say little; a purchase with
their own money is the one the evidence is about (Cohen, Malloy and Pomorski: 0.82% a month after non-routine trades,
1986 to 2007, and almost nothing after routine ones). Purchases are rare, so the table stays tiny. A purchase made
under a plan set in advance is kept but marked, and never counts towards a cluster.

Source: SEC EDGAR Form 4, free, no key. Each night reads only the filings of the last few days; a filing never changes,
so reading one twice writes the same row. The person is kept as SEC's number, not by name: it is only needed to tell two
buyers from one buying twice.

Run: python -m workers.insider_buys.main
First fill: INSIDER_BUYS_LOOKBACK_DAYS=365
"""

from __future__ import annotations

import os
import re
import time
import urllib.request
import xml.etree.ElementTree as ET
from datetime import datetime, timedelta, timezone
from typing import Any, Callable

from workers.emerging_winner.form4_source import FORM4_DOC_URL
from workers.emerging_winner.submissions_source import compact_submissions, fetch_submissions
from workers.emerging_winner.universe_source import DEFAULT_UA, cik_by_symbol
from workers.stock_scanner.config import load_settings
from workers.stock_scanner.log_safety import describe_error
from workers.stock_scanner.logger import get_logger
from workers.stock_scanner.supabase_repo import SupabaseRepository

LOGGER = get_logger("insider_buys")

# Filings are due two business days after the trade and the job runs nightly: a week covers a holiday and a missed night.
LOOKBACK_DAYS = 7
MAX_LOOKBACK_DAYS = 400
# SEC allows ten requests a second.
SPACING_SECONDS = 0.15


def lookback_days() -> int:
    raw = os.getenv("INSIDER_BUYS_LOOKBACK_DAYS", "").strip()
    if not raw:
        return LOOKBACK_DAYS
    if not raw.isdigit() or not 1 <= int(raw) <= MAX_LOOKBACK_DAYS:
        raise SystemExit(f"INSIDER_BUYS_LOOKBACK_DAYS must be a whole number of days from 1 to {MAX_LOOKBACK_DAYS}")
    return int(raw)


def _number(node: ET.Element | None) -> float | None:
    if node is None:
        return None
    try:
        return float(str(node.findtext("value") or node.text or "").replace(",", "").strip())
    except ValueError:
        return None


def _true(text: str | None) -> bool:
    return (text or "").strip().lower() in ("1", "true")


def parse_purchase(text: str) -> dict[str, Any] | None:
    """One Form 4 -> its open-market purchases added together, or None when it holds none or cannot be read."""
    try:
        root = ET.fromstring(re.sub(r'xmlns="[^"]+"', "", text, count=1))
    except ET.ParseError:
        return None
    shares = value = 0.0
    days: list[str] = []
    for trade in root.iter("nonDerivativeTransaction"):
        code = (trade.findtext("transactionCoding/transactionCode") or "").strip().upper()
        side = (trade.findtext("transactionAmounts/transactionAcquiredDisposedCode/value") or "").strip().upper()
        count = _number(trade.find("transactionAmounts/transactionShares"))
        price = _number(trade.find("transactionAmounts/transactionPricePerShare"))
        # Code P is a purchase in the market; grants, option exercises and gifts have codes of their own.
        if code != "P" or side != "A" or not count or not price or count <= 0 or price <= 0:
            continue
        shares += count
        value += count * price
        day = (trade.findtext("transactionDate/value") or "").strip()[:10]
        if re.fullmatch(r"\d{4}-\d{2}-\d{2}", day):
            days.append(day)
    if shares <= 0:
        return None
    # A joint filing names a person and their funds: the first owner stands for the one decision to buy.
    owner = (root.findtext("reportingOwner/reportingOwnerId/rptOwnerCik") or "").strip()
    relation = root.find("reportingOwner/reportingOwnerRelationship")
    role = "other"
    if relation is not None:
        for field, name in (("isOfficer", "officer"), ("isDirector", "director"), ("isTenPercentOwner", "large owner")):
            if _true(relation.findtext(field)):
                role = name
                break
    return {
        "owner_cik": int(owner) if owner.isdigit() else None,
        "role": role,
        "traded_on": max(days) if days else None,
        "shares": round(shares, 4),
        "value_usd": round(value),
        "planned": _true(root.findtext("aff10b5One")),
    }


def fetch_text(url: str) -> str | None:
    try:
        request = urllib.request.Request(url, headers={"User-Agent": os.environ.get("SEC_USER_AGENT", DEFAULT_UA)})
        with urllib.request.urlopen(request, timeout=30) as response:  # noqa: S310 - fixed, trusted SEC host
            return response.read().decode("utf-8", errors="replace")
    except Exception:  # noqa: BLE001 - counted by the caller, read again tomorrow
        return None


def purchases_for(
    symbol: str,
    cik: int,
    since: str,
    submissions: Callable[[int], dict[str, Any] | None],
    fetch: Callable[[str], str | None],
    pause: Callable[[], None],
) -> tuple[list[dict[str, Any]], int]:
    """(rows, reads that failed) for one company's filings filed on or after `since`."""
    pause()
    bundle = compact_submissions(submissions(cik))
    if "form4_index" not in bundle:
        return [], 1
    rows: list[dict[str, Any]] = []
    failed = 0
    for entry in bundle["form4_index"]:
        if entry["filed"] < since:
            continue
        url = FORM4_DOC_URL.format(cik=cik, accession_nodash=entry["accession"].replace("-", ""), doc=entry["doc"].split("/")[-1])
        pause()
        text = fetch(url)
        if text is None:
            failed += 1
            continue
        purchase = parse_purchase(text)
        if purchase:
            rows.append({"accession": entry["accession"], "symbol": symbol, "filed_on": entry["filed"], "source_url": url, **purchase})
    return rows, failed


def main() -> None:
    repo = SupabaseRepository(load_settings())
    if not repo.enabled:
        LOGGER.info("Supabase not configured - nothing to store")
        return
    try:
        repo.client.table("insider_buys").select("accession").limit(1).execute()
    except Exception as exc:  # noqa: BLE001 - only "no such table" means "not applied yet"
        if getattr(exc, "code", "") == "PGRST205":
            print("::notice::insider_buys does not exist yet (migration 125 not applied), so nothing was recorded.")
            return
        raise
    since = (datetime.now(timezone.utc).date() - timedelta(days=lookback_days())).isoformat()
    run_id = repo.create_run("insider_buys", "1d")
    try:
        ciks = cik_by_symbol()
        names = [ticker.symbol for ticker in repo.load_active_tickers() if ciks.get(ticker.symbol)]
        if not names:
            raise RuntimeError("SEC gave no company numbers")
        rows: list[dict[str, Any]] = []
        failed = 0
        for symbol in names:
            found, missed = purchases_for(symbol, ciks[symbol], since, fetch_submissions, fetch_text, lambda: time.sleep(SPACING_SECONDS))
            rows += found
            failed += missed
        # One filing can reach two of our names only by mistake; the filing's own number keeps it to one row.
        unique = {row["accession"]: row for row in rows}
        if unique:
            repo.client.table("insider_buys").upsert(list(unique.values()), on_conflict="accession").execute()
        LOGGER.info("insider_buys: names=%s purchases=%s reads_failed=%s", len(names), len(unique), failed)
        # A night when SEC refused most reads must not look like a night when nobody bought.
        status = "failed" if failed > len(names) / 2 else "success"
        repo.finish_run(run_id, status=status, payload={"names": len(names), "purchases": len(unique), "reads_failed": failed})
        if status == "failed":
            raise SystemExit(1)
    except Exception as exc:
        repo.finish_run(run_id, status="failed", error_message=describe_error(exc))
        LOGGER.error("Insider purchases failed: %s", describe_error(exc))
        raise SystemExit(1) from None


if __name__ == "__main__":
    main()
