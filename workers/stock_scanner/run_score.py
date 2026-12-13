"""What each real run of a free writer scored, reported the same way for the read and the briefing.

The bake-off and free_evals.py score models on fixed fixtures, on the day someone runs them. The
founder asked on 2026-12-13 for the checks to run "continuously ... on the app - to keep the scores
high". So every real run of the market read (free_daily_read.py) and the evening briefing
(free_evening_briefing.py) is scored as it is written, on what a reader would see:

  * the read - was there prose, how many sentences the guard kept and cut, and its zest;
  * the briefing - items kept, items the guard removed, pages the model judged not worth an item,
    and the mean zest of the kept items;
  * which writer did the work, and what each model in the chain did on the way.

The score goes to the log and to the job summary as counts and labels only: this repository's
Actions logs are public, so no read, item, figure or URL is ever written here. This is the one seam
where a run's score leaves the writer, so telemetry and tracing hook in here, not at each writer.

The chain outcomes only the caller knows go to the daily usage rollup (ai_usage.py) from here too:
  * `fell_next` on the model that answered after an earlier one failed (for a read or a page Lyra's
    own model wrote after the hosted writers could not, that includes the pass before);
  * `guard_cut` on the model whose answer the guard blocked, cut sentences from, or removed;
  * `fell_figures` on the last model tried when none answered: the read went out as figures alone,
    or a briefing page got no item. A pass that hands over to Lyra's own model counts none, because
    the next pass may yet answer.

And the run's scores go on its Langfuse trace (the one every call of the run is on, ai_usage.py):
`zest` 0 to 1, and `guard_pass` - false when the guard cut, blocked or removed anything in this pass,
true when something reached a reader untouched, absent when no model answered at all.
"""
from __future__ import annotations

from collections import Counter
from dataclasses import dataclass
from statistics import mean
from typing import Any, Callable, Iterable

from workers.stock_scanner import ai_usage, langfuse_trace
from workers.stock_scanner.ai_read_guard import split_paragraphs, split_sentences
from workers.stock_scanner.free_evals import item_zest, read_zest
from workers.stock_scanner.open_model import parse_chain

# The page outcomes a model decided (free_briefing.item_from_answer); anything else means no model
# answered the page.
ANSWERED = ("kept", "removed", "skipped")


@dataclass(frozen=True)
class RunScore:
    job: str  # market_read | free_briefing
    writer: str | None  # provider:model that wrote it (most of it, for a briefing); None for none
    kept: int  # the read: sentences kept; the briefing: items kept
    cut: int  # the read: sentences the guard cut; the briefing: items the guard removed
    zest: int | None  # 0-100 on what a reader sees; None when nothing reached a reader
    skipped: int = 0  # the briefing: pages the model judged not worth an item
    reason: str = "ok"  # why there is nothing, in one public-safe word, when there is nothing
    tried: tuple[tuple[str, str], ...] = ()  # (provider:model, what it did), in chain order
    chain: tuple[tuple[str, str, int], ...] = ()  # (chain outcome, provider:model, how many), sorted

    @property
    def wrote(self) -> bool:
        return self.kept > 0


def _sentence_count(text: str) -> int:
    return sum(len(split_sentences(paragraph)) for paragraph in split_paragraphs(text or ""))


def _chain(events: Counter[tuple[str, str]]) -> tuple[tuple[str, str, int], ...]:
    return tuple(sorted((outcome, spec, n) for (outcome, spec), n in events.items() if n > 0))


def read_chain(narration: Any, tried: Iterable[tuple[str, str]], *, after_failure: bool = False, final: bool = True) -> Counter[tuple[str, str]]:
    """The chain outcomes of one read. `after_failure`: an earlier pass's writers already failed it.
    `final`: no later pass will try, so a read with no prose went out as figures alone."""
    tried = list(tried)
    events: Counter[tuple[str, str]] = Counter()
    for spec, reason in tried:
        if reason == "guard_blocked":
            events[("guard_cut", spec)] += 1
    text = narration.text if narration is not None else None
    if text and tried:
        writer = tried[-1][0]
        if narration.guard_removed:
            events[("guard_cut", writer)] += 1
        if len(tried) > 1 or after_failure:
            events[("fell_next", writer)] += 1
    elif tried and final:
        events[("fell_figures", tried[-1][0])] += 1
    return events


def page_chain(outcome: str, tried: Iterable[tuple[str, str]], *, after_failure: bool = False) -> Counter[tuple[str, str]]:
    """The chain outcomes of one briefing page, once no later pass will try it: the model that
    decided it (kept, skipped, removed) is the last one tried."""
    tried = list(tried)
    events: Counter[tuple[str, str]] = Counter()
    if not tried:
        return events
    last = tried[-1][0]
    if outcome in ANSWERED:
        if outcome == "removed":
            events[("guard_cut", last)] += 1
        if len(tried) > 1 or after_failure:
            events[("fell_next", last)] += 1
    else:
        events[("fell_figures", last)] += 1
    return events


def score_read(narration: Any, tried: Iterable[tuple[str, str]], *, after_failure: bool = False, final: bool = True) -> RunScore:
    """A market read as it went out. `narration` is free_read's Narration, or None for an empty chain."""
    tried = tuple(tried)
    chain = _chain(read_chain(narration, tried, after_failure=after_failure, final=final))
    text = narration.text if narration is not None else None
    if not text:
        reason = narration.reason if narration is not None else "no_model"
        return RunScore("market_read", None, 0, int(getattr(narration, "guard_removed", 0) or 0), None, reason=reason, tried=tried, chain=chain)
    return RunScore(
        "market_read",
        f"{narration.provider}:{narration.model}",
        _sentence_count(text),
        int(narration.guard_removed or 0),
        read_zest(text).score,
        tried=tried,
        chain=chain,
    )


def score_briefing(items: Iterable[Any], outcomes: Counter[str], writers: Counter[str], chain: Counter[tuple[str, str]] | None = None) -> RunScore:
    """An evening briefing as it went out: its kept items (BriefingItem), the tally of what every
    opened page became, how many pages each writer answered, and the pages' chain outcomes."""
    kept = list(items)
    zests = [item_zest(item.to_dict()).score for item in kept]
    writer = writers.most_common(1)[0][0] if writers else None
    return RunScore(
        "free_briefing",
        writer if kept else None,
        len(kept),
        outcomes.get("removed", 0),
        round(mean(zests)) if zests else None,
        skipped=outcomes.get("skipped", 0),
        reason="ok" if kept else "nothing_kept",
        tried=tuple(sorted(writers.items())),
        chain=_chain(chain or Counter()),
    )


def log_line(score: RunScore) -> str:
    """One line for the public log: counts and labels only."""
    unit = "sentences" if score.job == "market_read" else "items"
    parts = [
        f"score {score.job}:",
        f"writer={score.writer or 'none'}",
        f"{unit} kept={score.kept} cut={score.cut}",
        f"zest={score.zest if score.zest is not None else 'n/a'}",
    ]
    if score.job == "free_briefing":
        parts.append(f"skipped={score.skipped}")
    if not score.wrote:
        parts.append(f"reason={score.reason}")
    if score.chain:
        parts.append("chain=" + ",".join(f"{outcome}:{spec}:{n}" for outcome, spec, n in score.chain))
    return " ".join(parts)


def summary(score: RunScore) -> str:
    """The job summary's section for this run (markdown), counts and labels only."""
    unit = "Sentences" if score.job == "market_read" else "Items"
    title = "Market read" if score.job == "market_read" else "Evening briefing"
    rows = [
        f"### {title}: this run's score",
        "",
        "| Measure | Value |",
        "| --- | --- |",
        f"| Writer | `{score.writer}` |" if score.writer else f"| Writer | none ({score.reason}) |",
        f"| {unit} kept | {score.kept} |",
        f"| {unit} the guard cut | {score.cut} |",
    ]
    if score.job == "free_briefing":
        rows.append(f"| Pages judged not worth an item | {score.skipped} |")
    rows.append(f"| Zest (0-100) | {score.zest if score.zest is not None else 'n/a'} |")
    if score.tried:
        label = "Tried" if score.job == "market_read" else "Pages answered"
        rows.append(f"| {label} | {', '.join(f'`{spec}` {what}' for spec, what in score.tried)} |")
    if score.chain:
        rows.append(f"| Chain outcomes | {', '.join(f'{outcome} `{spec}` {n}' for outcome, spec, n in score.chain)} |")
    return "\n".join(rows) + "\n"


def count_chain(chain: Iterable[tuple[str, str, int]], *, count: Callable[..., None] | None = None) -> None:
    """The chain outcomes into the daily usage rollup (ai_usage.count, which records nothing outside
    a known job and never raises). Never raises."""
    count = count or ai_usage.count
    for outcome, spec, n in chain:
        try:
            targets = parse_chain(spec)
            if targets:
                count(outcome, targets[0], n=n)
        except Exception:  # noqa: BLE001 - telemetry must never break the job it watches
            continue


def trace_scores(score: RunScore) -> dict[str, Any]:
    """The run's scores for its Langfuse trace, by the names contracts/langfuse/score-configs.json allows."""
    scores: dict[str, Any] = {}
    if score.zest is not None:
        scores["zest"] = round(score.zest / 100, 2)
    if any(outcome == "guard_cut" for outcome, _spec, _n in score.chain):
        scores["guard_pass"] = False
    elif score.wrote:
        scores["guard_pass"] = True
    return scores


def score_run(score: RunScore, *, env: Any = None, argv: list[str] | None = None, send: Callable[..., Any] | None = None) -> None:
    """The run's scores onto its Langfuse trace, inside a known job only (ai_usage.component). Never raises."""
    try:
        name = ai_usage.component(env, argv)
        scores = trace_scores(score)
        if name is None or not scores:
            return
        (send or langfuse_trace.score_trace)(ai_usage.run_trace_id(name, env), scores)
    except Exception:  # noqa: BLE001 - tracing must never break the job it watches
        return


def report(score: RunScore, *, logger: Any, summary_path: str | None, count: Callable[..., None] | None = None) -> None:
    """Say the score: one log line, a section in the job summary when there is one, the chain
    outcomes into the usage rollup and the scores onto the run's trace. Never raises."""
    logger.info(log_line(score))
    count_chain(score.chain, count=count)
    score_run(score)
    if not summary_path:
        return
    try:
        with open(summary_path, "a", encoding="utf-8") as handle:
            handle.write(summary(score) + "\n")
    except OSError as exc:
        logger.warning("score: the job summary could not be written (%s)", type(exc).__name__)
