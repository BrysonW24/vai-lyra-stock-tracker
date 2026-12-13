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
"""
from __future__ import annotations

from collections import Counter
from dataclasses import dataclass
from statistics import mean
from typing import Any, Iterable

from workers.stock_scanner.ai_read_guard import split_paragraphs, split_sentences
from workers.stock_scanner.free_evals import item_zest, read_zest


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

    @property
    def wrote(self) -> bool:
        return self.kept > 0


def _sentence_count(text: str) -> int:
    return sum(len(split_sentences(paragraph)) for paragraph in split_paragraphs(text or ""))


def score_read(narration: Any, tried: Iterable[tuple[str, str]]) -> RunScore:
    """A market read as it went out. `narration` is free_read's Narration, or None for an empty chain."""
    tried = tuple(tried)
    text = narration.text if narration is not None else None
    if not text:
        reason = narration.reason if narration is not None else "no_model"
        return RunScore("market_read", None, 0, int(getattr(narration, "guard_removed", 0) or 0), None, reason=reason, tried=tried)
    return RunScore(
        "market_read",
        f"{narration.provider}:{narration.model}",
        _sentence_count(text),
        int(narration.guard_removed or 0),
        read_zest(text).score,
        tried=tried,
    )


def score_briefing(items: Iterable[Any], outcomes: Counter[str], writers: Counter[str]) -> RunScore:
    """An evening briefing as it went out: its kept items (BriefingItem), the tally of what every
    opened page became, and how many pages each writer answered."""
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
    return "\n".join(rows) + "\n"


def report(score: RunScore, *, logger: Any, summary_path: str | None) -> None:
    """Say the score: one log line, and a section in the job summary when there is one. Never raises."""
    logger.info(log_line(score))
    if not summary_path:
        return
    try:
        with open(summary_path, "a", encoding="utf-8") as handle:
            handle.write(summary(score) + "\n")
    except OSError as exc:
        logger.warning("score: the job summary could not be written (%s)", type(exc).__name__)
