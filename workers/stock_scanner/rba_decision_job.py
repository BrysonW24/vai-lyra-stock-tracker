"""RBA decision alert - the 2:30pm Sydney rate call, in your channels minutes later.

Runs from its own calendar-gated cron (.github/workflows/rba-decision-alert.yml) at
2:31pm Sydney on the 8 seeded decision days a year (see macro_calendar.RBA_DECISION_DATES,
verified from the RBA's published schedule). On any other day it exits clean immediately.

Doctrine, in order of what can go wrong:
1. The decision statement is DISCOVERED, never guessed: media-release URLs (mr-YY-NN) are
   numbered sequentially across ALL release types, so the job reads the year index and
   finds today's item titled "Monetary Policy Decision". The RSS feed is only ~2 items
   deep, so the HTML index is the primary surface.
2. The rate is EXTRACTED from the official statement text by regex, never inferred. The
   statement always states the action ("leave ... unchanged at X per cent" / "lower ...
   to X per cent"), so held/cut/raised needs no stored prior.
3. Every fetch degrades honestly: rba.gov.au is known to 403 datacenter IPs, so if the
   fetch or parse fails the alert STILL fires - from the seeded calendar alone - saying
   the decision is out and linking the statement, without claiming a number it never read.
4. The AUD/USD move since just before the announcement is measured from Yahoo intraday
   quotes; on failure the line is omitted.

Demo-safe: no dispatch secret = clean no-op.
"""

from __future__ import annotations

import html
import re
import sys
from dataclasses import dataclass
from datetime import datetime, timezone
from typing import Optional

import requests

from workers.stock_scanner.config import load_settings
from workers.stock_scanner.logger import get_logger
from workers.stock_scanner.notification_dispatch import dispatch_notification
from workers.stock_scanner.rba_schedule import DECISION_TIME, RBA_DECISION_DATES, SYDNEY
from workers.stock_scanner.supabase_repo import SupabaseRepository

LOGGER = get_logger("stock_scanner.rba_decision_job")

BROWSER_HEADERS = {"User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)"}
TIMEOUT = 15

MEDIA_INDEX_URL = "https://www.rba.gov.au/media-releases/{year}/"
RBA_BASE = "https://www.rba.gov.au"

# How long the job waits for the release to appear after 2:30pm (it publishes on the
# minute; CDN cache-control is max-age=30, so a couple of minutes is generous).
POLL_ATTEMPTS = 8
POLL_INTERVAL_SECONDS = 90


@dataclass(frozen=True)
class ParsedDecision:
    """The action and rate as stated in the official decision text."""

    action: str  # 'held' | 'cut' | 'raised'
    rate_pct: float


def parse_decision_statement(text: str) -> Optional[ParsedDecision]:
    """Extract (action, new cash rate) from official statement prose. Returns None when
    the wording does not match - the caller then reports the decision WITHOUT a number
    rather than inventing one. Patterns cover the Board's standing formulations:
    'leave the cash rate target unchanged at 3.85 per cent',
    'lower the cash rate target by 25 basis points to 3.60 per cent',
    'raise the cash rate target by 25 basis points to 4.10 per cent'."""
    flat = re.sub(r"\s+", " ", text)
    match = re.search(
        r"\b(leave|hold|maintain|lower|reduce|cut|raise|increase|lift)\b"
        r"[^.]{0,160}?cash rate(?: target)?[^.]{0,120}?"
        r"\b(?:at|to)\s+(\d+(?:\.\d+)?)\s*per\s*cent",
        flat,
        re.IGNORECASE,
    )
    if not match:
        return None
    verb = match.group(1).lower()
    rate = float(match.group(2))
    if verb in {"leave", "hold", "maintain"}:
        action = "held"
    elif verb in {"lower", "reduce", "cut"}:
        action = "cut"
    else:
        action = "raised"
    return ParsedDecision(action=action, rate_pct=rate)


def _plain(fragment: str) -> str:
    """Tags stripped, entities and whitespace folded, for reading a title."""
    return re.sub(r"\s+", " ", html.unescape(re.sub(r"<[^>]+>", " ", fragment))).strip()


def find_decision_release_url(index_html: str, on_date: Optional[str] = None) -> Optional[str]:
    """The decision statement's URL from the year index. Titles since March 2025 read
    'Statement by the Monetary Policy Board: Monetary Policy Decision'.

    The index wraps each title in markup (an <a> around a <span itemprop="headline">), so the
    link's inner HTML is read as text, not matched as a bare string - the bare match returned
    None for the 8 Dec 2026 decision and the alert never read its statement. With `on_date`
    (YYYY-MM-DD, Sydney) only an item published that day counts: the index is newest-first, so
    without it a lookup before the new statement is listed would quietly pick the PREVIOUS
    meeting's decision and quote its rate."""
    for match in re.finditer(r'<a\b[^>]*href="([^"]+)"[^>]*>(.*?)</a>', index_html, re.S | re.I):
        href, title = match.group(1), _plain(match.group(2))
        if "monetary policy decision" not in title.lower():
            continue
        if on_date is not None:
            around = index_html[match.end() : match.end() + 600]
            published = re.search(r'datetime="(\d{4}-\d{2}-\d{2})', around)
            if not published or published.group(1) != on_date:
                continue
        return href if href.startswith("http") else f"{RBA_BASE}{href}"
    return None


def fetch_decision_text(now_sydney: datetime) -> Optional[str]:
    """Discover and fetch today's decision statement text. None on any failure - the
    datacenter-IP 403 documented in docs/messaging-roadmap.md lands here."""
    try:
        index = requests.get(
            MEDIA_INDEX_URL.format(year=now_sydney.year), headers=BROWSER_HEADERS, timeout=TIMEOUT
        )
        index.raise_for_status()
        url = find_decision_release_url(index.text, on_date=now_sydney.date().isoformat())
        if not url:
            return None
        release = requests.get(url, headers=BROWSER_HEADERS, timeout=TIMEOUT)
        release.raise_for_status()
        return re.sub(r"<[^>]+>", " ", release.text)
    except requests.RequestException as exc:
        LOGGER.warning("Decision statement fetch failed (expected on blocked IPs): %s", exc)
        return None


def fetch_audusd_move_since(cutoff_utc: datetime) -> Optional[tuple[float, float]]:
    """(price at/just before cutoff, latest price) from Yahoo intraday 5m bars. None on
    any failure or when no bar precedes the cutoff."""
    try:
        resp = requests.get(
            "https://query1.finance.yahoo.com/v8/finance/chart/AUDUSD=X?interval=5m&range=1d",
            headers=BROWSER_HEADERS,
            timeout=TIMEOUT,
        )
        resp.raise_for_status()
        result = resp.json()["chart"]["result"][0]
        stamps = result["timestamp"]
        closes = result["indicators"]["quote"][0]["close"]
        cutoff = cutoff_utc.timestamp()
        before = [c for t, c in zip(stamps, closes) if c is not None and t <= cutoff]
        after = [c for t, c in zip(stamps, closes) if c is not None]
        if not before or not after:
            return None
        return before[-1], after[-1]
    except (requests.RequestException, KeyError, IndexError, TypeError, ValueError) as exc:
        LOGGER.warning("AUDUSD intraday fetch failed: %s", exc)
        return None


def compose_decision_alert(
    decision: Optional[ParsedDecision],
    audusd: Optional[tuple[float, float]],
) -> tuple[str, str]:
    """Pure composer: (title, body). Degrades line by line - a missing number is omitted,
    never estimated."""
    if decision is not None:
        verb = {"held": "holds at", "cut": "cuts to", "raised": "raises to"}[decision.action]
        title = f"RBA {verb} {decision.rate_pct:.2f}%"
        first = (
            f"Decision at 2:30pm Sydney: the cash rate target was "
            f"{decision.action} at {decision.rate_pct:.2f}%."
            if decision.action == "held"
            else f"Decision at 2:30pm Sydney: the cash rate target was "
            f"{decision.action} to {decision.rate_pct:.2f}%."
        )
    else:
        title = "RBA decision is out"
        first = (
            "The Monetary Policy Board's decision published at 2:30pm Sydney. "
            "The statement could not be read automatically, so no number is quoted here."
        )

    lines = [first]
    if audusd is not None:
        pre, post = audusd
        if pre > 0:
            move_pct = ((post - pre) / pre) * 100
            direction = "less" if move_pct > 0 else "more"
            lines.append(
                f"AUD/USD moved {pre:.4f} to {post:.4f} since just before the announcement "
                f"({move_pct:+.2f}%), so USD holdings are worth about {abs(move_pct):.2f}% "
                f"{direction} in AUD terms than this morning."
            )
    lines.append("Full statement: rba.gov.au/media-releases. Source: RBA.")
    return title, "\n".join(lines)


def classify_dispatch(result) -> str:
    """One word for what a dispatch did: 'reached', 'deduped', 'failed' or 'suppressed'.
    'suppressed' = the router accepted it and then held it back (the reader's mute, relevance
    floor, no connected channel); 'failed' = the dispatch itself errored."""
    if not result.ok:
        return "failed"
    if result.deduped:
        return "deduped"
    return "reached" if result.reached_someone else "suppressed"


def nobody_reached_line(outcomes: dict[str, str]) -> Optional[str]:
    """The ERROR line for a decision day on which no reader was reached, or None when someone
    was. Names which of failed / suppressed it was (worst first when mixed), or that there was
    nobody to send to. Every reader deduped is NOT a miss: the alert already went out today."""
    if any(kind == "reached" for kind in outcomes.values()):
        return None
    if outcomes and all(kind == "deduped" for kind in outcomes.values()):
        return None  # already sent earlier today: a success, logged at INFO by execute()
    if not outcomes:
        return "RBA decision alert reached NOBODY: no readers (no active accounts and no DEFAULT_USER_ID)."
    counts = {kind: sum(1 for k in outcomes.values() if k == kind) for kind in ("failed", "suppressed", "deduped")}
    worst = next(kind for kind in ("failed", "suppressed") if counts[kind])
    meaning = {
        "failed": "the dispatch itself errored (see the per-reader lines above)",
        "suppressed": "it was accepted then held back by the reader's own settings (mute, relevance floor or no connected channel)",
    }[worst]
    tally = ", ".join(f"{n} {kind}" for kind, n in counts.items() if n)
    return f"RBA decision alert reached NOBODY ({tally}): {meaning}."


def run(now: datetime | None = None, sleep=None) -> int:
    """Gate on the seeded calendar, poll for the statement, dispatch. Returns sends."""
    return execute(now=now, sleep=sleep)[0]


def execute(now: datetime | None = None, sleep=None) -> tuple[int, bool, Optional[str]]:
    """run(), plus (sends, unparsed, nobody_line). `unparsed` is True only when a decision day's
    whole polling window ended without a readable statement. `nobody_line` is the error line when
    a decision day's dispatch reached no reader, else None."""
    import time

    if now is None:
        now = datetime.now(timezone.utc)
    if sleep is None:
        sleep = time.sleep
    now_sydney = now.astimezone(SYDNEY)
    today_iso = now_sydney.date().isoformat()

    if today_iso not in RBA_DECISION_DATES:
        LOGGER.info("Not an RBA decision day (%s Sydney) - exiting clean", today_iso)
        return 0, False, None
    if now_sydney.time() < DECISION_TIME:
        # Too early: the fallback below alerts even when the statement cannot be read, and that is
        # only honest once the decision has actually been announced. The cron fires at both UTC
        # candidates in the daylight-saving boundary months; the later firing does the work.
        LOGGER.info(
            "RBA decision day, but it is %s Sydney - before the 2:30pm announcement. Exiting clean.",
            now_sydney.strftime("%H:%M"),
        )
        return 0, False, None

    settings = load_settings()
    if not settings.notification_dispatch_enabled:
        LOGGER.info("Notification dispatch unconfigured - decision job is a no-op")
        return 0, False, None
    repo = SupabaseRepository(settings)

    decision: Optional[ParsedDecision] = None
    for attempt in range(POLL_ATTEMPTS):
        text = fetch_decision_text(now_sydney)
        if text is not None:
            decision = parse_decision_statement(text)
            if decision is not None:
                break
        if attempt < POLL_ATTEMPTS - 1:
            sleep(POLL_INTERVAL_SECONDS)

    # 2:25pm Sydney today as the pre-announcement FX baseline.
    cutoff = now_sydney.replace(hour=14, minute=25, second=0, microsecond=0).astimezone(timezone.utc)
    audusd = fetch_audusd_move_since(cutoff)

    title, body = compose_decision_alert(decision, audusd)

    user_ids = repo.load_active_user_ids()
    if not user_ids and settings.default_user_id:
        user_ids = [settings.default_user_id]

    sent = 0
    outcomes: dict[str, str] = {}
    for user_id in user_ids:
        result = dispatch_notification(
            settings,
            user_id=user_id,
            symbol="MACRO",
            alert_type="macro_event",
            title=title,
            body=body,
            reason=f"RBA monetary policy decision, {today_iso} (seeded calendar)",
            payload={
                "kind": "rba_decision",
                "action": decision.action if decision else None,
                "rate_pct": decision.rate_pct if decision else None,
                "dedupe_key": f"macro_event:rba_decision:{user_id}:{today_iso}",
            },
            relevance_score=100,
            notification_type="macro_event",
            url="/calendar",
        )
        kind = classify_dispatch(result)
        outcomes[user_id] = kind
        # Per reader: the outcome flags only. Never the message text, and the reader is an
        # opaque account id (no email).
        LOGGER.info(
            "RBA dispatch: user=%s outcome=%s ok=%s deduped=%s delivered_channels=%s error=%s",
            user_id,
            kind,
            result.ok,
            result.deduped,
            (result.response or {}).get("deliveredChannels"),
            result.error_message,
        )
        if kind == "reached":
            sent += 1
    LOGGER.info("RBA decision alert: parsed=%s sent=%s", decision is not None, sent)
    if outcomes and all(kind == "deduped" for kind in outcomes.values()):
        LOGGER.info("RBA decision alert already sent earlier today (deduped for every reader) - nothing new to send.")
    return sent, decision is None, nobody_reached_line(outcomes)


def main() -> None:
    _sent, unparsed, nobody = execute()
    failed = False
    if nobody:
        # A decision day on which no reader was reached must not end green (the 8 Dec run
        # logged sent=0 and passed).
        LOGGER.error(nobody)
        failed = True
    if unparsed:
        # The fallback alert has already gone out ("decision is out", no number). Fail the run on
        # top of it so a missed read shows red in Actions instead of green (8 Dec 2026: green,
        # sent=0, nothing read).
        LOGGER.error(
            "RBA decision NOT PARSED: the statement was not read in the whole polling window. "
            "Check the fetch, the media-release index markup and parse_decision_statement."
        )
        failed = True
    if failed:
        sys.exit(1)


if __name__ == "__main__":
    main()
