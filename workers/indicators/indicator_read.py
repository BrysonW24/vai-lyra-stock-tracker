"""The daily read of the indicator layer: a few plain sentences about what the 200 charts did, written from
the day's compiled summary only.

Run: python -m workers.indicators.indicator_read   (.github/workflows/indicators.yml, right after the compile)

Who writes: open models only (component `indicator_read` in src/lib/ai/ai-components.json allows only
`open`). The chain is INDICATOR_READ_CHAIN, else OPEN_MODEL_CHAIN (workers/stock_scanner/open_model.py).
No key Lyra pays for is ever used.

How it stays to the summary (read_guard.py):
  1. The summary becomes numbered facts, written by code. The model sees those facts and nothing else.
  2. Each sentence it writes names the facts it uses. A sentence with a name, number or direction that is
     not in those facts, or a forecast, advice, a target or a label for the market, is dropped.
  3. Fewer than MIN_SENTENCES left: the next model in the chain tries; when none passes, the day says
     "No read today" in code's own words.
  4. The last line is always code's: how many charts, at which close, and the record rule.
Under nine charts in ten current there is no read, and code says so. When one publisher could not be read at
all its charts are set aside from that count, and the last line names it. One read a day: a summary that already has
one is left alone.

Public logs: this repository's Actions logs are public. The facts, the prompt and the read are never
logged - only counts and drop reasons.
"""

from __future__ import annotations

import json
import sys
from datetime import datetime, timezone
from typing import Any, Callable

from workers.indicators.compile import expected_session
from workers.indicators.main import SETTLE_MINUTES, SUMMARIES_TABLE, table_missing
from workers.indicators.read_guard import (
    MIN_SENTENCES,
    NameBook,
    compose,
    facts_from_summary,
    keep,
    no_read_line,
    parse_sentences,
)
from workers.indicators.registry import load_registry
from workers.stock_scanner.logger import get_logger
from workers.stock_scanner.open_model import Completion, Target, chain_from_env, complete, parse_json_object
from workers.world_sessions.sessions import load_contract

LOGGER = get_logger("indicators.read")

COMPONENT = "indicator_read"
PROMPT_VERSION = "indicator-read-v1"

SYSTEM = """You write Lyra's daily read of 200 market charts: shares, commodities, currencies, bonds and rates, volatility, and Australia.

You are given numbered facts. Use them and nothing else.
- Write 3 to 5 sentences in plain Australian English, past tense, about what the charts did. Lead with what changed most across classes.
- After each sentence, list the ids of the facts it uses.
- Use only the names, numbers and directions in the facts you cite. Write chart and class names exactly as the facts do. Write every number as digits, exactly as the fact writes it; never write a number as a word.
- Describe only. Never say what will or might happen, never give advice, a target or a view on what to do, and never label the market (no "bullish", "bearish", "risk-on", "risk-off", "healthy").
- A record says how often a change was followed by a move the same way; quote it as the fact states it.
- Do not write a closing line or a disclaimer: Lyra adds one."""

SCHEMA = {
    "type": "object",
    "additionalProperties": False,
    "required": ["sentences"],
    "properties": {
        "sentences": {
            "type": "array",
            "items": {
                "type": "object",
                "additionalProperties": False,
                "required": ["text", "facts"],
                "properties": {"text": {"type": "string"}, "facts": {"type": "array", "items": {"type": "string"}}},
            },
        }
    },
}


def write(summary: dict[str, Any], registry: dict[str, Any], chain: list[Target],
          ask: Callable[..., Completion]) -> tuple[str, str | None, dict[str, int]]:
    """The read for one summary: its text, the model that wrote it (None when code wrote the whole line),
    and why sentences were dropped, by label."""
    if not summary.get("enough_for_a_read"):
        return no_read_line(summary, "too_few_current"), None, {}
    book = NameBook(registry)
    facts = facts_from_summary(summary, registry, book)
    user = "\n".join(f"{fact.id}: {fact.text}" for fact in facts)
    dropped: dict[str, int] = {}
    for target in chain:
        answer = ask(target, system=SYSTEM, user=user, max_tokens=900, temperature=0.2, schema=SCHEMA,
                     schema_name="indicator_read")
        if not answer.ok:
            dropped[f"model_{answer.reason}"] = dropped.get(f"model_{answer.reason}", 0) + 1
            continue
        kept, why = keep(parse_sentences(parse_json_object(answer.text)), facts, book)
        for label, n in why.items():
            dropped[label] = dropped.get(label, 0) + n
        if len(kept) >= MIN_SENTENCES:
            return compose(kept, summary), target.label, dropped
    return no_read_line(summary, "failed_checks"), None, dropped


def run(client: Any, chain: list[Target], now: datetime, *, ask: Callable[..., Completion] = complete) -> str:
    """One day's read, stored on that day's summary. Returns what happened, as a public-safe label."""
    registry = load_registry()
    expected = expected_session("US", load_contract(), now, SETTLE_MINUTES).isoformat()
    rows = client.table(SUMMARIES_TABLE).select("as_of,summary,read_at").eq("as_of", expected).limit(1).execute().data
    if not rows:
        return "no_summary_today"
    row = rows[0]
    if row.get("read_at"):
        return "already_read"
    summary = row["summary"] if isinstance(row["summary"], dict) else json.loads(row["summary"])
    text, model, dropped = write(summary, registry, chain, ask)
    client.table(SUMMARIES_TABLE).update({
        "read_text": text,
        "read_model": model,
        "read_prompt_version": PROMPT_VERSION,
        "read_at": now.isoformat(),
    }).eq("as_of", expected).execute()
    if dropped:
        LOGGER.info("indicator read: sentences dropped %s", dropped)
    if model is None and summary.get("enough_for_a_read"):
        return "no_read_failed_checks"
    return "read" if model else "no_read_too_few_current"


def main() -> None:
    from workers.stock_scanner.config import load_settings
    from workers.stock_scanner.supabase_repo import SupabaseRepository

    repo = SupabaseRepository(load_settings())
    if not repo.enabled:
        print("::notice::indicator read skipped: the database is not set.")
        return
    if table_missing(repo.client, SUMMARIES_TABLE):
        print("::notice::indicator_summaries does not exist yet (migration 120 not applied), so there is no read.")
        return
    chain = chain_from_env(variable="INDICATOR_READ_CHAIN") or chain_from_env()
    if not chain:
        print("::notice::indicator read skipped: no open model chain is set (INDICATOR_READ_CHAIN or OPEN_MODEL_CHAIN).")
        return
    outcome = run(repo.client, chain, datetime.now(timezone.utc))
    LOGGER.info("indicator read: %s", outcome)
    if outcome == "no_read_failed_checks":
        print("::warning::no indicator read today: no model's read passed the checks (drop reasons are in the log).")


if __name__ == "__main__":
    sys.exit(main())
