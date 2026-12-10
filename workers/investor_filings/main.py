"""Read each tracked manager's latest 13F-HR from SEC EDGAR into investor_filings (board row 391).

Run: python -m workers.investor_filings.main        (daily on weekdays; does nothing without a new filing)

The roster (manager id, firm, CIK) is content/investors.jsonl. For each manager the job reads the
SEC submissions list, takes the two newest 13F-HR filings, parses their information tables, and stores
the newer one with each position's change against the older. A quarter already stored is not read
again. SEC asks for a declared User-Agent and at most ten requests a second; calls here are spaced.
"""

from __future__ import annotations

import json
import os
import re
import time
import urllib.request
from pathlib import Path
from typing import Any, Callable

from workers.investor_filings.parse import aggregate, build_positions, parse_info_table, tidy_name
from workers.stock_scanner.config import load_settings
from workers.stock_scanner.logger import get_logger
from workers.stock_scanner.supabase_repo import SupabaseRepository

LOGGER = get_logger("investor_filings")

DEFAULT_UA = "Lyra research audit (contact: research@vivacityai.com.au)"
ROSTER = Path(__file__).resolve().parents[2] / "content" / "investors.jsonl"
SUBMISSIONS = "https://data.sec.gov/submissions/CIK{cik:010d}.json"
ARCHIVE = "https://www.sec.gov/Archives/edgar/data/{cik}/{acc}/"
OPENFIGI = "https://api.openfigi.com/v3/mapping"
PAUSE_SECONDS = 0.25
FIGI_BATCH = 10
FIGI_PAUSE_SECONDS = 2.6  # 25 requests a minute without a key


def user_agent() -> str:
    return os.environ.get("SEC_USER_AGENT", DEFAULT_UA)


def http_get(url: str, timeout: int = 60) -> bytes:
    time.sleep(PAUSE_SECONDS)
    req = urllib.request.Request(url, headers={"User-Agent": user_agent()})
    with urllib.request.urlopen(req, timeout=timeout) as resp:  # noqa: S310 - fixed SEC hosts
        return resp.read()


def roster() -> list[dict[str, Any]]:
    rows = [json.loads(line) for line in ROSTER.read_text().splitlines() if line.strip()]
    return [r for r in rows if r.get("cik")]


def amendment_type(primary_doc: str) -> str | None:
    """RESTATEMENT (a full replacement table) or NEW HOLDINGS (only the added lines), from primary_doc.xml."""
    match = re.search(r"<amendmentType>\s*([^<]*?)\s*</amendmentType>", primary_doc)
    return match.group(1).upper() if match else None


class AmendmentUnreadable(Exception):
    """An amendment's type could not be read tonight: the stored row for the manager must be left as it is."""


def usable_amendment(cik: int, filing: dict[str, str], get: Callable[[str], bytes] = http_get) -> bool:
    """True for an original or an amendment that restates the quarter; False for one positively read as
    NEW HOLDINGS (only the added lines, so using it would replace a whole book with a handful: ignored,
    logged, the original stays). A failed or typeless read is not "no": it raises AmendmentUnreadable so
    the caller keeps whatever is stored this run instead of flipping a stored restatement to the original."""
    if filing["form"] != "13F-HR/A":
        return True
    try:
        doc = get(ARCHIVE.format(cik=cik, acc=filing["accession"].replace("-", "")) + "primary_doc.xml").decode("utf-8", "replace")
    except Exception as exc:  # noqa: BLE001
        raise AmendmentUnreadable(type(exc).__name__) from exc
    kind = amendment_type(doc)
    if kind is None:
        raise AmendmentUnreadable("no amendmentType")
    if kind == "RESTATEMENT":
        return True
    LOGGER.info("13F-HR/A %s is %s, not a restatement: ignored, the original stays", filing["accession"], kind)
    return False


def latest_13f(submissions: dict[str, Any], count: int = 2, accept: Callable[[dict[str, str]], bool] | None = None) -> list[dict[str, str]]:
    """The newest `count` quarters' 13F-HR filings: {accession, filing_date, period_end, form}.

    A manager may amend a quarter (13F-HR/A). For each quarter the newest filing wins, so a restated
    quarter replaces the original; the stored accession tells the run when that has happened.
    """
    recent = submissions.get("filings", {}).get("recent", {})
    candidates = []
    for i, form in enumerate(recent.get("form", [])):
        if form in ("13F-HR", "13F-HR/A"):
            candidates.append({"accession": recent["accessionNumber"][i], "filing_date": recent["filingDate"][i], "period_end": recent["reportDate"][i], "form": form})
    newest: dict[str, dict[str, str]] = {}
    kept_quarters = set(sorted({c["period_end"] for c in candidates}, reverse=True)[:count])  # only these are ever fetched
    for item in sorted(candidates, key=lambda f: (f["filing_date"], f["accession"]), reverse=True):
        if item["period_end"] in newest or item["period_end"] not in kept_quarters:
            continue
        if accept is None or accept(item):
            newest[item["period_end"]] = item
    return sorted(newest.values(), key=lambda f: f["period_end"], reverse=True)[:count]


def info_table_xml(cik: int, accession: str, get: Callable[[str], bytes] = http_get) -> str:
    base = ARCHIVE.format(cik=cik, acc=accession.replace("-", ""))
    index = json.loads(get(base + "index.json"))
    xmls = [i for i in index["directory"]["item"] if i["name"].lower().endswith(".xml") and i["name"].lower() != "primary_doc.xml"]
    if not xmls:
        raise RuntimeError(f"{accession}: no information table in the filing")
    biggest = max(xmls, key=lambda i: int(i.get("size") or 0))
    return get(base + biggest["name"]).decode("utf-8", errors="replace")


def figi_symbols(cusips: list[str], post: Callable[[list[dict[str, str]]], list[Any]] | None = None, classes: dict[str, str] | None = None) -> dict[str, str]:
    """US ticker per CUSIP from OpenFIGI. A CUSIP with no listing is absent: it shows by name only.

    `classes`, when given, is filled for a CUSIP OpenFIGI knows but only as something that is not
    common shares (a bond, a preferred, a convertible): what OpenFIGI calls it, in words. The issuer's
    ticker may still be found by name, but the line must not read as the common stock."""
    def default_post(jobs: list[dict[str, str]]) -> list[Any]:
        time.sleep(FIGI_PAUSE_SECONDS)
        req = urllib.request.Request(OPENFIGI, data=json.dumps(jobs).encode(), headers={"Content-Type": "application/json", "User-Agent": user_agent()})
        with urllib.request.urlopen(req, timeout=30) as resp:  # noqa: S310 - fixed host
            return json.load(resp)

    post = post or default_post

    def ask(batch: list[str], us_only: bool) -> None:
        jobs = [{"idType": "ID_CUSIP", "idValue": c, **({"exchCode": "US"} if us_only else {})} for c in batch]
        try:
            answers = post(jobs)
        except Exception as exc:  # noqa: BLE001 - a failed lookup leaves those names unlabelled, never wrong
            LOGGER.warning("OpenFIGI lookup failed: %s", type(exc).__name__)
            return
        for cusip, answer in zip(batch, answers):
            data = (answer or {}).get("data") or []
            pool = data if us_only else [d for d in data if d.get("exchCode") == "US"]
            ticker = next((d.get("ticker") for d in pool if d.get("securityType") in ("Common Stock", "ADR", "REIT", "ETP", "NY Reg Shrs") and d.get("ticker")), None)
            if ticker:
                out[cusip] = ticker
            elif classes is not None and data and cusip not in classes:
                classes[cusip] = describe_class(data[0])

    out: dict[str, str] = {}
    for i in range(0, len(cusips), FIGI_BATCH):
        ask(cusips[i:i + FIGI_BATCH], True)
    # Some foreign-incorporated names list in the US under a CUSIP the US-only search misses.
    missed = [c for c in cusips if c not in out]
    for i in range(0, len(missed), FIGI_BATCH):
        ask(missed[i:i + FIGI_BATCH], False)
    return out


_BOND_TICKER = re.compile(r"\d+(\.\d+)?\s+\d{2}/\d{2}/\d{2,4}$")


def describe_class(entry: dict[str, Any]) -> str:
    """What OpenFIGI calls a non-common line, in words: a coupon-and-date ticker is a bond or note."""
    if _BOND_TICKER.search(str(entry.get("ticker") or "")):
        return "a bond or note"
    kind = str(entry.get("securityType") or "").strip()
    return kind if kind and kind.upper() != "PUBLIC" else "not a common share"


SEC_TICKERS = "https://www.sec.gov/files/company_tickers.json"
# Only the legal form is dropped. HOLDINGS and GROUP stay significant ("Acme Holdings" is not "Acme Group").
_LEGAL_FORMS = {"INC", "CORP", "CORPORATION", "CO", "LTD", "LIMITED", "PLC", "NV", "SA", "AG", "LP"}
# The 13F form abbreviates some words; expanded mechanically, never fuzzily.
_ABBREVIATIONS = {"HLDNGS": "HOLDINGS", "HLDGS": "HOLDINGS", "PL": "PLC", "COMPANY": "CO"}


def _name_key(name: str) -> str:
    text = name.upper().replace(".", "").replace(",", "")
    words = "".join(ch if ch.isalnum() else " " for ch in text).split()
    # The 13F spells some legal forms with a space ("N V", "S A", "A G"); the SEC list writes them "N.V.", "S.A.", "AG".
    if len(words) > 2 and words[-2:] in (["N", "V"], ["S", "A"], ["A", "G"]):
        words = words[:-2] + ["".join(words[-2:])]
    words = [_ABBREVIATIONS.get(w, w) for w in words]
    return " ".join(w for w in words if w not in _LEGAL_FORMS)


def name_symbols(get: Callable[[str], bytes] = http_get) -> dict[str, str]:
    """Normalised company name -> ticker from the SEC's own list, only where the name is unambiguous.

    OpenFIGI has no listing for many foreign-incorporated issuers (CINS CUSIPs: IREN, Seagate, Nebius,
    Bitdeer), so those showed no ticker. An exact normalised-name match to one SEC filer is safe; two
    filers with one name key is dropped, never guessed. Any failure gives {} (names stay unlabelled).
    """
    try:
        data = json.loads(get(SEC_TICKERS))
    except Exception:  # noqa: BLE001
        return {}
    # One issuer often lists several lines under one name (common + warrant, common + preferred, a
    # foreign ordinary): the same CIK. That is ONE company, so the plainest line is used: the shortest
    # ticker, the SEC's own file order breaking a tie. Two different companies under one name key
    # (two CIKs) is still dropped, never guessed.
    seen: dict[str, dict[int, list[str]]] = {}
    for row in data.values():
        seen.setdefault(_name_key(row["title"]), {}).setdefault(row.get("cik_str", row["ticker"]), []).append(row["ticker"])
    return {k: min(next(iter(v.values())), key=len) for k, v in seen.items() if k and len(v) == 1}


def build_row(manager: dict[str, Any], filing: dict[str, str], current: str, previous: str | None, known: dict[str, str], post=None, by_name: dict[str, str] | None = None) -> dict[str, Any]:
    cur = aggregate(parse_info_table(current, filing["period_end"]))
    prev = aggregate(parse_info_table(previous, "2023-01-01")) if previous else None
    built = build_positions(cur, prev)
    wanted = sorted({p["cusip"] for p in built["positions"] + built["options"]} - set(known))
    classes: dict[str, str] = {}
    symbols = {**known, **figi_symbols(wanted, post, classes)}
    for item in built["positions"] + built["options"]:
        figi = symbols.get(item["cusip"])
        named = None if figi else (by_name or {}).get(_name_key(item["name"]))
        item["symbol"] = figi or named
        item["symbol_via"] = "figi" if figi else ("name" if named else None)  # how the ticker was found
        if named and item["cusip"] in classes:
            item["share_class"] = classes[item["cusip"]]  # the ticker is the ISSUER's; this line is not its common stock
        item["name"] = tidy_name(item["name"])
    return {
        "manager_id": manager["id"], "period_end": filing["period_end"], "cik": str(manager["cik"]), "accession": filing["accession"],
        "form": filing["form"], "filing_date": filing["filing_date"],
        "shares_value_usd": built["shares_value_usd"], "positions": built["positions"], "options": built["options"],
    }


def run(client: Any, get: Callable[[str], bytes] = http_get, post=None) -> dict[str, int]:
    stored = client.table("investor_filings").select("manager_id,period_end,accession,positions").execute().data or []
    have = {(r["manager_id"], r["period_end"]): r.get("accession") for r in stored}
    known = {p["cusip"]: p["symbol"] for r in stored for p in (r.get("positions") or []) if p.get("symbol")}
    counts = {"managers": 0, "written": 0, "current": 0, "failed": 0}
    by_name: dict[str, str] | None = None
    for manager in roster():
        counts["managers"] += 1
        try:
            cik_int = int(manager["cik"])
            filings = latest_13f(json.loads(get(SUBMISSIONS.format(cik=cik_int))), accept=lambda f: usable_amendment(cik_int, f, get))
            if not filings:
                counts["failed"] += 1
                continue
            newest = filings[0]
            if have.get((manager["id"], newest["period_end"])) == newest["accession"]:
                counts["current"] += 1
                continue
            current = info_table_xml(int(manager["cik"]), newest["accession"], get)
            previous = info_table_xml(int(manager["cik"]), filings[1]["accession"], get) if len(filings) > 1 else None
            if by_name is None:
                by_name = name_symbols(get)
            row = build_row(manager, newest, current, previous, known, post, by_name)
            client.table("investor_filings").upsert(row, on_conflict="manager_id,period_end").execute()
            known.update({p["cusip"]: p["symbol"] for p in row["positions"] if p.get("symbol")})
            counts["written"] += 1
        except AmendmentUnreadable as exc:
            # Leave this manager's stored rows exactly as they are tonight; try again tomorrow.
            LOGGER.warning("13F for %s: amendment type unreadable (%s); stored rows kept", manager["id"], exc)
            counts["current"] += 1
        except Exception as exc:  # noqa: BLE001 - one manager failing must not stop the rest
            LOGGER.warning("13F for %s failed: %s", manager["id"], type(exc).__name__)
            counts["failed"] += 1
    return counts


def table_missing(client: Any) -> bool:
    try:
        client.table("investor_filings").select("manager_id").limit(1).execute()
        return False
    except Exception as exc:  # noqa: BLE001 - only "no such table" means "not applied yet"
        if getattr(exc, "code", "") == "PGRST205":
            return True
        raise


def main() -> None:
    repo = SupabaseRepository(load_settings())
    if not repo.enabled:
        print("::notice::investor filings skipped: the database is not set, so there is nothing to store.")
        return
    if table_missing(repo.client):
        print("::notice::investor_filings does not exist yet (migration 091 not applied), so nothing was recorded.")
        return
    counts = run(repo.client)
    LOGGER.info("Investor filings: %s", counts)
    if counts["failed"] > counts["managers"] // 2:
        raise SystemExit(f"investor filings: more than half the managers failed ({counts})")


if __name__ == "__main__":
    main()
