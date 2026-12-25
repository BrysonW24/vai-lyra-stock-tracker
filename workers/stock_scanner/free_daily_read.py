"""The free market read: facts from the app, prose from an open model, published back to the app.

    LYRA_APP_URL=https://solo.lyra.vivacityai.com.au UPDATES_PUBLISH_SECRET=... \\
    OPEN_MODEL_CHAIN="local:gemma-4-e4b-qat" python -m workers.stock_scanner.free_daily_read

Runs from `.github/workflows/free-daily-read.yml` after each US close. It needs no database and no
paid key - the founder asked on 2026-11-06 for Lyra's updates to be free, and this is how:

  1. The APP decides what is true. `GET /api/updates/facts` returns every scanned name's last
     completed session, scored by the same engine as the screen (src/lib/updates/facts.ts).
  2. CODE composes the figures. `build_facts` -> `build_sheet` -> `figure_sections`: the same
     functions the paid daily read used, unchanged.
  3. A MODEL writes two paragraphs from the fact sheet - the first in OPEN_MODEL_CHAIN whose read
     passes `guard_ai_read` (free_read.narrate_open). With no model, or none that passes, the
     update is the figures alone, and says so.
  4. The APP checks it again. `POST /api/updates/publish` is signed, must quote the hash of the
     facts the app served, and runs the app's own guard on the prose before anything is stored.

CATCH-UP. A run writes the NEWEST session the app has served that has no read yet - normally the
newest session, but when that one already has its read, the earlier weekdays (at most
LOOKBACK_SESSIONS, newest first) are asked for with `?session=`. The app answers those from the
facts it stored when it served them and never computes a past session, so a read is only ever
written from facts the app actually served. One session per run; the next firing takes the next.
A session the app never served (a holiday, a day it was down) is skipped, and an app that fails
part-way through the look stops the run before anything is published.

SAVED ONLY. When the app's shared store does not answer, the app checks the read as usual and keeps
it in its database, where the Updates page finds it (`savedOnly` in its answer). Readers have their
read, but something is wrong, so the run ends as a failure once the read is out: a fault that only
ever finished green would be seen by nobody.

The log carries counts, labels and reasons only - never the read, a figure or a URL: this
repository's Actions logs are public.

Env: LYRA_APP_URL (the app; the no-account deployment until the main site is one), UPDATES_PUBLISH_SECRET,
OPEN_MODEL_CHAIN (default: Lyra's own model; the workflow names Groq's gpt-oss-120b first), FREE_READ_PASS (`hosted`:
ask only the hosted writers and, when none wrote a read the guard passed, publish nothing and say
`local_needed=true` in $GITHUB_OUTPUT so the workflow starts Lyra's own model; `local`: ask only
Lyra's own model, which the workflow has just started; unset: the whole chain in one go),
FREE_READ_REHEARSAL=1 (check everything, store where
no reader looks), FREE_READ_REPLACE=1 (publish again for a session that has its read),
FREE_READ_CHECK=1 (only ask the app whether a read is needed and say so in $GITHUB_OUTPUT, so the
workflow starts a model only when there is something to write).
"""
from __future__ import annotations

import html
import os
import re
import sys
import time
from datetime import date, timedelta
from types import SimpleNamespace
from typing import Any

from workers.stock_scanner.app_client import AppError, Facts, fetch_facts, publish
from workers.stock_scanner.daily_read import build_facts, build_sheet, figure_sections
from workers.stock_scanner.finetune_export import capture
from workers.stock_scanner.free_read import MARKET_READ_PROMPT, PROMPT_VERSION, READ_REQUEST, narrate_open
from workers.stock_scanner.logger import get_logger
from workers.stock_scanner.open_model import Target, chain_from_env, parse_chain
from workers.stock_scanner.run_score import RunScore, count_chain, report, score_read

LOGGER = get_logger("stock_scanner.free_daily_read")

DEFAULT_APP_URL = "https://solo.lyra.vivacityai.com.au"
# Lyra's own copy, served on the runner (.github/actions/local-model) - the floor that depends on
# nobody's free allowance. Chosen by the bake-offs of 2026-11-06/07: the one small model that wrote
# no factual slip in 24 reads, allowed to think. This is the chain with nothing configured; the
# workflows name Groq's gpt-oss-120b ahead of it, where the key is, and start this model only when
# Groq did not write a read the guard passed (FREE_READ_PASS).
DEFAULT_CHAIN = "local:gemma-4-e4b-qat"
PASSES = ("hosted", "local")
# The engine's thresholds, as the no-account app applies them (src/lib/live-signals.ts).
THRESHOLDS = SimpleNamespace(alert_score_threshold=75, watchlist_score_threshold=60)

# How far back a run looks for a served session with no read: a week of trading days, well inside
# the 14 days the app keeps a session's facts.
LOOKBACK_SESSIONS = 5

NO_MODEL_NOTE = "No model could write the read for this session, so only the figures are shown."
GUARD_NOTE = "The written read did not pass Lyra's checks, so only the figures are shown."

_TAG_RE = re.compile(r"<[^>]+>")


def figure_blocks(sections: list[str]) -> list[dict[str, Any]]:
    """The figures as the Updates page shows them: `figure_sections` writes Telegram HTML (a bold
    heading line, then lines); here the tags come off and the heading becomes the title."""
    blocks: list[dict[str, Any]] = []
    for section in sections:
        lines = [html.unescape(_TAG_RE.sub("", line)).strip() for line in section.split("\n")]
        lines = [line for line in lines if line]
        if not lines:
            continue
        blocks.append({"title": lines[0], "lines": lines[1:]})
    return blocks


def compose_read(facts: Any, session: str, facts_hash: str, chain: list[Any], *, rehearsal: bool, replace: bool) -> tuple[dict[str, Any], list[tuple[str, str]]]:
    """Everything the app is sent for one session, and what each model in the chain did."""
    read, tried, _score = compose_scored_read(facts, session, facts_hash, chain, rehearsal=rehearsal, replace=replace)
    return read, tried


def split_chain(chain: list[Target]) -> tuple[list[Target], list[Target]]:
    """The hosted writers and Lyra's own model, each in chain order."""
    return [target for target in chain if target.provider.name != "local"], [target for target in chain if target.provider.name == "local"]


def chain_for_pass(chain: list[Target], run_pass: str) -> list[Target]:
    """Which writers this pass asks: `hosted` the hosted ones, `local` Lyra's own model (the hosted
    ones were asked by the pass before, so they are not asked twice), unset the whole chain."""
    hosted, local = split_chain(chain)
    return hosted if run_pass == "hosted" else local if run_pass == "local" else chain


def compose_scored_read(
    facts: Any,
    session: str,
    facts_hash: str,
    chain: list[Any],
    *,
    rehearsal: bool,
    replace: bool,
    after_failure: bool = False,
    final: bool = True,
) -> tuple[dict[str, Any], list[tuple[str, str]], RunScore]:
    """compose_read, and the run's score (run_score.py) on the read as it would go out.
    `after_failure`: the hosted pass already failed this read; `final`: no later pass will try."""
    sheet = build_sheet(facts)
    narration, tried = narrate_open(sheet, chain) if chain else (None, [])
    prose = narration.text if narration and narration.text else None
    if prose:
        note = None
        writer = {"provider": narration.provider, "model": narration.model}
    else:
        blocked = narration is not None and narration.reason == "guard_blocked"
        note = GUARD_NOTE if blocked else NO_MODEL_NOTE
        writer = None
    read = {
        "kind": "market_read",
        "session": session,
        "factsHash": facts_hash,
        "sheet": sheet.text,
        "figures": figure_blocks(figure_sections(facts)),
        "prose": prose,
        "proseNote": note,
        "writer": writer,
        "rehearsal": rehearsal,
        "replace": replace,
    }
    return read, tried, score_read(narration, tried, after_failure=after_failure, final=final)


def capture_read(read: dict[str, Any], score: RunScore, *, kept_by_app: bool) -> bool:
    """A read the app kept, as one training example for a tuned free writer (finetune_export.py):
    the prompt and fact sheet the model was given and the prose that went out. Nothing is written
    unless FINETUNE_CAPTURE_PATH is set; never raises."""
    if not kept_by_app or not read.get("prose") or not read.get("writer"):
        return False
    return capture(
        job="market_read",
        prompt_version=PROMPT_VERSION,
        day=read["session"],
        provider=read["writer"]["provider"],
        model=read["writer"]["model"],
        system=MARKET_READ_PROMPT,
        user=READ_REQUEST.format(facts=read["sheet"]),
        answer=read["prose"],
        guard_passed=True,
        guard_removed=score.cut,
        mode="rehearsal" if read.get("rehearsal") else "production",
    )


def needs_read(published: bool, *, rehearsal: bool, replace: bool) -> bool:
    """A session with its read gets nothing more - unless this is a rehearsal or a replacement."""
    return not published or rehearsal or replace


def earlier_sessions(session: str, count: int = LOOKBACK_SESSIONS) -> list[str]:
    """The `count` weekdays before `session`, newest first. A US holiday among them is simply a
    session the app never served."""
    try:
        day = date.fromisoformat(session)
    except ValueError:
        return []
    earlier: list[str] = []
    while len(earlier) < count:
        day -= timedelta(days=1)
        if day.weekday() < 5:
            earlier.append(day.isoformat())
    return earlier


def owed_session(base_url: str, newest: Facts, *, fetch: Any) -> Facts | None:
    """The session to write: the newest the app has served that has no read, or None. Raises
    AppError when the app fails part-way through the look - nothing is written on a half answer."""
    if not newest.published or newest.refresh:
        return newest
    for session in earlier_sessions(newest.session):
        try:
            earlier = fetch(base_url, session=session)
        except AppError as exc:
            if exc.reason == "not_served":
                continue
            raise
        LOGGER.info("earlier session %s: served, published already=%s", earlier.session, earlier.published)
        if not earlier.published:
            return earlier
    return None


def write_outputs(values: dict[str, str], path: str | None) -> None:
    """Tell the workflow what the check found ($GITHUB_OUTPUT). Dates, counts and flags only."""
    if not path:
        return
    with open(path, "a", encoding="utf-8") as handle:
        for key, value in values.items():
            handle.write(f"{key}={value}\n")


def main() -> int:
    started = time.monotonic()
    base_url = os.environ.get("LYRA_APP_URL", "").strip() or DEFAULT_APP_URL
    secret = os.environ.get("UPDATES_PUBLISH_SECRET", "").strip()
    rehearsal = os.environ.get("FREE_READ_REHEARSAL") == "1"
    replace = os.environ.get("FREE_READ_REPLACE") == "1"
    check_only = os.environ.get("FREE_READ_CHECK") == "1"
    run_pass = os.environ.get("FREE_READ_PASS", "").strip()
    if run_pass and run_pass not in PASSES:
        LOGGER.error("FREE_READ_PASS must be one of %s, or unset", ", ".join(PASSES))
        return 2
    if not secret:
        LOGGER.error("UPDATES_PUBLISH_SECRET is not set - nothing can be published")
        return 2

    try:
        newest = fetch_facts(base_url)
    except AppError as exc:
        LOGGER.error("the app did not serve the facts: %s (status %s)", exc.reason, exc.status)
        return 1
    LOGGER.info("facts for session %s: %d rows of %d listed, published already=%s", newest.session, len(newest.rows), newest.listed, newest.published)
    if rehearsal or replace:
        # Asked for by hand: always for the newest session, whether or not it has its read.
        facts_payload: Facts | None = newest
    else:
        try:
            facts_payload = owed_session(base_url, newest, fetch=fetch_facts)
        except AppError as exc:
            LOGGER.error("the app stopped answering while looking for a missed session: %s (status %s) - nothing published", exc.reason, exc.status)
            return 1
    if check_only:
        owed = facts_payload.session if facts_payload else newest.session
        write_outputs({"needed": "true" if facts_payload else "false", "session": owed}, os.environ.get("GITHUB_OUTPUT"))
        LOGGER.info("check only: a read is %s for session %s", "needed" if facts_payload else "not needed", owed)
        return 0
    if facts_payload is None:
        LOGGER.info("every session the app served in the last %d weekdays has its read - nothing to do", LOOKBACK_SESSIONS)
        return 0
    if facts_payload.session != newest.session:
        LOGGER.info("catching up: session %s was served but never got its read", facts_payload.session)

    facts = build_facts(facts_payload.rows, THRESHOLDS, daily=True)
    if facts is None:
        LOGGER.error("the rows did not make a session (too few names agree on one) - no read")
        return 1

    chain = chain_from_env() or parse_chain(DEFAULT_CHAIN)
    has_local = bool(split_chain(chain)[1])
    asked = chain_for_pass(chain, run_pass)
    if run_pass == "hosted" and not asked and has_local:
        LOGGER.info("no hosted writer in the chain - Lyra's own model writes this read")
        write_outputs({"local_needed": "true"}, os.environ.get("GITHUB_OUTPUT"))
        return 0
    # Lyra's own model runs in the local pass only because the hosted writers in the chain wrote
    # nothing; the hosted pass is not the last word while Lyra's own model is still to come.
    after_failure = run_pass == "local" and bool(split_chain(chain)[0])
    final = not (run_pass == "hosted" and has_local)
    read, tried, score = compose_scored_read(
        facts, facts_payload.session, facts_payload.hash, asked,
        rehearsal=rehearsal, replace=replace, after_failure=after_failure, final=final,
    )
    for spec, reason in tried:
        LOGGER.info("writer %s: %s", spec, reason)
    LOGGER.info("read composed: prose=%s, figure blocks=%d, %.0fs so far", read["prose"] is not None, len(read["figures"]), time.monotonic() - started)
    if run_pass == "hosted":
        local_needed = read["prose"] is None and has_local
        write_outputs({"local_needed": "true" if local_needed else "false"}, os.environ.get("GITHUB_OUTPUT"))
        if local_needed:
            LOGGER.info("no hosted writer wrote a read the guard passed - nothing published yet; Lyra's own model writes it next")
            count_chain(score.chain)  # what the hosted writers did; the read's score waits for the local pass
            return 0

    try:
        answer = publish(base_url, secret, read)
    except AppError as exc:
        LOGGER.error("the app refused the read: %s (status %s)", exc.reason, exc.status)
        return 1
    LOGGER.info(
        "%s for session %s: prose kept by the app=%s, %.0fs in all",
        "rehearsed" if rehearsal else "published",
        answer.get("session"),
        answer.get("prose"),
        time.monotonic() - started,
    )
    # Scored once it is out: a read the app refused is not a read anyone saw.
    report(score, logger=LOGGER, summary_path=os.environ.get("GITHUB_STEP_SUMMARY"))
    capture_read(read, score, kept_by_app=bool(answer.get("prose")))
    if answer.get("savedOnly"):
        LOGGER.error("the read is published, but only to the app's saved copy: its shared store did not answer - failing the run so the fault is seen")
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
