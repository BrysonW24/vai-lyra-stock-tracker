"""Write a short, checked summary of each new SEC filing from the companies Lyra scans.

Run: python -m workers.filing_summaries.filing_summary   (.github/workflows/filing-summaries.yml, nightly)

Which filings: the forms the /filings page lists (8-K, 10-Q, 10-K, 20-F, 6-K, S-1, S-3), for the US-listed
names the scanner covers (workers/stock_scanner/universe.py, the list /filings reads too). Only filings
with no stored summary, filed in the last LOOKBACK_DAYS (FIRST_RUN_DAYS when the table is empty), newest
first, at most MAX_PER_RUN a night. A filing past the window is never summarised: there is no backfill.
A filing the checks refused on REFUSED_TRIES nights is left alone after that. The run's own record carries those counts to
the next night (stock_scanner_runs.payload), and a new PROMPT_VERSION starts them again.

Who writes: open models only (component `filing_summary` in src/lib/ai/ai-components.json allows only
`open`). The chain is FILING_SUMMARY_CHAIN, else OPEN_MODEL_CHAIN (workers/stock_scanner/open_model.py).
No key Lyra pays for is ever used.

How it stays to what the filing says:
  1. The writer is asked for 3 to 6 plain lines, each with the verbatim passage it came from.
  2. guard.py drops a line whose passage is not in the filing, whose numbers are not in its passage, or
     that reads as advice or a forecast.
  3. A judge reads each surviving line against its passage and keeps only those it supports. The judge is
     a different model from the writer whenever the chain has two; when it has only one, the row says so
     (judge_independent false), so the screen never claims an independent check it did not get.
  4. Fewer than MIN_LINES lines left, or no judge answer at all: nothing is stored, and the screen keeps
     linking to EDGAR.

Public logs: this repository's Actions logs are public. Filing text, passages and summary lines are never
logged - only symbols, forms, labels and counts.
"""

from __future__ import annotations

import html
import json
import os
import re
import sys
import time
import urllib.request
from dataclasses import dataclass
from datetime import date, datetime, timedelta, timezone
from typing import Any, Callable

from workers.filing_summaries.guard import MAX_LINES, MIN_LINES, Line, keep, parse_lines
from workers.stock_scanner.logger import get_logger
from workers.stock_scanner.open_model import Completion, Target, chain_from_env, complete, parse_json_object
from workers.stock_scanner.outside_text import fence, repeats_an_order, screen
from workers.stock_scanner.universe import NASDAQ_TECH_UNIVERSE

LOGGER = get_logger("filing_summaries")

TABLE = "filing_summaries"
COMPONENT = "filing_summary"
PROMPT_VERSION = "filing-summary-v2"
FORMS = ("8-K", "10-Q", "10-K", "20-F", "6-K", "S-1", "S-3")  # src/lib/sec/filings-live.ts FORM_WORDS
LOOKBACK_DAYS = 7
FIRST_RUN_DAYS = 3
MAX_PER_RUN = 12
REFUSED_TRIES = 2
# The checks read an answer and said no. A night when no model answered is not one of these, so it never counts.
REFUSALS = frozenset({"guard_too_few", "judge_too_few"})
JOB_NAME = "filing_summaries"
RUNS = "stock_scanner_runs"
MAX_FILING_CHARS = 60_000

DEFAULT_UA = "Lyra research audit (contact: research@vivacityai.com.au)"
SEC_TICKERS = "https://www.sec.gov/files/company_tickers.json"
SUBMISSIONS = "https://data.sec.gov/submissions/CIK{cik:010d}.json"
ARCHIVE = "https://www.sec.gov/Archives/edgar/data/{cik}/{acc}/{doc}"
PAUSE_SECONDS = 0.25  # SEC asks for at most ten requests a second

# Where the substance of a long report starts: past its table of contents, the second mention is the body.
_SECTION = {
    "10-K": re.compile(r"item\s*7\.?\s*management", re.IGNORECASE),
    "10-Q": re.compile(r"item\s*2\.?\s*management", re.IGNORECASE),
    "20-F": re.compile(r"item\s*5\.?\s*operating and financial review", re.IGNORECASE),
}
_DROP_BLOCKS = re.compile(r"<(script|style|head)\b.*?</\1>", re.IGNORECASE | re.DOTALL)
_TAGS = re.compile(r"<[^>]+>")
_SPACE = re.compile(r"\s+")

WRITER_SYSTEM = (
    "You summarise one SEC filing for a careful reader. Report only what the filing itself states. "
    "Give 3 to 6 lines. Each line is one short plain sentence (under 160 characters) saying what the filing "
    "reports, and the exact passage from the filing it came from, copied word for word (20 to 300 characters). "
    "Use a number only if it appears in that passage. No advice, no opinion, no forecast, no outlook of your own, "
    "nothing from outside the filing. Answer with JSON only: "
    '{"lines": [{"text": "...", "quote": "..."}]}'
)
JUDGE_SYSTEM = (
    "You check summary lines against the passage each was taken from. For each line, answer true only if the "
    "passage fully supports the line: same facts, same numbers, nothing added, no advice or opinion. "
    'Answer with JSON only: {"supported": [true, false, ...]} with one entry per line, in order.'
)
WRITER_SCHEMA = {
    "type": "object",
    "properties": {
        "lines": {
            "type": "array",
            "items": {
                "type": "object",
                "properties": {"text": {"type": "string"}, "quote": {"type": "string"}},
                "required": ["text", "quote"],
                "additionalProperties": False,
            },
        }
    },
    "required": ["lines"],
    "additionalProperties": False,
}
JUDGE_SCHEMA = {
    "type": "object",
    "properties": {"supported": {"type": "array", "items": {"type": "boolean"}}},
    "required": ["supported"],
    "additionalProperties": False,
}


@dataclass(frozen=True)
class Filing:
    symbol: str
    cik: int
    form: str
    filed: str  # YYYY-MM-DD
    accession: str
    doc: str

    @property
    def url(self) -> str:
        return ARCHIVE.format(cik=self.cik, acc=self.accession.replace("-", ""), doc=self.doc.split("/")[-1])


def user_agent() -> str:
    return os.environ.get("SEC_USER_AGENT", DEFAULT_UA)


def http_get(url: str, timeout: int = 60) -> bytes:
    time.sleep(PAUSE_SECONDS)
    req = urllib.request.Request(url, headers={"User-Agent": user_agent()})
    with urllib.request.urlopen(req, timeout=timeout) as resp:  # noqa: S310 - fixed SEC hosts
        return resp.read()


def cik_map(get: Callable[[str], bytes]) -> dict[str, int]:
    data = json.loads(get(SEC_TICKERS))
    rows = data.values() if isinstance(data, dict) else data
    return {str(r["ticker"]).upper(): int(r["cik_str"]) for r in rows if r.get("ticker") and r.get("cik_str")}


def scanned_symbols() -> list[str]:
    """The US-listed names the scanner covers, in its order, without repeats."""
    out: list[str] = []
    for ticker in NASDAQ_TECH_UNIVERSE:
        if getattr(ticker, "country", "US") == "US" and ticker.symbol not in out:
            out.append(ticker.symbol)
    return out


def recent_filings(symbol: str, cik: int, submissions: dict[str, Any], since: date) -> list[Filing]:
    """One company's filings of the listed forms filed on or after `since`."""
    recent = (submissions.get("filings") or {}).get("recent") or {}
    forms, dates = recent.get("form") or [], recent.get("filingDate") or []
    accessions, docs = recent.get("accessionNumber") or [], recent.get("primaryDocument") or []
    out: list[Filing] = []
    for i, form in enumerate(forms):
        if form not in FORMS or i >= len(dates) or i >= len(accessions) or i >= len(docs):
            continue
        if not dates[i] or not accessions[i] or not docs[i] or dates[i] < since.isoformat():
            continue
        out.append(Filing(symbol, cik, form, dates[i], accessions[i], docs[i]))
    return out


def choose(candidates: list[Filing], stored: set[str], limit: int = MAX_PER_RUN) -> list[Filing]:
    """The filings to summarise tonight: not yet stored, newest first, at most `limit`, each once."""
    seen: set[str] = set()
    fresh: list[Filing] = []
    for filing in sorted(candidates, key=lambda f: (f.filed, f.accession), reverse=True):
        if filing.accession in stored or filing.accession in seen:
            continue
        seen.add(filing.accession)
        fresh.append(filing)
    return fresh[:limit]


def filing_text(raw: bytes, form: str) -> str:
    """The filing as plain text, starting where a long report's substance starts, at most MAX_FILING_CHARS."""
    text = raw.decode("utf-8", errors="replace")
    text = html.unescape(_TAGS.sub(" ", _DROP_BLOCKS.sub(" ", text)))
    text = _SPACE.sub(" ", text).strip()
    pattern = _SECTION.get(form)
    if pattern:
        hits = [m.start() for m in pattern.finditer(text)]
        if len(hits) >= 2:
            text = text[hits[1]:]
        elif hits:
            text = text[hits[0]:]
    return text[:MAX_FILING_CHARS]


def pick_judge(chain: list[Target], writer: Target) -> tuple[list[Target], bool]:
    """The judges to try, and whether the judge is independent of the writer. Every model in the chain other
    than the writer's comes first; only when there is none does the writer judge its own lines."""
    others = [t for t in chain if t.model != writer.model]
    return (others, True) if others else ([writer], False)


def write_lines(chain: list[Target], filing: Filing, text: str, ask: Callable[..., Completion]) -> tuple[list[Line], Target | None]:
    user = f"Form {filing.form} filed {filing.filed} by {filing.symbol}. The filing text:\n\n{fence(screen(text).text)}"
    for target in chain:
        answer = ask(target, system=WRITER_SYSTEM, user=user, max_tokens=1200, temperature=0.1, schema=WRITER_SCHEMA, schema_name="filing_summary")
        lines = parse_lines(parse_json_object(answer.text)) if answer.ok else []
        if lines:
            return lines, target
        LOGGER.info("filing summary %s %s: writer %s gave no usable lines (%s)", filing.symbol, filing.form, target.spec, answer.reason)
    return [], None


def judge_lines(judges: list[Target], lines: list[Line], ask: Callable[..., Completion]) -> tuple[list[Line], Target | None]:
    """The lines the judge supports, and who judged; (no lines, None) when no judge gave a usable verdict."""
    numbered = "\n\n".join(f"{i + 1}. Line: {line.text}\n   Passage: {line.quote}" for i, line in enumerate(lines))
    for target in judges:
        answer = ask(target, system=JUDGE_SYSTEM, user=fence(numbered), max_tokens=300, temperature=0.0, schema=JUDGE_SCHEMA, schema_name="filing_summary_judge")
        verdict = parse_json_object(answer.text) if answer.ok else None
        flags = verdict.get("supported") if isinstance(verdict, dict) else None
        if isinstance(flags, list) and len(flags) == len(lines) and all(isinstance(f, bool) for f in flags):
            return [line for line, ok in zip(lines, flags) if ok], target
    return [], None


def summarise(filing: Filing, raw: bytes, chain: list[Target], ask: Callable[..., Completion], now: datetime) -> tuple[dict[str, Any] | None, str]:
    """The row to store for one filing, or None and a public-safe label saying why not."""
    text = filing_text(raw, filing.form)
    if len(text) < 200:
        return None, "no_text"
    drafted, writer = write_lines(chain, filing, text, ask)
    if writer is None:
        return None, "writer_unavailable"
    # Checked against the filing as filed, so a passage with something taken out of it is not a passage.
    honest = [line for line in drafted if not repeats_an_order(line.text, line.quote)]
    kept, dropped = keep(honest, text)
    if len(honest) < len(drafted):
        dropped["instruction"] = len(drafted) - len(honest)
    if dropped:
        LOGGER.info("filing summary %s %s: guard dropped %s", filing.symbol, filing.form, dict(sorted(dropped.items())))
    if len(kept) < MIN_LINES:
        return None, "guard_too_few"
    judges, independent = pick_judge(chain, writer)
    supported, judge = judge_lines(judges, kept, ask)
    if judge is None:
        return None, "judge_unavailable"
    if len(supported) < MIN_LINES:
        return None, "judge_too_few"
    return {
        "accession": filing.accession,
        "symbol": filing.symbol,
        "form": filing.form,
        "filed": filing.filed,
        "edgar_url": filing.url,
        "lines": [line.as_row() for line in supported[:MAX_LINES]],
        "writer_model": writer.spec,
        "judge_model": judge.spec,
        "judge_independent": independent and judge.model != writer.model,
        "prompt_version": PROMPT_VERSION,
        "read_at": now.isoformat(),
    }, "stored"


def table_missing(client: Any) -> bool:
    try:
        client.table(TABLE).select("accession").limit(1).execute()
        return False
    except Exception as exc:  # noqa: BLE001 - only "no such table" means "not applied yet"
        if getattr(exc, "code", "") == "PGRST205":
            return True
        raise


def run(
    client: Any,
    chain: list[Target],
    *,
    get: Callable[[str], bytes] = http_get,
    ask: Callable[..., Completion] = complete,
    now: datetime | None = None,
    symbols: list[str] | None = None,
    refused: dict[str, int] | None = None,
) -> dict[str, int]:
    """The night's counts. `refused` is {accession: nights refused}: read for what to leave alone, and brought up to date."""
    refused = {} if refused is None else refused
    now = now or datetime.now(timezone.utc)
    stored_rows = client.table(TABLE).select("accession").gte("filed", (now.date() - timedelta(days=LOOKBACK_DAYS + 1)).isoformat()).execute().data or []
    stored = {str(r["accession"]) for r in stored_rows}
    any_rows = bool(stored_rows) or bool(client.table(TABLE).select("accession").limit(1).execute().data)
    since = now.date() - timedelta(days=LOOKBACK_DAYS if any_rows else FIRST_RUN_DAYS)

    counts: dict[str, int] = {"companies": 0, "unread": 0, "candidates": 0, "chosen": 0, "stored": 0}
    ciks = cik_map(get)
    candidates: list[Filing] = []
    for symbol in symbols if symbols is not None else scanned_symbols():
        cik = ciks.get(symbol.replace(".", "-"))
        if not cik:
            continue
        counts["companies"] += 1
        try:
            candidates += recent_filings(symbol, cik, json.loads(get(SUBMISSIONS.format(cik=cik))), since)
        except Exception as exc:  # noqa: BLE001 - one company failing must not stop the rest
            LOGGER.warning("filing summaries: %s submissions unread (%s)", symbol, type(exc).__name__)
            counts["unread"] += 1
    counts["candidates"] = len(candidates)
    found = {filing.accession for filing in candidates}
    left_alone = {accession for accession, nights in refused.items() if nights >= REFUSED_TRIES}
    counts["skipped_written"] = len(found & stored)
    counts["skipped_refused"] = len((found & left_alone) - stored)
    chosen = choose(candidates, stored | left_alone)
    counts["chosen"] = len(chosen)

    for filing in chosen:
        try:
            row, label = summarise(filing, get(filing.url), chain, ask, now)
        except Exception as exc:  # noqa: BLE001 - one filing failing must not stop the rest
            row, label = None, f"error_{type(exc).__name__}"
        if row is not None:
            client.table(TABLE).upsert(row, on_conflict="accession").execute()
        if label in REFUSALS:
            refused[filing.accession] = refused.get(filing.accession, 0) + 1
        counts[label] = counts.get(label, 0) + 1
        LOGGER.info("filing summary %s %s %s: %s", filing.symbol, filing.form, filing.filed, label)
    if not counts["unread"]:  # with every company read, a filing not in the lists has left the window
        for accession in set(refused) - found:
            del refused[accession]
    return counts


def refused_before(client: Any) -> dict[str, int]:
    """{accession: nights refused} as the newest run that kept a record left it. Empty when it cannot be read: a filing
    asked about once more costs little, and a night without summaries costs a reader something."""
    try:
        runs = client.table(RUNS).select("payload").eq("job_name", JOB_NAME).order("started_at", desc=True).limit(10).execute().data or []
    except Exception as exc:  # noqa: BLE001 - see above
        LOGGER.warning("filing summaries: last night's record unread (%s)", type(exc).__name__)
        return {}
    for row in runs:
        payload = row.get("payload")
        if isinstance(payload, dict) and isinstance(payload.get("refused"), dict):
            if payload.get("prompt_version") != PROMPT_VERSION:
                return {}
            return {str(accession): nights for accession, nights in payload["refused"].items() if isinstance(nights, int)}
    return {}


def keep_record(repo: Any, status: str, counts: dict[str, int], refused: dict[str, int]) -> None:
    """The night's counts and refusals, for the next night. The summaries are already stored, so a record that cannot be
    written costs a repeated question tomorrow and never the night."""
    try:
        repo.finish_run(repo.create_run(JOB_NAME, "1d"), status=status, payload={**counts, "prompt_version": PROMPT_VERSION, "refused": refused})
    except Exception as exc:  # noqa: BLE001 - see above
        LOGGER.warning("filing summaries: tonight's record not kept (%s)", type(exc).__name__)


def main() -> None:
    from workers.stock_scanner.config import load_settings
    from workers.stock_scanner.supabase_repo import SupabaseRepository

    repo = SupabaseRepository(load_settings())
    if not repo.enabled:
        print("::notice::filing summaries skipped: the database is not set, so there is nothing to store.")
        return
    if table_missing(repo.client):
        print("::notice::filing_summaries does not exist yet (migration 117 not applied), so nothing was summarised.")
        return
    chain = chain_from_env(variable="FILING_SUMMARY_CHAIN") or chain_from_env()
    if not chain:
        print("::notice::filing summaries skipped: no open model chain is set (FILING_SUMMARY_CHAIN or OPEN_MODEL_CHAIN).")
        return
    refused = refused_before(repo.client)
    counts = run(repo.client, chain, refused=refused)
    LOGGER.info("Filing summaries: %s", counts)
    unread = bool(counts["companies"]) and counts["unread"] > counts["companies"] // 2
    keep_record(repo, "failed" if unread else "success", counts, refused)
    if unread:
        raise SystemExit(f"filing summaries: more than half the companies could not be read from SEC EDGAR ({counts})")


if __name__ == "__main__":
    sys.exit(main())
