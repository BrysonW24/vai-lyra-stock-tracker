"""The free evening briefing: free news feeds in, pages the job opens itself, one open-model item
per page, published to the app.

    LYRA_APP_URL=https://solo.lyra.vivacityai.com.au UPDATES_PUBLISH_SECRET=... \\
    OPEN_MODEL_CHAIN="local:gemma-4-e4b-qat" python -m workers.stock_scanner.free_evening_briefing

Runs from `.github/workflows/free-briefing.yml` each evening. The paid briefing (ai_briefing.py)
hands a frontier model a web-search tool and a budget; this one costs nothing and gives a model
nothing to search with. The research is code:

  1. CODE reads the open news feeds Lyra already follows (content/scout-sources.jsonl), ranks what
     they carry - fresh, on one of Lyra's themes, naming a scanned company - and leaves out any page
     a recent briefing already cited (the app says which).
  2. CODE opens each chosen page and keeps its readable text (page_text.py). A page that will not
     be read - a paywall, a script-only shell - is dropped here, never replaced by the feed's blurb.
  3. A MODEL writes ONE item from ONE page, as JSON, or says the page is not an item
     (free_briefing.write_item). The source is attached by code from the page that was opened.
  4. THE GUARD decides (briefing_guard.check_item, in write_item): every figure on the page, no
     advice, no price call, a ticker only where the page prints it.
  5. THE APP checks it again. `POST /api/updates/publish` is signed, re-checks every item against
     the very window of text the model was shown (sent along, not stored), and keeps what passes.
     Code adds the evening's fun fact from Lyra's own facts library.

The log carries counts, labels and reasons only - never an item, a page, a URL or a key: this
repository's Actions logs are public.

Free models only. The chain keeps only targets at FREE_PROVIDERS (the runner's own copy, Groq,
Cloudflare - open-weight models on free allowances). Any other provider in OPEN_MODEL_CHAIN is left
out before a page is opened: OpenRouter, for one, also resells paid closed models, and this job must
never reach one.

SHADOW (FREE_BRIEFING_SHADOW=1) is the evidence run before the founder switches the briefing on: the
whole evening - feeds, pages, the model, the guard - with nothing published and nothing sent. It
needs no publish secret, never calls the publish route, and writes what the guard decided to the
Actions summary ($GITHUB_STEP_SUMMARY) as counts: the guard's pass rate, every source and wording
check, what each model decided. It writes whatever the app already holds for the date, and an app
that cannot say what recent briefings cited only means the repeat check runs with none.

LAZY LOCAL MODEL (FREE_BRIEFING_PASS). Starting Lyra's own model means downloading five gigabytes,
so the workflow asks the hosted writers first. `hosted` writes every page a hosted writer can; a page
none of them answered (no key, a rate limit, a timeout, unreadable JSON) is set aside with its page
text. When pages were set aside, Lyra's own model is in the chain and the briefing is not full, the
pass publishes nothing: it keeps what it has in a file on the runner (FREE_BRIEFING_STATE, never
logged) and says `local_needed=true`. Only then does the workflow start the model, and `local` asks
it alone for the set-aside pages - the hosted writers are never asked twice for a page - within
what is left of the run's deadline, then publishes. `local` with no file from a hosted pass writes
the whole evening on Lyra's own model. Unset, the whole chain is asked page by page, as before.

Every published briefing (and every shadow) is scored in the job summary and the log
(run_score.py): items kept, removed and skipped, the kept items' zest, and the writers.

Env: LYRA_APP_URL, UPDATES_PUBLISH_SECRET, OPEN_MODEL_CHAIN (default: Lyra's own model; the
workflow names Groq's gpt-oss-120b first), FREE_BRIEFING_PASS (hosted, local), FREE_BRIEFING_STATE
(default: lyra-free-briefing-state.json in RUNNER_TEMP), FREE_BRIEFING_SHADOW=1, FREE_BRIEFING_REHEARSAL=1, FREE_BRIEFING_REPLACE=1 (both ignored in a
shadow), FREE_BRIEFING_CHECK=1 (only ask the app whether tonight's briefing is still owed, for the
workflow), FREE_BRIEFING_MAX_PAGES (14), FREE_BRIEFING_MAX_ITEMS (6),
FREE_BRIEFING_DEADLINE_SECONDS (3000: stop opening pages after this).
"""
from __future__ import annotations

import json
import os
import re
import sys
import tempfile
import time
import logging
from collections import Counter
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass, field
from datetime import date, datetime, timedelta, timezone
from typing import Any, Callable
from zoneinfo import ZoneInfo

from workers.scout.providers import ScoutItem, fetch_rss
from workers.scout.sources import ScoutSource, load_sources
from workers.stock_scanner.app_client import AppError, RecentBriefings, fetch_briefing_recent, publish
from workers.stock_scanner.briefing_guard import THEMES, BriefingItem, canonical_url, parse_item
from workers.stock_scanner.finetune_export import capture
from workers.stock_scanner import free_briefing
from workers.stock_scanner.free_briefing import ITEM_PROMPT, Article, ItemOutcome, article_window, item_brief, write_item
from workers.stock_scanner.free_daily_read import DEFAULT_APP_URL, DEFAULT_CHAIN, PASSES, needs_read, split_chain, write_outputs
from workers.stock_scanner.fun_facts import fact_for
from workers.stock_scanner.logger import get_logger
from workers.stock_scanner.open_model import Target, chain_from_env, parse_chain
from workers.stock_scanner.page_text import PageText, fetch_page, one_line
from workers.stock_scanner.run_score import page_chain, report, score_briefing
from workers.stock_scanner.universe import NASDAQ_TECH_UNIVERSE

LOGGER = get_logger("stock_scanner.free_evening_briefing")

JOB_NAME = "free_briefing"
READER_TIMEZONE = ZoneInfo("Australia/Sydney")
DEFAULT_MAX_PAGES = 14
DEFAULT_MAX_ITEMS = 6
DEFAULT_DEADLINE_SECONDS = 3000
# A feed item older than this is not news for an evening briefing; younger than FRESH_HOURS it is
# the news of the day.
MAX_AGE_HOURS = 7 * 24
FRESH_HOURS = 36
PER_SOURCE_CAP = 2
FEED_WORKERS = 8
# A hosted free tier that answers 429 is given this long before the next model is tried.
RATE_LIMIT_WAIT_SECONDS = 20.0
# The providers this job may ask: open-weight models on the runner or on a free allowance.
FREE_PROVIDERS = ("local", "groq", "cloudflare")
STATE_ENV = "FREE_BRIEFING_STATE"
STATE_FILE = "lyra-free-briefing-state.json"
STATE_VERSION = 1

# The guard's checks as the shadow summary names them: (the reason's label, what passing means).
# The labels are the first words of briefing_guard.check_item's and free_briefing.item_from_answer's
# reasons; a label not listed here still counts, under its own name.
SOURCE_CHECKS: tuple[tuple[str, str], ...] = (
    ("no source", "The item cites a source"),
    ("unseen source", "Every source it cites is a page the job opened"),
    ("source not opened", "Its source came back as readable text"),
    ("figure not in source", "Every figure is printed in its own source"),
    ("ticker not in source", "Its ticker is printed on the source page"),
    ("already covered", "No source was cited in a recent briefing"),
    ("instruction", "It repeats nothing a page says to a model"),
)
WORDING_CHECKS: tuple[tuple[str, str], ...] = (
    ("advice", "No advice"),
    ("prediction", "No price call"),
    ("listed without ticker", "A listed company carries its ticker"),
    ("private with ticker", "A private company carries no ticker"),
)
# Outcomes that are the model's or the guard's decision; anything else a page ended as is a failure
# to get an answer (no key, a rate limit, a timeout, unreadable JSON).
_DECIDED = ("kept", "removed", "skipped", "duplicate")

# Words in a title or blurb that place it on one of Lyra's themes. Plain words, lower case; a
# theme's own name in the feed's niches counts too. The point is ranking, not truth: the model
# and the guard decide what an item is about.
THEME_WORDS: dict[str, tuple[str, ...]] = {
    "agi-infrastructure": ("data centre", "data center", "hyperscaler", "gpu cluster", "ai model", "foundation model", "openai", "anthropic", "inference", "frontier model", "llm"),
    "semiconductors": ("chip", "semiconductor", "wafer", "foundry", "gpu", "tsmc", "lithography", "fab ", "memory maker", "hbm"),
    "power-grid": ("grid", "transformer", "transmission line", "utility", "power plant", "electricity demand", "substation", "gigawatt"),
    "nuclear-uranium": ("nuclear", "uranium", "reactor", "smr", "enrichment", "fuel cycle"),
    "fusion-energy": ("fusion", "tokamak", "plasma", "stellarator"),
    "critical-minerals": ("lithium", "rare earth", "critical mineral", "gallium", "graphite", "cobalt", "niobium", "antimony", "tungsten"),
    "robotics-automation": ("robot", "humanoid", "automation", "autonomous", "warehouse robot"),
    "quantum-computing": ("quantum", "qubit"),
    "space-economy": ("satellite", "orbit", "spacex", "rocket", "lunar", "launch vehicle", "constellation"),
    "defence-drones": ("drone", "defence", "defense", "missile", "pentagon", "army", "navy", "air force", "counter-uas", "munition"),
    "cybersecurity": ("ransomware", "breach", "vulnerability", "cyber", "zero-day", "malware", "hack", "cve-"),
}


@dataclass(frozen=True)
class Candidate:
    """One feed entry worth opening, and why."""

    item: ScoutItem
    source: ScoutSource
    score: float
    reasons: tuple[str, ...]

    @property
    def url(self) -> str:
        return self.item.url or ""


@dataclass(frozen=True)
class Written:
    """One item the guard let through, with the text the model was shown - the app checks against it."""

    item: BriefingItem
    grounding: str
    writer: Target | None


@dataclass
class Tally:
    """What the run did, as counts - the only thing the log and the published record carry."""

    feeds: int = 0
    feeds_failed: int = 0
    entries: int = 0
    candidates: int = 0
    opened: int = 0
    not_opened: int = 0
    outcomes: Counter[str] = field(default_factory=Counter)
    reasons: Counter[str] = field(default_factory=Counter)
    writers: Counter[str] = field(default_factory=Counter)  # provider:model -> pages it answered
    deferred: int = 0  # pages the hosted pass set aside for Lyra's own model
    chain: Counter[tuple[str, str]] = field(default_factory=Counter)  # (chain outcome, provider:model) -> pages

    @property
    def removed(self) -> int:
        return self.outcomes.get("removed", 0)

    @property
    def kept(self) -> int:
        return self.outcomes.get("kept", 0)

    @property
    def judged(self) -> int:
        """Items a model wrote that the guard then judged."""
        return self.kept + self.removed


def free_only(targets: list[Target]) -> tuple[list[Target], int]:
    """The chain without any target outside FREE_PROVIDERS, and how many were left out."""
    kept = [target for target in targets if target.provider.name in FREE_PROVIDERS]
    return kept, len(targets) - len(kept)


def reader_today(now: datetime | None = None) -> date:
    """The briefing's date: the reader's day in Sydney."""
    return (now or datetime.now(timezone.utc)).astimezone(READER_TIMEZONE).date()


def open_feeds(sources: list[ScoutSource] | None = None) -> list[ScoutSource]:
    """The open RSS feeds in the registry - no key, nothing gated."""
    return [source for source in (sources if sources is not None else load_sources()) if source.kind == "rss" and source.access == "open"]


def _quietly(fetch: Callable[[ScoutSource], list[ScoutItem]]) -> Callable[[ScoutSource], list[ScoutItem]]:
    """The scout's fetcher logs a dead feed with its error, which can carry the feed's URL. This job's
    log is public and carries counts only, so a failure here is counted, never printed."""

    def run(source: ScoutSource) -> list[ScoutItem]:
        try:
            return fetch(source)
        except Exception:  # noqa: BLE001 - one dead feed must not stop the evening
            return []

    return run


def fetch_feeds(sources: list[ScoutSource], *, fetch: Callable[[ScoutSource], list[ScoutItem]] = fetch_rss, tally: Tally | None = None) -> list[tuple[ScoutSource, ScoutItem]]:
    """Every entry of every feed, a few feeds at a time. A dead feed contributes nothing."""
    entries: list[tuple[ScoutSource, ScoutItem]] = []
    scout_logger = logging.getLogger("workers.scout.providers")
    previous = scout_logger.level
    scout_logger.setLevel(logging.CRITICAL)
    try:
        with ThreadPoolExecutor(max_workers=FEED_WORKERS) as pool:
            results = list(pool.map(_quietly(fetch), sources))
    finally:
        scout_logger.setLevel(previous)
    for source, items in zip(sources, results):
        if tally is not None:
            tally.feeds += 1
            tally.feeds_failed += 0 if items else 1
            tally.entries += len(items)
        entries.extend((source, item) for item in items)
    return entries


def _universe_terms() -> list[tuple[str, re.Pattern[str]]]:
    terms: list[tuple[str, re.Pattern[str]]] = []
    for ticker in NASDAQ_TECH_UNIVERSE:
        terms.append((ticker.symbol, re.compile(rf"\b{re.escape(ticker.symbol)}\b")))
        name = ticker.company_name.lower()
        for suffix in (" class a", " class c", " holdings", " holding", " technologies", " technology", " inc", " group"):
            if name.endswith(suffix):
                name = name[: -len(suffix)]
        if len(name) >= 4:
            terms.append((ticker.symbol, re.compile(rf"\b{re.escape(name)}\b", re.IGNORECASE)))
    return terms


_UNIVERSE_TERMS = _universe_terms()


def universe_mentions(text: str) -> set[str]:
    """Scanned symbols a title or blurb names - by symbol in capitals, or by company name."""
    return {symbol for symbol, pattern in _UNIVERSE_TERMS if pattern.search(text)}


def theme_mentions(text: str) -> set[str]:
    lowered = text.lower()
    return {theme for theme, words in THEME_WORDS.items() if any(word in lowered for word in words)}


_EPOCH = datetime(1970, 1, 1, tzinfo=timezone.utc)


def published_utc(item: ScoutItem) -> datetime | None:
    """The entry's date in UTC. Feeds write dates with and without an offset (RSS "-0000", ISO
    without a zone); one without is read as UTC, so every date compares with every other."""
    when = item.published_at
    if when is None:
        return None
    return when.astimezone(timezone.utc) if when.tzinfo else when.replace(tzinfo=timezone.utc)


def score_entry(source: ScoutSource, item: ScoutItem, *, now: datetime) -> tuple[float, tuple[str, ...]] | None:
    """How worth opening one entry is, and why - None when it is not news for tonight."""
    if not item.url or not item.url.startswith(("http://", "https://")):
        return None
    reasons: list[str] = []
    score = 0.0
    published = published_utc(item)
    if published is not None:
        age = now - published
        if age > timedelta(hours=MAX_AGE_HOURS):
            return None
        if age <= timedelta(hours=FRESH_HOURS):
            score += 3
            reasons.append("fresh")
        else:
            score += 1
            reasons.append("recent")
    text = f"{item.title} {item.summary}"
    niches = {niche for niche in source.niches if niche in THEMES}
    if niches:
        score += 1
        reasons.append("specialist")
    themes = theme_mentions(text)
    if themes:
        score += 2
        reasons.append("theme")
    if universe_mentions(text):
        score += 3
        reasons.append("universe")
    return score, tuple(reasons)


def story_keys(urls: set[str] | tuple[str, ...] | list[str]) -> set[str]:
    """URLs in the one spelling the guard compares (canonical_url): full URLs are canonicalised,
    ones already canonical are kept as they are."""
    keys = {canonical_url(url) if url.startswith(("http://", "https://")) else url for url in urls if url}
    keys.discard("")
    return keys


def rank_candidates(entries: list[tuple[ScoutSource, ScoutItem]], *, now: datetime, covered: set[str], max_pages: int, per_source: int = PER_SOURCE_CAP) -> list[Candidate]:
    """The pages to open, best first: scored, one per story, none a recent briefing cited, at most
    `per_source` from one feed so one busy outlet cannot fill the evening."""
    scored: list[Candidate] = []
    for source, item in entries:
        result = score_entry(source, item, now=now)
        if result is None:
            continue
        score, reasons = result
        scored.append(Candidate(item, source, score, reasons))
    scored.sort(key=lambda candidate: (candidate.score, published_utc(candidate.item) or _EPOCH), reverse=True)
    chosen: list[Candidate] = []
    seen: set[str] = set()
    cited = story_keys(covered)
    per_source_count: Counter[str] = Counter()
    for candidate in scored:
        key = canonical_url(candidate.url)
        if not key or key in seen or key in cited:
            continue
        if per_source_count[candidate.source.id] >= per_source:
            continue
        seen.add(key)
        per_source_count[candidate.source.id] += 1
        chosen.append(candidate)
        if len(chosen) >= max_pages:
            break
    return chosen


@dataclass(frozen=True)
class SetAside:
    """A page no hosted writer answered, kept for Lyra's own model: the page, the stories that came
    before it (the repeat check it would have had), and why the hosted writers failed."""

    article: Article
    covered: tuple[str, ...]
    reason: str
    last: str = ""  # provider:model the hosted pass tried last on it


def article_from_page(candidate: Candidate, page: PageText) -> Article:
    return Article(candidate.url, page.final_url, page.title or one_line(candidate.item.title), article_window(page.text), candidate.source.name)


def write_items(
    candidates: list[Candidate],
    chain: list[Target],
    *,
    covered: set[str],
    universe: list[str],
    max_items: int,
    deadline: float,
    tally: Tally,
    get_page: Callable[[str], PageText | None] = fetch_page,
    write: Callable[..., tuple[ItemOutcome, list[tuple[str, str]]]] = write_item,
    clock: Callable[[], float] = time.monotonic,
    set_aside: list[SetAside] | None = None,
    keep: Callable[[Article, ItemOutcome], None] | None = None,
) -> list[Written]:
    """Open pages in rank order and ask the chain for an item from each, until the briefing has
    `max_items` or the deadline passes. Every outcome is counted; nothing else is kept. Given a
    `set_aside` list (the hosted pass), a page no writer answered goes on it instead of counting."""
    written: list[Written] = []
    seen_stories = story_keys(covered)
    for candidate in candidates:
        if len(written) >= max_items or clock() >= deadline:
            break
        page = get_page(candidate.url)
        if page is None:
            tally.not_opened += 1
            continue
        tally.opened += 1
        story = canonical_url(page.final_url)
        if story and story in seen_stories:
            tally.outcomes["duplicate"] += 1
            continue
        article = article_from_page(candidate, page)
        covered_before = set(seen_stories)
        outcome, tried = write(article, chain, covered=covered_before, universe=universe, rate_limit_wait=RATE_LIMIT_WAIT_SECONDS)
        for spec, reason in tried:
            LOGGER.info("writer %s: %s", spec, reason)
        if set_aside is not None and outcome.outcome not in _DECIDED:
            set_aside.append(SetAside(article, tuple(sorted(covered_before)), outcome.outcome, tried[-1][0] if tried else ""))
            tally.deferred += 1
            if story:
                seen_stories.add(story)
            continue
        tally.outcomes[outcome.outcome] += 1
        tally.chain.update(page_chain(outcome.outcome, tried))
        for category in outcome.categories:
            tally.reasons[category] += 1
        if outcome.completion is not None and outcome.completion.ok:
            tally.writers[outcome.completion.target.spec] += 1
        if story:
            seen_stories.add(story)
        if outcome.item is not None:
            written.append(Written(outcome.item, article.shown, outcome.completion.target if outcome.completion else None))
            if keep is not None:
                keep(article, outcome)
    return written


def write_set_aside(
    pages: list[SetAside],
    chain: list[Target],
    *,
    written: list[Written],
    universe: list[str],
    max_items: int,
    deadline: float,
    tally: Tally,
    write: Callable[..., tuple[ItemOutcome, list[tuple[str, str]]]] = write_item,
    clock: Callable[[], float] = time.monotonic,
    keep: Callable[[Article, ItemOutcome], None] | None = None,
) -> None:
    """Lyra's own model on the pages the hosted pass set aside, in rank order, adding to `written`
    until the briefing is full or the deadline passes. A page left for want of time is counted."""
    for index, page in enumerate(pages):
        if len(written) >= max_items or clock() >= deadline:
            tally.outcomes["not_reached"] += len(pages) - index
            for left in pages[index:]:
                tally.chain.update(page_chain(left.reason, [(left.last, left.reason)] if left.last else []))
            return
        outcome, tried = write(page.article, chain, covered=set(page.covered), universe=universe, rate_limit_wait=RATE_LIMIT_WAIT_SECONDS)
        for spec, reason in tried:
            LOGGER.info("writer %s: %s", spec, reason)
        tally.outcomes[outcome.outcome] += 1
        # The hosted writers failed this page before Lyra's own model got it.
        tally.chain.update(page_chain(outcome.outcome, tried, after_failure=True))
        for category in outcome.categories:
            tally.reasons[category] += 1
        if outcome.completion is not None and outcome.completion.ok:
            tally.writers[outcome.completion.target.spec] += 1
        if outcome.item is not None:
            written.append(Written(outcome.item, page.article.shown, outcome.completion.target if outcome.completion else None))
            if keep is not None:
                keep(page.article, outcome)


def state_path() -> str:
    return os.environ.get(STATE_ENV, "").strip() or os.path.join(os.environ.get("RUNNER_TEMP") or tempfile.gettempdir(), STATE_FILE)


def save_state(path: str, *, day: date, started_at: float, written: list[Written], pages: list[SetAside], tally: Tally, recent_note: str) -> None:
    """What the hosted pass leaves for the local one. Page text is in it, so it stays on the runner
    and is never logged."""
    state = {
        "v": STATE_VERSION,
        "day": day.isoformat(),
        "started_at": started_at,
        "recent_note": recent_note,
        "written": [{"item": entry.item.to_dict(), "grounding": entry.grounding, "writer": entry.writer.spec if entry.writer else None} for entry in written],
        "set_aside": [
            {
                "article": {"url": page.article.url, "final_url": page.article.final_url, "title": page.article.title, "text": page.article.text, "source": page.article.source},
                "covered": list(page.covered),
                "reason": page.reason,
                "last": page.last,
            }
            for page in pages
        ],
        "tally": {
            "feeds": tally.feeds, "feeds_failed": tally.feeds_failed, "entries": tally.entries, "candidates": tally.candidates,
            "opened": tally.opened, "not_opened": tally.not_opened, "deferred": tally.deferred,
            "outcomes": dict(tally.outcomes), "reasons": dict(tally.reasons), "writers": dict(tally.writers),
            "chain": [[outcome, spec, n] for (outcome, spec), n in sorted(tally.chain.items())],
        },
    }
    with open(path, "w", encoding="utf-8") as handle:
        json.dump(state, handle, ensure_ascii=False)


@dataclass
class State:
    day: date
    started_at: float
    recent_note: str
    written: list[Written]
    pages: list[SetAside]
    tally: Tally


def load_state(path: str) -> State | None:
    """The hosted pass's file, or None when there is none or it is not one this code wrote."""
    try:
        with open(path, encoding="utf-8") as handle:
            raw = json.load(handle)
        if raw.get("v") != STATE_VERSION:
            return None
        written = []
        for entry in raw["written"]:
            item = parse_item(entry["item"])
            if item is None:
                return None
            writer = parse_chain(entry["writer"])[0] if entry.get("writer") else None
            written.append(Written(item, entry["grounding"], writer))
        pages = [SetAside(Article(**page["article"]), tuple(page["covered"]), page["reason"], str(page.get("last") or "")) for page in raw["set_aside"]]
        counts = raw["tally"]
        tally = Tally(
            feeds=counts["feeds"], feeds_failed=counts["feeds_failed"], entries=counts["entries"], candidates=counts["candidates"],
            opened=counts["opened"], not_opened=counts["not_opened"], deferred=counts["deferred"],
            outcomes=Counter(counts["outcomes"]), reasons=Counter(counts["reasons"]), writers=Counter(counts["writers"]),
            chain=Counter({(str(outcome), str(spec)): int(n) for outcome, spec, n in counts.get("chain", [])}),
        )
        return State(date.fromisoformat(raw["day"]), float(raw["started_at"]), str(raw["recent_note"]), written, pages, tally)
    except (OSError, ValueError, KeyError, TypeError, IndexError):
        return None


def capture_item(article: Article, outcome: ItemOutcome, *, universe: list[str], day: date, mode: str) -> bool:
    """An item the guard kept, as one training example for a tuned free writer (finetune_export.py):
    the page as the model was shown it and the JSON the model wrote. Taken as it is written, because
    only then is the model's own answer at hand; the app's own check may still drop the item, which
    the export's filters and a reader's review are there for. Nothing is written unless
    FINETUNE_CAPTURE_PATH is set; never raises."""
    completion = outcome.completion
    if outcome.outcome != "kept" or completion is None or not completion.ok:
        return False
    return capture(
        job=free_briefing.JOB_NAME,
        prompt_version=free_briefing.PROMPT_VERSION,
        day=day.isoformat(),
        provider=completion.target.provider.name,
        model=completion.target.model,
        system=ITEM_PROMPT,
        user=item_brief(article, universe),
        answer=completion.text,
        guard_passed=True,
        guard_removed=0,
        mode=mode,
    )


def main_writer(written: list[Written]) -> dict[str, str] | None:
    """The model that wrote most of the items - the one the page names."""
    targets = [entry.writer for entry in written if entry.writer is not None]
    if not targets:
        return None
    spec, _count = Counter(target.spec for target in targets).most_common(1)[0]
    target = next(target for target in targets if target.spec == spec)
    return {"provider": target.provider.name, "model": target.model}


def compose_briefing(day: date, written: list[Written], tally: Tally, *, rehearsal: bool, replace: bool) -> dict[str, Any]:
    """Everything the app is sent for one evening. Each item carries the text the model was shown
    (`grounding`) so the app can run its own check; the app does not store it."""
    fact = fact_for(day)
    return {
        "kind": "briefing",
        "date": day.isoformat(),
        "items": [{**entry.item.to_dict(), "grounding": entry.grounding} for entry in written],
        "writer": main_writer(written),
        "removed": tally.removed,
        "pagesOpened": tally.opened,
        "candidates": tally.candidates,
        "feeds": tally.feeds - tally.feeds_failed,
        "funFact": {"id": fact.id, "text": fact.text, "source": fact.source, "url": fact.url} if fact else None,
        "rehearsal": rehearsal,
        "replace": replace,
    }


def _percent(part: int, whole: int) -> str:
    return f"{round(100 * part / whole)}%" if whole else "-"


def _check_rows(checks: tuple[tuple[str, str], ...], tally: Tally) -> list[str]:
    rows = ["| Check | Passed | Failed |", "|---|---|---|"]
    for label, meaning in checks:
        failed = tally.reasons.get(label, 0)
        rows.append(f"| {meaning} | {tally.judged - failed} | {failed} |")
    return rows


def shadow_summary(day: date, tally: Tally, *, recent_note: str, chain: list[Target], left_out: int, seconds: float) -> str:
    """What a shadow run found, for the Actions summary. Counts, check names, model names and
    reason words only: no item, headline, page, URL or figure - this repository's summaries are as
    public as its logs."""
    named = {label for label, _ in SOURCE_CHECKS + WORDING_CHECKS}
    other_checks = tuple((label, label) for label in sorted(tally.reasons) if label not in named)
    failures = {outcome: count for outcome, count in sorted(tally.outcomes.items()) if outcome not in _DECIDED and count}
    if tally.judged:
        rate = f"**Guard pass rate: {_percent(tally.kept, tally.judged)}** ({tally.kept} of the {tally.judged} items a model wrote)"
    else:
        rate = "**Guard pass rate: no item reached the guard tonight**"
    lines = [
        f"## Free briefing shadow run - {day.isoformat()} (Sydney date)",
        "",
        "Nothing was published and nothing was sent. The app's own second check did not run, so a live run could keep fewer items than this.",
        "",
        rate,
        "",
        "| Stage | Count |",
        "|---|---|",
        f"| Feeds read | {tally.feeds} ({tally.feeds_failed} gave nothing) |",
        f"| Feed entries | {tally.entries} |",
        f"| Pages chosen to open | {tally.candidates} |",
        f"| Pages opened as text | {tally.opened} |",
        f"| Pages that would not open (paywall, script-only) | {tally.not_opened} |",
        f"| Same story reached twice | {tally.outcomes.get('duplicate', 0)} |",
        f"| Pages a model skipped as not an item | {tally.outcomes.get('skipped', 0)} |",
        f"| Items a model wrote | {tally.judged} |",
        f"| Kept by the guard | {tally.kept} |",
        f"| Removed by the guard | {tally.removed} |",
        f"| Pages with no answer from any model | {sum(failures.values())}{' (' + ', '.join(f'{k} {v}' for k, v in failures.items()) + ')' if failures else ''} |",
        "",
        "### Source checks",
        "",
        "Each item the guard judged, against each check. One item can fail more than one.",
        "",
        *_check_rows(SOURCE_CHECKS, tally),
        "",
        "### Wording checks",
        "",
        *_check_rows(WORDING_CHECKS, tally),
    ]
    if other_checks:
        lines += ["", "### Other checks", "", *_check_rows(other_checks, tally)]
    lines += ["", "### Writers", "", "| Model | Pages it answered |", "|---|---|"]
    lines += [f"| `{spec}` | {count} |" for spec, count in tally.writers.most_common()] or ["| (none) | 0 |"]
    lines += [
        "",
        f"Chain: {', '.join(f'`{target.spec}`' for target in chain)}"
        + (f" ({left_out} entr{'y' if left_out == 1 else 'ies'} left out: not a free provider)" if left_out else ""),
        "",
        f"Recent briefings from the app: {recent_note}.",
        "",
        f"Run time: {seconds:.0f}s.",
    ]
    return "\n".join(lines) + "\n"


def write_summary(text: str, path: str | None) -> None:
    """Append to the Actions summary ($GITHUB_STEP_SUMMARY); nothing outside Actions."""
    if not path:
        return
    with open(path, "a", encoding="utf-8") as handle:
        handle.write(text)


def _int_env(name: str, default: int) -> int:
    try:
        return max(1, int(os.environ.get(name, "") or default))
    except ValueError:
        return default


def main(
    *,
    now: datetime | None = None,
    recent: Callable[[str, str], RecentBriefings] = fetch_briefing_recent,
    feeds: Callable[[], list[ScoutSource]] = open_feeds,
    fetch_feed: Callable[[ScoutSource], list[ScoutItem]] = fetch_rss,
    get_page: Callable[[str], PageText | None] = fetch_page,
    write: Callable[..., tuple[ItemOutcome, list[tuple[str, str]]]] = write_item,
    publish_fn: Callable[[str, str, dict[str, Any]], dict[str, Any]] = publish,
    clock: Callable[[], float] = time.monotonic,
) -> int:
    started = clock()
    wall_started = time.time()
    base_url = os.environ.get("LYRA_APP_URL", "").strip() or DEFAULT_APP_URL
    secret = os.environ.get("UPDATES_PUBLISH_SECRET", "").strip()
    shadow = os.environ.get("FREE_BRIEFING_SHADOW") == "1"
    rehearsal = not shadow and os.environ.get("FREE_BRIEFING_REHEARSAL") == "1"
    replace = not shadow and os.environ.get("FREE_BRIEFING_REPLACE") == "1"
    check_only = os.environ.get("FREE_BRIEFING_CHECK") == "1"
    max_pages = _int_env("FREE_BRIEFING_MAX_PAGES", DEFAULT_MAX_PAGES)
    max_items = _int_env("FREE_BRIEFING_MAX_ITEMS", DEFAULT_MAX_ITEMS)
    deadline_seconds = _int_env("FREE_BRIEFING_DEADLINE_SECONDS", DEFAULT_DEADLINE_SECONDS)
    deadline = started + deadline_seconds
    run_pass = os.environ.get("FREE_BRIEFING_PASS", "").strip()
    if run_pass and run_pass not in PASSES:
        LOGGER.error("FREE_BRIEFING_PASS must be one of %s, or unset", ", ".join(PASSES))
        return 2
    if not secret and not shadow:
        LOGGER.error("UPDATES_PUBLISH_SECRET is not set - nothing can be published")
        return 2

    moment = now or datetime.now(timezone.utc)
    today = reader_today(moment)
    if shadow and check_only:
        # A shadow writes whatever the app holds for the date, so there is nothing to ask.
        write_outputs({"needed": "true", "date": today.isoformat()}, os.environ.get("GITHUB_OUTPUT"))
        LOGGER.info("check only: shadow run for %s - a briefing is written, nothing is published", today.isoformat())
        return 0
    try:
        held = recent(base_url, today.isoformat())
        recent_note = f"read, {len(held.covered)} recent sources left out by the repeat check"
    except AppError as exc:
        if not shadow:
            LOGGER.error("the app did not say what it holds: %s (status %s)", exc.reason, exc.status)
            return 1
        LOGGER.warning("shadow: the app did not say what it holds (%s, status %s) - the repeat check runs with no recent sources", exc.reason, exc.status)
        held = RecentBriefings(published=False, covered=(), headlines=(), latest=None)
        recent_note = f"not read ({exc.reason}, status {exc.status}), so the repeat check ran with no recent sources"
    needed = shadow or needs_read(held.published, rehearsal=rehearsal, replace=replace)
    LOGGER.info("briefing for %s: published already=%s, %d recent sources to avoid", today.isoformat(), held.published, len(held.covered))
    if check_only:
        write_outputs({"needed": "true" if needed else "false", "date": today.isoformat()}, os.environ.get("GITHUB_OUTPUT"))
        LOGGER.info("check only: a briefing is %s for %s", "needed" if needed else "not needed", today.isoformat())
        return 0
    if not needed:
        LOGGER.info("tonight's briefing is already published - nothing to do")
        return 0

    chain, left_out = free_only(chain_from_env())
    if left_out:
        LOGGER.warning("open model chain: %d entries left out - this job asks free providers only (%s)", left_out, ", ".join(FREE_PROVIDERS))
    chain = chain or parse_chain(DEFAULT_CHAIN)
    hosted_chain, local_chain = split_chain(chain)
    universe = sorted(ticker.symbol for ticker in NASDAQ_TECH_UNIVERSE)
    capture_mode = "shadow" if shadow else "rehearsal" if rehearsal else "production"

    def keep(article: Article, outcome: ItemOutcome) -> None:
        capture_item(article, outcome, universe=universe, day=today, mode=capture_mode)

    state = load_state(state_path()) if run_pass == "local" else None
    if state is not None and state.day != today:
        LOGGER.warning("the set-aside file is for another evening - ignored")
        state = None

    if state is not None:
        # The hosted pass's evening, finished on Lyra's own model: its items stand, and only the
        # pages no hosted writer answered are asked, within what is left of the run's deadline.
        today, recent_note, tally, written = state.day, state.recent_note, state.tally, state.written
        remaining = max(0.0, deadline_seconds - (time.time() - state.started_at))
        LOGGER.info("local pass: %d items from the hosted pass, %d pages set aside, %.0fs of the deadline left", len(written), len(state.pages), remaining)
        write_set_aside(state.pages, local_chain, written=written, universe=universe, max_items=max_items, deadline=clock() + remaining, tally=tally, write=write, clock=clock, keep=keep)
    else:
        if run_pass == "local":
            LOGGER.info("local pass with no file from a hosted pass - the whole evening is written on Lyra's own model")
        asked = hosted_chain if run_pass == "hosted" else local_chain if run_pass == "local" else chain
        if run_pass == "hosted" and not asked and local_chain:
            LOGGER.info("no hosted writer in the chain - Lyra's own model writes tonight's briefing")
            write_outputs({"local_needed": "true"}, os.environ.get("GITHUB_OUTPUT"))
            return 0

        covered = story_keys(held.covered)
        tally = Tally()
        entries = fetch_feeds(feeds(), fetch=fetch_feed, tally=tally)
        candidates = rank_candidates(entries, now=moment, covered=covered, max_pages=max_pages)
        tally.candidates = len(candidates)
        LOGGER.info("%d feeds read (%d gave nothing), %d entries, %d pages chosen", tally.feeds, tally.feeds_failed, tally.entries, tally.candidates)
        if not candidates and not shadow:
            LOGGER.error("no page worth opening tonight - no briefing")
            return 1

        pages: list[SetAside] | None = [] if run_pass == "hosted" else None
        written = write_items(candidates, asked, covered=covered, universe=universe, max_items=max_items, deadline=deadline, tally=tally, get_page=get_page, write=write, clock=clock, set_aside=pages, keep=keep)
        if run_pass == "hosted":
            local_needed = bool(pages) and bool(local_chain) and len(written) < max_items
            if local_needed:
                try:
                    save_state(state_path(), day=today, started_at=wall_started, written=written, pages=pages or [], tally=tally, recent_note=recent_note)
                except OSError as exc:
                    LOGGER.warning("the set-aside pages could not be kept for Lyra's own model (%s) - publishing what the hosted writers wrote", type(exc).__name__)
                    local_needed = False
            write_outputs({"local_needed": "true" if local_needed else "false"}, os.environ.get("GITHUB_OUTPUT"))
            if local_needed:
                LOGGER.info("%d items written, %d pages no hosted writer answered set aside for Lyra's own model - nothing published yet", len(written), len(pages or []))
                return 0
            for page in pages or []:
                # Nobody left to ask: the page ends as the hosted writers left it.
                tally.outcomes[page.reason] += 1
                tally.chain.update(page_chain(page.reason, [(page.last, page.reason)] if page.last else []))
    LOGGER.info(
        "%d pages opened (%d would not open), outcomes %s, guard reasons %s, %d items written, %.0fs so far",
        tally.opened,
        tally.not_opened,
        dict(tally.outcomes),
        dict(tally.reasons),
        len(written),
        clock() - started,
    )
    if shadow:
        # The evidence, and the end of a shadow: the publish route is never called. A night that
        # wrote nothing is a result to read, not a failure to page anyone about.
        summary = shadow_summary(today, tally, recent_note=recent_note, chain=chain, left_out=left_out, seconds=clock() - started)
        write_summary(summary, os.environ.get("GITHUB_STEP_SUMMARY"))
        report(score_briefing([entry.item for entry in written], tally.outcomes, tally.writers, tally.chain), logger=LOGGER, summary_path=os.environ.get("GITHUB_STEP_SUMMARY"))
        LOGGER.info(
            "shadow for %s: judged=%d kept=%d removed=%d skipped=%d opened=%d - nothing published, nothing sent",
            today.isoformat(),
            tally.judged,
            tally.kept,
            tally.removed,
            tally.outcomes.get("skipped", 0),
            tally.opened,
        )
        return 0
    if not written:
        LOGGER.error("no source page produced a checked briefing item - no briefing was published")
        return 1

    body = compose_briefing(today, written, tally, rehearsal=rehearsal, replace=replace)
    try:
        answer = publish_fn(base_url, secret, body)
    except AppError as exc:
        LOGGER.error("the app refused the briefing: %s (status %s)", exc.reason, exc.status)
        return 1
    LOGGER.info(
        "%s for %s: %s items sent, %s kept by the app, %s dropped by its check, stored=%s, %.0fs in all",
        "rehearsed" if rehearsal else "published",
        answer.get("date"),
        len(written),
        answer.get("items"),
        answer.get("dropped"),
        answer.get("stored"),
        clock() - started,
    )
    if answer.get("stored") is not True and answer.get("already") is not True:
        LOGGER.error("the app kept no checked briefing items - no briefing was stored")
        return 1
    report(score_briefing([entry.item for entry in written], tally.outcomes, tally.writers, tally.chain), logger=LOGGER, summary_path=os.environ.get("GITHUB_STEP_SUMMARY"))
    return 0


if __name__ == "__main__":
    sys.exit(main())
