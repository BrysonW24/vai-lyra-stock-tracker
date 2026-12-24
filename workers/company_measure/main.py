"""Hand-started measure: what SEC's free feeds can say about each scanned US company. Counts only.

Reads, for each scanned name: the submissions list (industry code, head-office city, which forms it
files), up to 40 insider filings (Forms 3 and 4) from the last two years for whoever is titled chief
executive, and the company-facts file (annual and quarterly sales, profit and earnings per share, how many
recent quarters each has, and how many industry codes hold three or more companies with a usable record).
One request to Wikidata then says how often its chief executive agrees with the filing's.

Nothing is stored and no table is touched. The run summary carries counts, plus a fixed ten-name
sample of officers named in public filings so a person can check them against each company's site.
"""
from __future__ import annotations

import json
import os
import random
import re
import time
import unicodedata
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET
from collections import Counter
from datetime import date, datetime, timedelta, timezone
from typing import Any, Callable

from workers.emerging_winner.edgar_source import (
    annual_points_from_rows,
    fetch_company_facts,
    latest_quarterly_yoy_pair,
    quarterly_points_from_rows,
)
from workers.emerging_winner.form4_source import FORM4_DOC_URL
from workers.emerging_winner.submissions_source import fetch_submissions
from workers.emerging_winner.universe_source import DEFAULT_UA, cik_by_symbol
from workers.stock_scanner.config import load_settings
from workers.stock_scanner.logger import get_logger
from workers.stock_scanner.supabase_repo import SupabaseRepository

LOGGER = get_logger("company_measure")

SPACING_SECONDS = 0.15  # SEC allows ten requests a second
INSIDER_FORMS = ("3", "4", "3/A", "4/A")
INSIDER_WINDOW_DAYS = 730
MAX_INSIDER_FILINGS = 40
QUARTER_WINDOW_DAYS = 800
MIN_QUARTERS = 5
FULL_QUARTERS = 8
MIN_PEERS = 3
SAMPLE_SIZE = 10
SAMPLE_SEED = 24122026

_CHIEF = re.compile(r"chief\s+executive|\bC\.?E\.?O\b", re.IGNORECASE)
# A title that names the role but not the company's own top job.
_NOT_CHIEF = re.compile(r"\bformer\b|\bdeputy\b|\bvice\b|subsidiar|division|segment|\bregion", re.IGNORECASE)

REVENUE_CONCEPTS = ("RevenueFromContractWithCustomerExcludingAssessedTax", "Revenues", "SalesRevenueNet")
PROFIT_CONCEPTS = ("NetIncomeLoss",)
EPS_CONCEPTS = ("EarningsPerShareDiluted",)

WIKIDATA_QUERY = """SELECT ?ticker ?co ?ceoLabel ?img ?li WHERE {
  VALUES ?ticker { %s }
  VALUES ?exch { wd:Q82059 wd:Q13677 }
  ?co p:P414 ?l . ?l ps:P414 ?exch ; pq:P249 ?ticker .
  FILTER NOT EXISTS { ?l pq:P582 ?ended }
  OPTIONAL { ?co p:P169 ?c . ?c ps:P169 ?ceo . FILTER NOT EXISTS { ?c pq:P582 ?left }
             ?ceo wdt:P31 wd:Q5 . OPTIONAL { ?ceo wdt:P18 ?img } OPTIONAL { ?ceo wdt:P6634 ?li } }
  SERVICE wikibase:label { bd:serviceParam wikibase:language "en" }
}"""


def sec_ticker(symbol: str) -> str:
    """SEC writes a share class with a dash ("BRK-B"); compare upper-cased in that form."""
    return symbol.strip().upper().replace(".", "-")


def ticker_claims(listing: Any) -> dict[str, set[int]]:
    """{ticker: the different company numbers SEC's ticker list gives it}. The same number twice is one claim."""
    claims: dict[str, set[int]] = {}
    rows = listing.values() if isinstance(listing, dict) else listing if isinstance(listing, list) else []
    for row in rows:
        if isinstance(row, dict) and row.get("ticker") and str(row.get("cik_str", "")).strip().isdigit():
            claims.setdefault(sec_ticker(str(row["ticker"])), set()).add(int(row["cik_str"]))
    return claims


def own_ticker_state(symbol: str, submissions: dict[str, Any]) -> str:
    """Whether the company's own submissions file lists this ticker: "listed", "empty" or "other tickers only"."""
    listed = {sec_ticker(str(t)) for t in submissions.get("tickers") or [] if str(t).strip()}
    return "empty" if not listed else "listed" if sec_ticker(symbol) in listed else "other tickers only"


def is_chief_executive(title: str | None) -> bool:
    """True when an officer title names the company's chief executive ("President and CEO")."""
    text = (title or "").strip()
    return bool(text) and bool(_CHIEF.search(text)) and not _NOT_CHIEF.search(text)


def officers(xml_text: str) -> list[dict[str, str]]:
    """Each officer a Form 3 or 4 names: SEC's number for them, their name and their title."""
    try:
        root = ET.fromstring(xml_text)
    except ET.ParseError:
        return []
    found = []
    for owner in root.iter("reportingOwner"):
        if (owner.findtext(".//isOfficer") or "").strip().lower() not in ("1", "true"):
            continue
        name = (owner.findtext(".//rptOwnerName") or "").strip()
        number = (owner.findtext(".//rptOwnerCik") or "").strip().lstrip("0")
        if name and number:
            found.append({"cik": number, "name": name, "title": (owner.findtext(".//officerTitle") or "").strip()})
    return found


def _tokens(name: str) -> list[str]:
    plain = unicodedata.normalize("NFKD", name or "").encode("ascii", "ignore").decode().lower()
    return [t for t in re.sub(r"[^a-z ]", " ", plain).split() if len(t) > 1 and t not in ("jr", "sr", "ii", "iii", "iv", "dr")]


def names_agree(filing_name: str, other_name: str) -> bool:
    """A filing writes "Su Lisa T"; Wikidata writes "Lisa Su". They agree when the family name is in
    both and a given name shares its first letter. A family name alone is not enough."""
    filed, other = _tokens(filing_name), _tokens(other_name)
    if len(filed) < 2 or len(other) < 2 or filed[0] not in other:
        return False
    rest = [t for t in other if t != filed[0]]
    return any(a[0] == b[0] for a in filed[1:] for b in rest)


def insider_index(submissions: dict[str, Any], today: date) -> list[dict[str, str]]:
    """The newest insider filings in the window, newest first, capped."""
    recent = (submissions.get("filings") or {}).get("recent") or {}
    since = (today - timedelta(days=INSIDER_WINDOW_DAYS)).isoformat()
    rows = [
        {"filed": str(filed), "accession": str(accession), "doc": str(doc)}
        for form, filed, accession, doc in zip(
            recent.get("form") or [], recent.get("filingDate") or [], recent.get("accessionNumber") or [], recent.get("primaryDocument") or [],
        )
        if form in INSIDER_FORMS and str(filed) >= since
    ]
    return sorted(rows, key=lambda r: r["filed"], reverse=True)[:MAX_INSIDER_FILINGS]


def chief_executives(filings: list[tuple[str, list[dict[str, str]]]]) -> list[dict[str, str]]:
    """Everyone titled chief executive across (filed, officers) pairs, newest filing first, one row a person."""
    people: dict[str, dict[str, str]] = {}
    for filed, named in sorted(filings, key=lambda pair: pair[0], reverse=True):
        for officer in named:
            if is_chief_executive(officer["title"]) and officer["cik"] not in people:
                people[officer["cik"]] = {**officer, "filed": filed}
    return list(people.values())


def submission_facts(submissions: dict[str, Any], today: date) -> dict[str, Any]:
    recent = (submissions.get("filings") or {}).get("recent") or {}
    forms, dates, items = recent.get("form") or [], recent.get("filingDate") or [], recent.get("items") or []
    year_ago = (today - timedelta(days=365)).isoformat()
    codes: Counter[str] = Counter()
    raising = 0
    for index, form in enumerate(forms):
        if index >= len(dates) or str(dates[index]) < year_ago:
            continue
        if form == "8-K" and index < len(items):
            codes.update(code.strip() for code in str(items[index]).split(",") if code.strip())
        if form in ("S-1", "S-3", "S-3ASR", "F-3", "F-3ASR") or str(form).startswith("424B"):
            raising += 1
    business = (submissions.get("addresses") or {}).get("business") or {}
    return {
        "sic": str(submissions.get("sic") or "").strip() or None,
        "city": (business.get("city") or "").strip() or None,
        "state_or_country": (business.get("stateOrCountry") or "").strip() or None,
        "annual_form": next((f for f in ("10-K", "20-F", "40-F") if f in forms), None),
        "item_codes": dict(codes),
        "raising_forms": raising,
    }


def _rows(facts: dict[str, Any], concepts: tuple[str, ...], unit: str) -> list[list[dict]]:
    node = (facts.get("facts") or {}).get("us-gaap") or {}
    return [rows for concept in concepts if (rows := ((node.get(concept) or {}).get("units") or {}).get(unit))]


def recent_quarters(series: list[tuple[str, str, float]], today: date) -> int:
    """Quarters ending in the last two and a bit years that were filed on their own. Most companies file no separate
    fourth quarter (it is only inside the annual report), so a complete December filer counts six here, not eight.
    Each point is already one value a quarter (the parser keeps one per period end)."""
    since = (today - timedelta(days=QUARTER_WINDOW_DAYS)).isoformat()
    return sum(1 for end, _filed, _value in series if end >= since)


def usable_reading(figures: dict[str, Any] | None) -> bool:
    """Enough for a peer comparison: at least five recent quarters of sales and of profit."""
    return bool(figures) and figures["quarters_sales"] >= MIN_QUARTERS and figures["quarters_profit"] >= MIN_QUARTERS


def figure_facts(facts: dict[str, Any], today: date) -> dict[str, Any]:
    """How many fiscal years of sales exist, and whether the newest quarter has a year-earlier pair."""
    as_of = today.isoformat()

    def best(concepts: tuple[str, ...], unit: str, points: Callable[..., list]) -> list:
        series = [points(rows, as_of=as_of) for rows in _rows(facts, concepts, unit)]
        return max(series, key=lambda s: (s[-1][0] if s else "", len(s)), default=[])

    annual_sales = best(REVENUE_CONCEPTS, "USD", annual_points_from_rows)
    quarters = {
        "sales": best(REVENUE_CONCEPTS, "USD", quarterly_points_from_rows),
        "profit": best(PROFIT_CONCEPTS, "USD", quarterly_points_from_rows),
        "eps": best(EPS_CONCEPTS, "USD/shares", quarterly_points_from_rows),
    }
    newest = quarters["sales"][-1] if quarters["sales"] else None
    return {
        "annual_sales_years": len(annual_sales),
        "annual_profit_years": len(best(PROFIT_CONCEPTS, "USD", annual_points_from_rows)),
        **{f"quarter_{name}_pair": latest_quarterly_yoy_pair(series) is not None for name, series in quarters.items()},
        **{f"quarters_{name}": recent_quarters(series, today) for name, series in quarters.items()},
        "newest_quarter_filed_days": (today - date.fromisoformat(newest[1])).days if newest else None,
    }


def fetch_text(url: str) -> str | None:
    try:
        request = urllib.request.Request(url, headers={"User-Agent": os.environ.get("SEC_USER_AGENT", DEFAULT_UA)})
        with urllib.request.urlopen(request, timeout=30) as response:  # noqa: S310 - fixed, trusted SEC host
            return response.read().decode("utf-8", errors="replace")
    except Exception:  # noqa: BLE001 - counted by the caller
        return None


def fetch_wikidata(symbols: list[str]) -> dict[str, list[dict[str, Any]]] | None:
    """{ticker: [{company, name, photo, linkedin}]} from one request, or None when Wikidata does not answer."""
    query = WIKIDATA_QUERY % " ".join(json.dumps(symbol) for symbol in symbols)
    request = urllib.request.Request(
        "https://query.wikidata.org/sparql",
        data=urllib.parse.urlencode({"query": query}).encode(),
        headers={"User-Agent": "lyra-stock-intelligence measure (GitHub Actions)", "Accept": "application/sparql-results+json"},
    )
    try:
        with urllib.request.urlopen(request, timeout=90) as response:  # noqa: S310 - fixed, trusted Wikidata host
            bindings = json.load(response)["results"]["bindings"]
    except Exception:  # noqa: BLE001 - the SEC half still reports
        return None
    out: dict[str, list[dict[str, Any]]] = {}
    for row in bindings:
        value = lambda key: (row.get(key) or {}).get("value")  # noqa: E731
        out.setdefault(value("ticker"), []).append(
            {"company": value("co"), "name": value("ceoLabel"), "photo": bool(value("img")), "linkedin": bool(value("li"))},
        )
    return out


def wikidata_person(rows: list[dict[str, Any]] | None) -> dict[str, Any] | None:
    """The one chief executive of the one company that claims the ticker, else None."""
    if not rows or len({row["company"] for row in rows}) != 1:
        return None
    people = {row["name"]: row for row in rows if row["name"]}
    return next(iter(people.values())) if len(people) == 1 else None


def measure_company(
    symbol: str,
    cik: int,
    today: date,
    submissions: Callable[[int], dict | None],
    facts: Callable[[int], dict | None],
    fetch: Callable[[str], str | None],
    pause: Callable[[], None],
) -> dict[str, Any]:
    pause()
    subs = submissions(cik)
    if not subs:
        return {"symbol": symbol, "read": False}
    filings: list[tuple[str, list[dict[str, str]]]] = []
    index = insider_index(subs, today)
    for entry in index:
        pause()
        text = fetch(FORM4_DOC_URL.format(cik=cik, accession_nodash=entry["accession"].replace("-", ""), doc=entry["doc"].split("/")[-1]))
        if text:
            filings.append((entry["filed"], officers(text)))
    pause()
    company_facts = facts(cik)
    return {
        "symbol": symbol,
        "read": True,
        "own_ticker": own_ticker_state(symbol, subs),
        **submission_facts(subs, today),
        "insider_filings": len(index),
        "insider_filings_read": len(filings),
        "chiefs": chief_executives(filings),
        "figures": figure_facts(company_facts, today) if company_facts else None,
    }


def summarise(
    rows: list[dict[str, Any]],
    wikidata: dict[str, list[dict[str, Any]]] | None,
    today: date,
    claims: dict[str, set[int]] | None = None,
) -> tuple[dict[str, Any], list[str]]:
    count: Counter[str] = Counter()
    codes: Counter[str] = Counter()
    industries: Counter[str] = Counter()
    sample_pool = []
    flagged: dict[str, list[str]] = {"ticker listed for two or more company numbers": [], "submissions file lists other tickers only": []}
    if claims is not None:
        flagged["ticker listed for two or more company numbers"] = sorted(r["symbol"] for r in rows if len(claims.get(sec_ticker(r["symbol"]), ())) >= 2)
        count["ticker listed for two or more company numbers"] = len(flagged["ticker listed for two or more company numbers"])
    for row in rows:
        count["names"] += 1
        # A name with no SEC number was never asked about, so it is not a refusal.
        count["not in SEC's ticker list"] += not row.get("in_sec_list", True)
        if not row.get("in_sec_list", True):
            continue
        if not row.get("read"):
            count["sec did not answer"] += 1
            continue
        count[f"submissions file tickers: {row['own_ticker']}"] += 1
        if row["own_ticker"] == "other tickers only":
            flagged["submissions file lists other tickers only"].append(row["symbol"])
        for key, label in (("sic", "industry code"), ("city", "head-office city")):
            count[f"has {label}"] += bool(row[key])
        count[f"annual report form {row['annual_form'] or 'none'}"] += 1
        count["filed a share or debt offering form in the last year"] += row["raising_forms"] > 0
        codes.update({code: 1 for code in row["item_codes"]})
        figures = row["figures"]
        if figures is None:
            count["company-facts file missing or not read"] += 1
        else:
            count["3 or more fiscal years of sales"] += figures["annual_sales_years"] >= 3
            count["3 or more fiscal years of profit"] += figures["annual_profit_years"] >= 3
            for name in ("sales", "profit", "eps"):
                count[f"newest quarter and the year-earlier quarter: {name}"] += figures[f"quarter_{name}_pair"]
            for name in ("sales", "profit", "eps"):
                count[f"{MIN_QUARTERS} or more recent quarters: {name}"] += figures[f"quarters_{name}"] >= MIN_QUARTERS
                count[f"{FULL_QUARTERS} or more recent quarters: {name}"] += figures[f"quarters_{name}"] >= FULL_QUARTERS
            if usable_reading(figures):
                count["usable reading (5 or more recent quarters of sales and profit)"] += 1
                industries[row["sic"] or "no industry code"] += 1
            age = figures["newest_quarter_filed_days"]
            count["newest quarter filed within 120 days"] += age is not None and age <= 120
        count["has insider filings in two years"] += row["insider_filings"] > 0
        count["insider filings listed"] += row["insider_filings"]
        count["insider filings read"] += row["insider_filings_read"]
        # A filing SEC refused could be the one that names the chief executive, so a gap is never a finding.
        unread = row["insider_filings_read"] < row["insider_filings"]
        count["companies with an insider filing that was not read"] += unread
        chiefs = row["chiefs"]
        if not chiefs:
            count["insider filings not read, so chief executive not known" if unread else "no chief executive named in insider filings"] += 1
            continue
        count["chief executive named in insider filings"] += 1
        count["  two or more people so titled in two years"] += len(chiefs) > 1
        age = (today - date.fromisoformat(chiefs[0]["filed"])).days
        count["  newest such filing within 90 days"] += age <= 90
        count["  newest such filing within 365 days"] += age <= 365
        person = wikidata_person((wikidata or {}).get(row["symbol"]))
        agrees = bool(person) and names_agree(chiefs[0]["name"], person["name"])
        if wikidata is not None:
            count["  wikidata names the same person"] += agrees
            count["  wikidata names someone else"] += bool(person) and not agrees
            count["  wikidata names no one, or two companies claim the ticker"] += person is None
            count["    same person, with a photo"] += agrees and person["photo"]
            count["    same person, with a linkedin id"] += agrees and person["linkedin"]
        sample_pool.append(f"{row['symbol']}: {chiefs[0]['name']} | {chiefs[0]['title']} | filed {chiefs[0]['filed']} | wikidata: {person['name'] if person else 'none'} | {'agree' if agrees else 'differ'}")
    random.Random(SAMPLE_SEED).shuffle(sample_pool)
    groups = [size for code, size in industries.items() if code != "no industry code" and size >= MIN_PEERS]
    count["industry codes on the list with a usable reading"] = len(industries)
    count[f"industry codes with {MIN_PEERS} or more usable readings"] = len(groups)
    count[f"names inside an industry code with {MIN_PEERS} or more usable readings"] = sum(groups)
    summary = {"counts": dict(count), "names with each 8-K item in the last year": dict(sorted(codes.items())), "wikidata answered": wikidata is not None,
               "names behind a non-zero identity count": {label: names for label, names in flagged.items() if names}}
    return summary, sorted(sample_pool[:SAMPLE_SIZE])


def main() -> None:
    repo = SupabaseRepository(load_settings())
    ciks = cik_by_symbol()
    symbols = [ticker.symbol for ticker in repo.load_active_tickers()]
    if not ciks:
        raise SystemExit("SEC gave no company numbers")
    today = datetime.now(timezone.utc).date()
    rows: list[dict[str, Any]] = []
    for symbol in symbols:
        if not ciks.get(symbol):
            rows.append({"symbol": symbol, "read": False, "in_sec_list": False})
            continue
        rows.append(measure_company(symbol, ciks[symbol], today, fetch_submissions, fetch_company_facts, fetch_text, lambda: time.sleep(SPACING_SECONDS)))
    listing = fetch_text("https://www.sec.gov/files/company_tickers.json")
    claims = ticker_claims(json.loads(listing)) if listing else None
    summary, sample = summarise(rows, fetch_wikidata(symbols), today, claims)
    text = "## Company facts measure\n\n```json\n" + json.dumps(summary, indent=2) + "\n```\n\n### Ten names to check by hand\n\n" + "\n".join(f"- {line}" for line in sample) + "\n"
    print(text)
    if path := os.environ.get("GITHUB_STEP_SUMMARY"):
        with open(path, "a", encoding="utf-8") as handle:
            handle.write(text)
    LOGGER.info("Company measure: names=%d stored=0", len(rows))


if __name__ == "__main__":
    main()
