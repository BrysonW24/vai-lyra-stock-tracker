"""Fill `company_facts`: what each scanned US company does, who runs it, where it sits, and its insiders' twelve months.

Run: python -m workers.company_facts.main   (.github/workflows/company-facts.yml, once a day)

Each run takes the names read longest ago, at most MAX_NAMES, none read in the last REFRESH_DAYS, and stops starting new
names after TIME_BUDGET_SECONDS. Each name is stored as it finishes, so a run that stops early loses nothing.

Sources, all public and free: SEC EDGAR (at most ten requests a second; this asks for about five), Wikidata (one request
a run) and Wikimedia Commons (one request a run). SEC saying "too many requests" or "forbidden" ends the run at once, and
so do five failed reads in a row: nothing is asked again until the next day. LinkedIn is never read.

What it will not do: guess. A fact that is not certain is stored as null ("looked, nothing certain") and no card is drawn.
A read that FAILED stores nothing, so the last good fact stays until the reader's own age limit drops it. The one row
that is neither: "who runs it" holds only a link to the filing while SEC and Wikidata do not agree (who_runs_it).

This repository's logs are public: they carry counts and labels only.
"""
from __future__ import annotations

import json
import os
import re
import time
import urllib.error
import urllib.request
from collections import Counter
from datetime import date, datetime, timedelta, timezone
from typing import Any, Callable

from workers.company_facts import insiders, people, sentence
from workers.company_measure.main import is_chief_executive, names_agree, officers, own_ticker_state, sec_ticker, ticker_claims
from workers.emerging_winner.form4_source import FORM4_DOC_URL
from workers.emerging_winner.submissions_source import SUBMISSIONS_URL
from workers.emerging_winner.universe_source import DEFAULT_UA, SEC_TICKERS_URL
from workers.stock_scanner.config import load_settings
from workers.stock_scanner.log_safety import describe_error
from workers.stock_scanner.logger import get_logger
from workers.stock_scanner.open_model import Completion, Target, chain_from_env, complete, parse_json_object
from workers.stock_scanner.outside_text import fence, repeats_an_order, screen
from workers.stock_scanner.supabase_repo import SupabaseRepository

LOGGER = get_logger("company_facts")

TABLE = "company_facts"
FACTS = ("does", "runs", "sits", "insiders")
REFRESH_DAYS = 7
MAX_NAMES = 20
TIME_BUDGET_SECONDS = 35 * 60
SPACING_SECONDS = 0.2
STOP_AFTER_FAILED = 5
MAX_BYTES = 40_000_000
# The chief executive's title is taken from a filing this recent; insiders of a US company file at least yearly.
TITLE_DAYS = 400
REPORT_DAYS = 500
# Past this many insider filings in one read the strip would be incomplete, so there is none.
MAX_FILINGS = 600
# The AI switch (src/lib/ai/ai-components.json) allows this component open models only, so a run costs nothing.
COMPONENT = "company_sentence"
# Bump to have every sentence written again.
SENTENCE_VERSION = 1
# A report whose sentence was refused is asked about in this many weekly reads, then left until a new report or version.
SENTENCE_TRIES = 2
# It is a try only when every model gave a usable answer: one that was silent might have written a sentence that passed.

_CO_CHIEF = re.compile(r"\bco[\s-]*(chief executive|ceo\b)", re.IGNORECASE)

US_STATES = frozenset(
    "AL AK AZ AR CA CO CT DE DC FL GA HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH NJ NM NY NC ND OH OK OR PA PR RI "
    "SC SD TN TX UT VT VA WA WV WI WY".split()
)
_COUNTRY = {"korea, republic of": "South Korea", "taiwan, province of china": "Taiwan"}  # SEC's spelling -> a reader's
CANADA = frozenset("A0 A1 A2 A3 A4 A5 A6 A7 A8 A9 B0 Z4".split())  # SEC's codes for the provinces, and for Canada

WRITER_SYSTEM = (
    "You say what one company does, for a reader who has never heard of it. From the business section of its annual report, "
    "copy one passage of 30 to 240 characters, word for word, that says what the company makes, sells or does today. Then "
    "write one plain sentence of under 120 characters from that passage alone. Start with one of these words: Makes, Builds, "
    "Designs, Develops, Sells, Provides, Offers, Supplies, Runs, Operates, Owns, Rents, Helps. Use the passage's own words "
    "for its products and customers. No figures, no praise, no 'we', no company name at the start, nothing from outside the "
    'passage. Answer with JSON only: {"sentence": "...", "quote": "..."}'
)
WRITER_SCHEMA = {
    "type": "object", "additionalProperties": False, "required": ["sentence", "quote"],
    "properties": {"sentence": {"type": "string"}, "quote": {"type": "string"}},
}
JUDGE_SYSTEM = (
    "You check one sentence against the passage it was taken from. Answer true only if the passage says the company itself does "
    "this now, the sentence adds nothing, and it describes the company's main business rather than a side activity. "
    'Answer with JSON only: {"supported": true} or {"supported": false}'
)
JUDGE_SCHEMA = {"type": "object", "additionalProperties": False, "required": ["supported"], "properties": {"supported": {"type": "boolean"}}}


class Refused(RuntimeError):
    """A source said stop, or has stopped answering. The run ends; nothing is asked again until the next one."""


class NotAnswering(Refused):
    """Several reads in a row failed. It may be one company's own files, so what was read of it is stored: it then takes its
    turn next week and does not stop every run at the same place. After a plain refusal it is first in line tomorrow."""


class Reader:
    """Every request goes through here: spaced out, counted, and ended by the first refusal."""

    def __init__(self, opener: Callable[..., Any] = urllib.request.urlopen, sleep: Callable[[float], None] = time.sleep) -> None:
        self.opener, self.sleep = opener, sleep
        self.asked = self.failed_in_a_row = 0

    def get(self, url: str, agent: str, data: bytes | None = None, accept: str = "*/*") -> bytes | None:
        self.sleep(SPACING_SECONDS)
        self.asked += 1
        try:
            request = urllib.request.Request(url, data=data, headers={"User-Agent": agent, "Accept": accept})
            with self.opener(request, timeout=60) as response:  # fixed public hosts only
                body = response.read(MAX_BYTES)
        except urllib.error.HTTPError as error:
            if error.code in (403, 429):
                raise Refused(f"HTTP {error.code}") from None
            if error.code in (404, 410):  # an answer: that file is not there
                self.failed_in_a_row = 0
                return None
            body = None
        except Exception:  # noqa: BLE001 - one failed read is a miss; several in a row end the run
            body = None
        self.failed_in_a_row = 0 if body is not None else self.failed_in_a_row + 1
        if self.failed_in_a_row >= STOP_AFTER_FAILED:
            raise NotAnswering(f"{self.failed_in_a_row} failed reads in a row")
        return body

    def sec(self, url: str) -> str | None:
        body = self.get(url, os.environ.get("SEC_USER_AGENT", DEFAULT_UA))
        return None if body is None else body.decode("utf-8", errors="replace")

    def filing(self, url: str) -> str | None:
        """One insider filing, asked for once more when it fails. The two tries count as one failed read."""
        text = self.sec(url)
        if text is None and self.failed_in_a_row:
            self.failed_in_a_row -= 1
            text = self.sec(url)
        return text

    def wikimedia(self, url: str, form: str, accept: str = "application/json") -> dict[str, Any] | None:
        """One read, never repeated: a refusal here costs this run the chief executives, not the other facts."""
        try:
            body = self.get(url, "lyra-stock-intelligence company facts (GitHub Actions)", data=form.encode(), accept=accept)
            return None if body is None else json.loads(body)
        except (Refused, ValueError):
            return None


def _row(symbol: str, fact: str, value: dict[str, Any] | None, now: datetime, url: str = "", as_of: str = "") -> dict[str, Any]:
    known = value is not None
    return {
        "symbol": symbol, "fact": fact, "value": value, "source_url": url if known else None,
        "as_of": as_of if known else None, "read_at": now.isoformat(),
    }


def town_name(city: str | None) -> str | None:
    """"SANTA CLARA" -> "Santa Clara", or None for a street address or nothing."""
    text = re.sub(r"\s+", " ", (city or "")).strip(" ,")
    if not 2 <= len(text) <= 40 or not re.fullmatch(r"[^\W\d_][^\d_]*", text):
        return None
    if text.isupper() or text.islower():
        text = re.sub(r"[^\W\d_]+(?:'[^\W\d_]+)?", lambda m: m.group().capitalize(), text)
        text = re.sub(r"\bMc([a-z])", lambda m: "Mc" + m.group(1).upper(), text)
    return text


def where_it_sits(cik: int, submissions: dict[str, Any]) -> dict[str, Any]:
    """The company's town and country, when its address with the SEC gives both, and its SEC industry. The company
    number is kept because two share classes (GOOG and GOOGL) are one company when sizes are ranked."""
    sic, industry = str(submissions.get("sic") or "").strip(), str(submissions.get("sicDescription") or "").strip()
    known = {"sic": sic, "industry": industry[:80]} if re.fullmatch(r"\d{4}", sic) and industry else {}
    return {"cik": cik, **known, **(_place(submissions) or {})}


def _place(submissions: dict[str, Any]) -> dict[str, str] | None:
    address = (submissions.get("addresses") or {}).get("business") or {}
    code = str(address.get("stateOrCountry") or "").strip().upper()
    described = str(address.get("stateOrCountryDescription") or "").strip()
    town = town_name(address.get("city"))
    if not town:
        return None
    if code in US_STATES:
        return {"town": town, "state": code, "country": "United States"}
    if code in CANADA:
        return {"town": town, "country": "Canada"}
    country = _COUNTRY.get(described.lower(), described.title() if described.isupper() else described)
    if len(country) < 4 or re.search(r"[\d,]", country):  # "Virgin Islands, British": better nothing than a guess
        return None
    return {"town": town, "country": country}


def filings(submissions: dict[str, Any]) -> list[dict[str, str]]:
    recent = (submissions.get("filings") or {}).get("recent") or {}
    columns = [recent.get(key) or [] for key in ("form", "filingDate", "accessionNumber", "primaryDocument")]
    periods = recent.get("reportDate") or [""] * len(columns[0])
    return [dict(zip(("form", "filed", "accession", "doc", "period"), map(str, row))) for row in zip(*columns, periods)]


def doc_url(cik: int, filing: dict[str, str]) -> str:
    return FORM4_DOC_URL.format(cik=cik, accession_nodash=filing["accession"].replace("-", ""), doc=filing["doc"].split("/")[-1])


def write_sentence(
    section: str, chain: list[Target], ask: Callable[..., Completion], silent: list[str] | None = None,
) -> tuple[dict[str, str] | None, str]:
    """(the checked sentence, or None; a public-safe label). The rules decide first, then a different model must agree.
    `silent` is given the name of each model that had to answer and gave nothing usable: the label holds one reason only."""
    silent = [] if silent is None else silent
    label = "no_model_answer"
    shown = fence(screen(section).text)  # what a model reads; the rules check against the report as filed
    for writer in chain:
        judges = [target for target in chain if target.model != writer.model]
        if not judges:
            silent.append(writer.label)
            return None, "no_second_model"
        hint = ""
        for _attempt in range(2):
            answer = ask(writer, system=WRITER_SYSTEM, user=f"{hint}The business section:\n\n{shown}", max_tokens=700, temperature=0.1, schema=WRITER_SCHEMA, schema_name="company_sentence")
            draft = parse_json_object(answer.text) if answer.ok else None
            if not isinstance(draft, dict) or not all(isinstance(draft.get(key), str) for key in ("sentence", "quote")):
                silent.append(writer.label)
                break
            text, quote = draft["sentence"].strip(), draft["quote"].strip()
            why = "instruction" if repeats_an_order(text, quote) else sentence.why_refused(text, quote, section)
            if why is None:
                for judge in judges:
                    verdict = ask(judge, system=JUDGE_SYSTEM, user=fence(f"Sentence: {text}\n\nPassage: {quote}"), max_tokens=200, temperature=0.0, schema=JUDGE_SCHEMA, schema_name="company_sentence_judge")
                    said = parse_json_object(verdict.text) if verdict.ok else None
                    if isinstance(said, dict) and isinstance(said.get("supported"), bool):
                        if said["supported"]:
                            return {"text": text, "quote": quote, "writer": writer.label}, "written"
                        label = "judge_refused"
                        break
                else:
                    label = "no_judge_answer"
                    silent += [judge.label for judge in judges]
                break
            label = why
            missing = "" if why == "instruction" else ", ".join(sentence.words_not_in(text, quote)[:8])
            hint = f"Your last answer was refused ({why.replace('_', ' ')}{': ' + missing if missing else ''}). Try again.\n\n"
    return None, label


def refused_tries(value: dict[str, Any] | None, url: str) -> int:
    """How many reads have refused a sentence from this report, under this version of the rules."""
    refused = (value or {}).get("refused") or {}
    return int(refused.get("tries") or 0) if refused.get("url") == url and refused.get("version") == SENTENCE_VERSION else 0


def refused_row(symbol: str, stored: dict[str, Any], refused: dict[str, Any], now: datetime, filed: str) -> dict[str, Any]:
    """The refusal, beside the last good sentence when there is one: that row keeps its own report and days, so the page
    shows what it showed. With no sentence the row has no text, and the page draws no card."""
    old = stored.get("value") or {}
    if old.get("text"):
        return {
            "symbol": symbol, "fact": "does", "value": {**old, "refused": refused}, "source_url": stored["source_url"],
            "as_of": stored["as_of"], "read_at": stored["read_at"],
        }
    return _row(symbol, "does", {"refused": refused}, now, refused["url"], filed)


def company_numbers(listing: Any, symbols: list[str]) -> tuple[dict[str, int], list[str]]:
    """({ticker: its one company number}, the tickers SEC lists for two companies). A shared ticker is never guessed."""
    claims = ticker_claims(listing)
    found = {symbol: claims.get(sec_ticker(symbol), set()) for symbol in symbols}
    return {s: next(iter(c)) for s, c in found.items() if len(c) == 1}, sorted(s for s, c in found.items() if len(c) > 1)


def nothing_certain(symbol: str, now: datetime) -> list[dict[str, Any]]:
    """Four empty facts, for a ticker SEC does not tie to one company: what was stored may be about the other one."""
    return [_row(symbol, fact, None, now) for fact in FACTS]


def title_holders(xml: str, filed: str, url: str) -> list[dict[str, Any]]:
    return [{"name": o["name"], "filed": filed, "url": url, "co": bool(_CO_CHIEF.search(o["title"]))} for o in officers(xml) if is_chief_executive(o["title"])]


def who_runs_it(
    symbol: str, last: dict[str, Any], titled: list[dict[str, Any]], known: dict[str, Any] | None, photos: dict[str, dict[str, str]] | None,
    wikidata_answered: bool, oldest: str, reader: Reader, now: datetime,
) -> tuple[dict[str, Any] | None, str]:
    """(the "runs" row to store, or None to leave what is stored; a label). `titled`: this read's filings that give someone
    the title. A name is kept only while the newest such filing and Wikidata agree.

    Until they agree the row holds that filing's link and no name ({"waiting": true}; the page draws no card). Later reads
    cover only the newest month, so without the link a filing from the first read could never be compared again."""
    held = (last.get("value") or {}) if str(last.get("as_of") or "") >= oldest else {}
    if held:
        filed, url = str(last["as_of"]), str(last["source_url"])
        if held.get("name"):
            titled = [*titled, {"name": held["as_filed"], "filed": filed, "url": url, "first": held["first"], "co": bool(held.get("co"))}]
        else:
            xml = reader.filing(url)
            if xml is not None:
                titled = [*titled, *title_holders(xml, filed, url)]
            elif not any(f["filed"] >= filed for f in titled):
                return None, "filing_unread"
    newest = max(titled, key=lambda f: f["filed"], default=None)
    if newest is None:
        return (_row(symbol, "runs", None, now), "no_filing") if wikidata_answered else (None, "wikidata_silent")
    newest = {**newest, "first": min(f.get("first", f["filed"]) for f in titled if names_agree(f["name"], newest["name"]) or f is newest)}
    card = people.chief_card(newest, known, photos, held)
    if card:
        return _row(symbol, "runs", card, now, newest["url"], newest["filed"]), "named"
    if not wikidata_answered and held.get("name") and names_agree(newest["name"], held["name"]):
        # Still the same person: move on to the newer filing, dated when both sources last agreed.
        value = {**{key: held[key] for key in held if key != "co"}, "as_filed": newest["name"], "first": newest["first"], **({"co": True} if newest["co"] else {})}
        return {**_row(symbol, "runs", value, now, newest["url"], newest["filed"]), "read_at": last["read_at"]}, "kept"
    label = "wikidata_silent" if not wikidata_answered else "disagree" if known else "not_in_wikidata"
    return _row(symbol, "runs", {"waiting": True}, now, newest["url"], newest["filed"]), label


def read_company(
    rows: list[dict[str, Any]], symbol: str, cik: int, before: dict[str, dict[str, Any]], known: dict[str, Any] | None, photos: dict[str, dict[str, str]] | None,
    wikidata_answered: bool, reader: Reader, chain: list[Target], ask: Callable[..., Completion], now: datetime, counts: Counter[str],
) -> None:
    """Adds to `rows` what to store for one company. A fact whose read failed has no row, so what is stored stays."""
    today = now.date()
    raw = reader.sec(SUBMISSIONS_URL.format(cik=cik))
    try:
        submissions = json.loads(raw) if raw else None
    except ValueError:
        submissions = None
    if not isinstance(submissions, dict):
        counts["company_unread"] += 1
        return
    if str(submissions.get("cik", cik)).lstrip("0") != str(cik) or own_ticker_state(symbol, submissions) == "other tickers only":
        counts["company_unclear"] += 1
        rows += nothing_certain(symbol, now)
        return
    listed = filings(submissions)
    company_page = f"https://www.sec.gov/cgi-bin/browse-edgar?action=getcompany&CIK={cik}"
    rows.append(_row(symbol, "sits", where_it_sits(cik, submissions), now, company_page, today.isoformat()))

    # What it does: written once from each annual report, then only confirmed while that report is the newest.
    report = max((f for f in listed if f["form"] in ("10-K", "20-F") and f["doc"]), key=lambda f: f["filed"], default=None)
    stored = before.get("does") or {}
    old = stored.get("value")
    if report is None or report["filed"] < (today - timedelta(days=REPORT_DAYS)).isoformat():
        rows.append(_row(symbol, "does", None, now))
        counts["does:no_recent_annual_report"] += 1
    else:
        url = doc_url(cik, report)
        same = old and old.get("text") and stored.get("source_url") == url and old.get("version") == SENTENCE_VERSION
        kept = {**old} if same else None
        tries = refused_tries(old, url)
        if kept:
            counts["does:unchanged"] += 1
        elif chain and tries >= SENTENCE_TRIES:
            counts["does:refused_before"] += 1
        elif chain:
            text = reader.sec(url)
            section = sentence.business_section(text, report["form"]) if text else None
            silent: list[str] = []
            draft, label = write_sentence(section, chain, ask, silent) if section else (None, "report_unread" if text is None else "no_business_section")
            counts[f"does:{label}"] += 1
            kept = {**draft, "period": report["period"], "version": SENTENCE_VERSION} if draft else None
            if section and draft is None and silent:
                counts["does:not_a_try"] += 1
            elif section and draft is None:
                rows.append(refused_row(symbol, stored, {"url": url, "version": SENTENCE_VERSION, "tries": tries + 1}, now, report["filed"]))
        if kept:
            rows.append(_row(symbol, "does", kept, now, url, report["filed"]))

    # Insiders, and the newest filing that gives someone the chief executive's title.
    strip_before = (before.get("insiders") or {}).get("value")
    if (strip_before or {}).get("v") != insiders.VERSION:
        strip_before = None
    read_to = str((before.get("insiders") or {}).get("as_of") or "")
    oldest = (today - timedelta(days=TITLE_DAYS)).isoformat()
    since = max(oldest, f"{insiders.month_of(read_to)}-01") if strip_before and read_to else oldest
    wanted = [f for f in listed if f["form"] in ("3", "4") and f["filed"] >= since and f["doc"]]
    whole = len(wanted) <= MAX_FILINGS and _reaches(submissions, listed, since)
    traded: list[tuple[str, str, dict[str, Any]]] = []
    titled: list[dict[str, str]] = []
    for filing in wanted[:MAX_FILINGS]:
        url = doc_url(cik, filing)
        xml = reader.filing(url)
        if xml is None or insiders.issuer(xml) is None:
            whole = False
            counts["insider_filing_unread"] += 1
            continue
        if insiders.issuer(xml) != cik:
            counts["insider_filing_of_another_company"] += 1
            continue
        titled += title_holders(xml, filing["filed"], url)
        if filing["form"] == "4":
            trade = insiders.trades(xml)
            if trade:
                counts["insider_trades_without_a_price"] += trade["unpriced"]
                counts["insider_filings_priced_in_a_footnote"] += trade["noted_bought"] > 0 or trade["noted_sold"] > 0
                traded.append((filing["filed"], filing["accession"], trade))
    if report is None or report["form"] != "10-K":
        rows.append(_row(symbol, "insiders", None, now))  # a foreign company's insiders had no duty to file until March 2026
        counts["insiders:no_us_annual_report"] += 1
    elif whole:
        monthly = insiders.totals([(filed, trade) for filed, _, trade in traded])
        strip = insiders.merged(strip_before, monthly, insiders.newest(traded), insiders.month_of(since), today)
        rows.append(_row(symbol, "insiders", strip, now, f"{company_page}&type=4&owner=only", today.isoformat()))
        counts["insiders:stored"] += 1
    else:
        counts["insiders:incomplete"] += 1

    runs, label = who_runs_it(symbol, before.get("runs") or {}, titled, known, photos, wikidata_answered, oldest, reader, now)
    counts[f"runs:{label}"] += 1
    if runs:
        rows.append(runs)


def _reaches(submissions: dict[str, Any], listed: list[dict[str, str]], since: str) -> bool:
    """SEC's list holds the newest thousand or so filings: does it go back to `since`, or hold everything there is?"""
    older = (submissions.get("filings") or {}).get("files") or []
    return not older or min((f["filed"] for f in listed), default="9999") <= since


def due(names: dict[str, int], stored: dict[str, dict[str, dict[str, Any]]], now: datetime) -> list[str]:
    """The names to read now: never read first, then the longest ago, none read within REFRESH_DAYS."""
    fresh = (now - timedelta(days=REFRESH_DAYS)).isoformat()
    last = {name: max((str(row["read_at"]) for row in stored.get(name, {}).values()), default="") for name in names}
    return sorted((name for name in names if last[name] < fresh), key=lambda name: (last[name], name))[:MAX_NAMES]


def run(
    names: dict[str, int], stored: dict[str, dict[str, dict[str, Any]]], save: Callable[[list[dict[str, Any]]], None], reader: Reader,
    chain: list[Target], ask: Callable[..., Completion] = complete, now: datetime | None = None, clock: Callable[[], float] = time.monotonic,
) -> tuple[Counter[str], str | None]:
    """(counts, why it stopped early or None)."""
    now = now or datetime.now(timezone.utc)
    counts: Counter[str] = Counter()
    chosen = due(names, stored, now)
    counts["due"] = len(chosen)
    if not chosen:
        return counts, None
    # Wikidata writes a share class with a dot (BRK.B), Lyra and SEC with a dash.
    answer = reader.wikimedia(people.WIKIDATA_URL, people.wikidata_query([name.replace("-", ".") for name in chosen]), accept="application/sparql-results+json")
    known = people.wikidata_people(((answer or {}).get("results") or {}).get("bindings") or [])
    files = sorted({person["photo"] for person in known.values() if person["photo"]})[:50]
    photos = people.photo_licences(reader.wikimedia(people.COMMONS_URL, people.commons_query(files))) if files else {}
    counts["wikidata_answered"] = int(answer is not None)
    counts["photos_answered"] = int(photos is not None)
    counts["photos_free_to_use"] = len(photos or {})
    started = clock()
    for symbol in chosen:
        if clock() - started > TIME_BUDGET_SECONDS:
            return counts, "time budget"
        rows: list[dict[str, Any]] = []
        try:
            read_company(rows, symbol, names[symbol], stored.get(symbol, {}), known.get(symbol.replace("-", ".")), photos, answer is not None, reader, chain, ask, now, counts)
            if rows:
                save(rows)
                counts["companies"] += 1
        except NotAnswering as stopped:
            if rows:
                save(rows)
            return counts, f"SEC: {stopped}"
        except Refused as refused:
            return counts, f"SEC: {refused}"
        except Exception as error:  # noqa: BLE001 - one odd company is first in line again tomorrow: it must not block the rest
            counts["company_failed"] += 1
            LOGGER.warning("One company was not stored: %s", describe_error(error))
    return counts, None if counts["companies"] else "no company could be stored"


def main() -> None:
    repo = SupabaseRepository(load_settings())
    if not repo.enabled:
        print("::notice::company facts skipped: the database is not set, so there is nowhere to store them.")
        return
    try:
        have = repo.client.table(TABLE).select("symbol, fact, value, source_url, as_of, read_at").order("symbol").order("fact").limit(1000).execute().data or []
        for start in range(1000, 4000, 1000):
            if len(have) < start:
                break
            have += repo.client.table(TABLE).select("symbol, fact, value, source_url, as_of, read_at").order("symbol").order("fact").range(start, start + 999).execute().data or []
    except Exception as exc:  # noqa: BLE001 - only "no such table" means "not applied yet"
        if getattr(exc, "code", "") == "PGRST205":
            print("::notice::company_facts does not exist yet (migration 129 not applied), so nothing was read.")
            return
        raise
    chain = chain_from_env(variable="COMPANY_SENTENCE_CHAIN") or chain_from_env()
    run_id = repo.create_run("company_facts", "1d")
    try:
        reader = Reader()
        names, shared = company_numbers(json.loads(reader.sec(SEC_TICKERS_URL) or "{}"), [t.symbol for t in repo.load_active_tickers()])
        if not names:
            raise RuntimeError("SEC gave no company numbers")
        stored: dict[str, dict[str, dict[str, Any]]] = {}
        for row in have:
            stored.setdefault(row["symbol"], {})[row["fact"]] = row

        def save(rows: list[dict[str, Any]]) -> None:
            repo.client.table(TABLE).upsert(rows, on_conflict="symbol,fact").execute()

        for symbol in shared:
            save(nothing_certain(symbol, datetime.now(timezone.utc)))
        counts, stopped = run(names, stored, save, reader, chain)
        payload = {**dict(counts), "shared_tickers": len(shared), "requests": reader.asked, "stopped_early": stopped}
        print(json.dumps(payload, indent=2))
        refused = bool(stopped) and stopped != "time budget"
        repo.finish_run(run_id, status="failed" if refused else "success", payload=payload)
        if refused:
            raise SystemExit(f"company facts stopped early ({stopped}); it asks again tomorrow")
    except Exception as exc:
        repo.finish_run(run_id, status="failed", error_message=describe_error(exc))
        LOGGER.error("Company facts failed: %s", describe_error(exc))
        raise SystemExit(1) from None


if __name__ == "__main__":
    main()
