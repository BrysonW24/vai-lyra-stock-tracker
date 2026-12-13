"""Is the free writing right, is it worth reading, and what did it cost in time? Scores for Lyra's
free writers.

    python -m workers.stock_scanner.free_evals run                     # the free chain on the fixtures
    python -m workers.stock_scanner.free_evals score bakeoff-*.json    # score saved bake-off results

The bake-off (model_bakeoff.py) puts a model through the production writing steps - the market
read and the briefing item, with their prompts, budgets and guards - on fixed fixtures, and keeps
what came back. This module turns that record into the scorecard the founder asked for on
2026-12-13 ("latency, tokens, accuracy, telemetry across all vectors"): one row per job and model.

  * LATENCY and TOKENS - seconds per answer and tokens in and out, as the server reported them.
  * ACCURACY - how often the work passed the guard (for an item: was kept or skipped as it should
    be), the share of figures that were right, and the share of sentences the guard had to cut.
    Recomputed here from the text and the fixture with the production guards, so a run saved
    before this module existed is scored exactly like a new one.
  * ZEST - is it worth reading? The founder's word. A read can pass every check and still be a
    list of figures nobody finishes. Seven parts, each 0 to 1, averaged to 0-100:
      names    - it names stocks (two or more tickers);
      numbers  - it quotes figures, about one a sentence that carry the point, not a string of them;
      why      - it says what moved the session (led by, dragged, lifted - from the facts);
      watch    - it points at the names on the board (a ticker beside a setup word);
      plain    - short sentences (eighteen words or fewer on average);
      lively   - verbs that move (jumped, slid, lagged, led; wins, cuts, raises, launches), one
                 every two sentences; the plain rose / fell / gained do not count - correct, and flat;
      clean    - no filler ("it is worth noting", "underscoring") and no stacked hedges.
    For a briefing item "why" is a real why-it-matters line and "watch" a real risks line.
    It is a proxy, deterministic and cheap, that catches the obvious failures: a read that recites,
    sprawls or hedges scores low. A person still reads the samples in the results file.

Zest is scored on what a reader would see: the read after the guard, the item as kept. A read the
guard blocked or an item it removed has no zest - its accuracy already says what went wrong.

Nothing here calls a model except `run`, which hands the fixtures to the bake-off. The scorecard
holds numbers and labels only, so it may go to the public Actions summary; the texts stay in the
results file (an artifact), as in the bake-off.
"""
from __future__ import annotations

import json
import os
import re
import sys
from dataclasses import dataclass, field
from pathlib import Path
from statistics import mean
from typing import Any

from workers.stock_scanner import model_bakeoff as bakeoff
from workers.stock_scanner.ai_read_guard import (
    _NOT_TICKERS,
    _TICKER_RE,
    figures_in,
    guard_ai_read,
    split_paragraphs,
    split_sentences,
)
from workers.stock_scanner.daily_read import build_facts, build_sheet
from workers.stock_scanner.free_briefing import Article, article_window, item_from_answer
from workers.stock_scanner.logger import get_logger
from workers.stock_scanner.open_model import Target, parse_chain, parse_json_object
from workers.stock_scanner.read_meaning import counted_digits

LOGGER = get_logger("stock_scanner.free_evals")

TARGETS_ENV = "FREE_EVAL_TARGETS"
RESULTS_ENV = "FREE_EVAL_RESULTS"
REPEATS_ENV = "FREE_EVAL_REPEATS"
TASKS_ENV = "FREE_EVAL_TASKS"
DEFAULT_RESULTS = "free-evals.json"
# The free chain as it is meant to run: the strongest free hosted writer first, Lyra's own copy of
# Gemma on the runner as the floor. Each is scored on its own, not as a chain.
DEFAULT_TARGETS = "groq:openai/gpt-oss-120b,local:gemma-4-e4b-qat"
# Providers that bill nothing. Anything else named in the targets is left out, never asked.
FREE_PROVIDERS = ("local", "groq", "cloudflare")

ZEST_PARTS = ("names", "numbers", "why", "watch", "plain", "lively", "clean")

# The guard's labels that mean a FIGURE was wrong (ai_read_guard.py and read_meaning.py). A ticker
# in the wrong group or a status given to the wrong name is wrong too, but not a wrong figure.
_FIGURE_PROBLEMS = frozenset(
    {
        "figure not in the facts for this subject",
        "direction contradicts the facts",
        "spelled-out figure",
        "count contradicts the facts",
    }
)
_ITEM_FIGURES_RE = re.compile(r"figure not in source: (\d+) figure")
_ITEM_TEXT_FIELDS = ("lead", "what_happened", "why_it_matters", "risks")

_WORD_RE = re.compile(r"[A-Za-z][A-Za-z'’-]*")
# What moved the session, in the facts' own terms: a group or a name that led, lifted or dragged.
_DRIVER_RE = re.compile(
    r"\b(?:led|leading|lead the|led by|driven by|drove|driving|dragg(?:ed|ing)|drag on|pull(?:ed|ing)|"
    r"lift(?:ed|ing)?|weigh(?:ed|ing)|push(?:ed|ing)|help(?:ed|ing)|thanks to|on the back of|because|"
    r"carri(?:ed)|carrying|behind the|accounted for)\b",
    re.IGNORECASE,
)
# Verbs that move - who did what, and how hard - in a market read and in company news. The plain ones (rose, fell, gained, lost, added) are
# left out on purpose: they are correct and flat, and a read made only of them is a table in prose.
_LIVELY_RE = re.compile(
    r"\b(?:surg(?:ed|es|ing)|jump(?:ed|s|ing)?|soar(?:ed|s|ing)?|rall(?:ied|ies|ying)|climb(?:ed|s|ing)?|"
    r"pop(?:ped|s|ping)?|rocket(?:ed|s|ing)?|leapt|leap(?:ed|s|ing)?|slid(?:e|es|ing)?|sank|sink(?:s|ing)?|"
    r"tumbl(?:ed|es|ing)|plung(?:ed|es|ing)|slump(?:ed|s|ing)?|skid(?:ded|s|ding)?|"
    r"lagg(?:ed|ing)|lags?|dragg(?:ed|ing)|drags?|led|lead(?:s|ing)?|stall(?:ed|s|ing)?|"
    r"snap(?:ped|s|ping)?|bounc(?:ed|es|ing)|rebound(?:ed|s|ing)?|fad(?:ed|es|ing)|firm(?:ed|s|ing)|"
    r"crack(?:ed|s|ing)?|shed(?:s|ding)?|swung|swing(?:s|ing)?|shrugg(?:ed|ing)|hammer(?:ed|ing)|"
    r"slip(?:ped|s|ping)?|sagg(?:ed|ing)|carri(?:ed|es)|carrying|buck(?:ed|ing)|outran|outpac(?:ed|ing)|"
    # A company's news moves too: wins, cuts, raises, launches, buys, lands, signs, slashes.
    r"wins?|won|winning|cut(?:s|ting)?|rais(?:es|ed|ing)|launch(?:es|ed|ing)?|buys?|bought|buying|"
    r"land(?:s|ed|ing)?|sign(?:s|ed|ing)?|unveil(?:s|ed|ing)?|slash(?:es|ed|ing)?|hik(?:es|ed|ing)|"
    r"boost(?:s|ed|ing)?|clinch(?:es|ed|ing)?|secur(?:es|ed|ing)|scrap(?:s|ped|ping)?|ax(?:es|ed|ing)|"
    r"pour(?:s|ed|ing)?|ship(?:s|ped|ping)?|bet(?:s|ting)?|strik(?:es|ing)|struck|expand(?:s|ed|ing)?)\b",
    re.IGNORECASE,
)
# A setup word beside a ticker: the read is pointing at a name on the board.
_SETUP_RE = re.compile(r"\b(?:setups?|strong|watch(?:list)?|turn(?:s|ed|ing)?|radar|firming|fading|invalidated|forming)\b", re.IGNORECASE)
# Words that fill space. Lower case; matched as phrases.
_FILLER = (
    "it is worth noting",
    "it's worth noting",
    "worth noting",
    "notably",
    "overall,",
    "the overall picture",
    "in summary",
    "in conclusion",
    "it is important",
    "it's important",
    "underscor",
    "highlighting",
    "landscape",
    "navigat",
    "a mix of",
    "in terms of",
    "a testament",
    "showcas",
    "delve",
    "robust",
    "amid ",
)
_HEDGES = frozenset({"may", "might", "could", "possibly", "potentially", "perhaps", "somewhat", "relatively", "arguably", "seemingly"})
_HEDGE_PHRASES = ("appears to", "seems to", "suggests that", "it is possible")
_GENERIC_WHY = ("this is significant", "this matters", "this is important", "this could impact", "this may impact")


@dataclass(frozen=True)
class Zest:
    score: int  # 0-100
    parts: dict[str, float] = field(default_factory=dict)


def _between(value: float, *, good: float, bad: float, floor: float = 0.0) -> float:
    """1 at `good` or better, `floor` at `bad` or worse, a straight line between."""
    if value <= good:
        return 1.0
    if value >= bad:
        return floor
    return 1.0 - (1.0 - floor) * (value - good) / (bad - good)


def _sentences(text: str) -> list[str]:
    return [sentence for paragraph in split_paragraphs(text or "") for sentence in split_sentences(paragraph)]


def _tickers(text: str) -> set[str]:
    return {token for token in _TICKER_RE.findall(text) if token not in _NOT_TICKERS}


def _style_parts(sentences: list[str]) -> dict[str, float]:
    """The parts every piece of writing shares: plain, lively, clean."""
    count = max(1, len(sentences))
    words = [word for sentence in sentences for word in _WORD_RE.findall(sentence)]
    joined = " ".join(sentences).lower()
    filler = sum(joined.count(phrase) for phrase in _FILLER)
    stacked = 0
    for sentence in sentences:
        lowered = sentence.lower()
        hedges = sum(1 for word in _WORD_RE.findall(lowered) if word in _HEDGES) + sum(lowered.count(phrase) for phrase in _HEDGE_PHRASES)
        stacked += hedges >= 2
    lively = len(_LIVELY_RE.findall(" ".join(sentences)))
    return {
        "plain": _between(len(words) / count, good=18, bad=30),
        "lively": min(1.0, 2 * lively / count),
        "clean": max(0.0, 1.0 - 0.25 * (filler + stacked)),
    }


def _numbers_part(sentences: list[str], *, none: float = 0.0) -> float:
    """Figures that carry the point: about one a sentence is right; one after another is a table.
    A sentence that strings four or more figures together is a list read aloud, and costs more."""
    counts = [len(figures_in(sentence)) for sentence in sentences]
    if not any(counts):
        return none
    spread = _between(sum(counts) / max(1, len(sentences)), good=1.0, bad=3.0, floor=0.2)
    lists = sum(1 for count in counts if count >= 4)
    return max(0.0, spread - 0.2 * lists)


def _score(parts: dict[str, float]) -> Zest:
    rounded = {name: round(parts[name], 2) for name in ZEST_PARTS}
    return Zest(round(100 * mean(parts[name] for name in ZEST_PARTS)), rounded)


def read_zest(text: str) -> Zest:
    """How worth reading a market read is - scored on the text a reader would see."""
    sentences = _sentences(text)
    if not sentences:
        return Zest(0, {name: 0.0 for name in ZEST_PARTS})
    drivers = sum(1 for sentence in sentences if _DRIVER_RE.search(sentence))
    parts = {
        "names": min(1.0, len(_tickers(text)) / 2),
        "numbers": _numbers_part(sentences),
        "why": min(1.0, drivers / 2),
        "watch": 1.0 if any(_SETUP_RE.search(sentence) and _tickers(sentence) for sentence in sentences) else 0.0,
        **_style_parts(sentences),
    }
    return _score(parts)


def item_zest(item: dict[str, Any]) -> Zest:
    """How worth reading a briefing item is. A page may print no figure at all, so an item without
    one is neither rewarded nor punished for it; a why or a risks line of a few generic words is."""
    text = " ".join(str(item.get(name) or "").strip() for name in _ITEM_TEXT_FIELDS).strip()
    sentences = _sentences(text)
    if not sentences:
        return Zest(0, {name: 0.0 for name in ZEST_PARTS})
    headline = str(item.get("headline") or "").strip()
    lead = str(item.get("lead") or "")
    first_word = headline.split()[0].lower() if headline else ""
    why = str(item.get("why_it_matters") or "").strip()
    risks = str(item.get("risks") or "").strip()
    parts = {
        "names": 1.0 if first_word and first_word in lead.lower() else (0.5 if headline else 0.0),
        "numbers": _numbers_part(sentences, none=0.5),
        "why": 1.0 if len(_WORD_RE.findall(why)) >= 6 and not any(phrase in why.lower() for phrase in _GENERIC_WHY) else 0.0,
        "watch": 1.0 if len(_WORD_RE.findall(risks)) >= 6 else 0.0,
        **_style_parts(sentences),
    }
    return _score(parts)


# --------------------------------------------------------------------------------------------
# Accuracy, recomputed from the text with the production guards.


@dataclass(frozen=True)
class ReadScore:
    passed: bool
    figures_written: int
    figures_wrong: int
    sentences_written: int
    sentences_cut: int
    zest: Zest | None  # None when the guard blocked the read: nothing reached a reader


def score_read(text: str, session: dict[str, Any]) -> ReadScore:
    """One read against the session it was written from, through the guard that ships."""
    facts = build_facts(session["rows"], bakeoff.THRESHOLDS, daily=True)
    if facts is None:
        return ReadScore(False, 0, 0, 0, 0, None)
    verdict = guard_ai_read(text, build_sheet(facts))
    written = len(_sentences(text))
    figures = len(figures_in(counted_digits(text)))
    wrong = sum(1 for category in verdict.categories if category in _FIGURE_PROBLEMS)
    return ReadScore(
        passed=verdict.ok,
        figures_written=max(figures, wrong),
        figures_wrong=wrong,
        sentences_written=written,
        sentences_cut=len(verdict.removed),
        zest=read_zest(verdict.text) if verdict.ok else None,
    )


@dataclass(frozen=True)
class ItemScore:
    answered: bool  # the model wrote an item (not a skip, not unreadable)
    kept: bool
    figures_written: int
    figures_wrong: int
    zest: Zest | None


def _article(fixture: dict[str, Any]) -> Article:
    return Article(
        url=fixture["url"],
        final_url=fixture.get("final_url") or fixture["url"],
        title=fixture.get("title", ""),
        text=article_window(fixture["text"]),
        source=fixture.get("source", ""),
    )


def score_item(answer_text: str | None, fixture: dict[str, Any], universe: set[str]) -> ItemScore:
    """One item answer against the page it was written from, through the briefing's own check."""
    answer = parse_json_object(answer_text or "")
    outcome = item_from_answer(answer, _article(fixture), covered=set(), universe=universe)
    if answer is None or outcome.outcome in ("skipped", "unparsable"):
        return ItemScore(False, False, 0, 0, None)
    text = " ".join(str(answer.get(name) or "") for name in ("headline", *_ITEM_TEXT_FIELDS))
    wrong = sum(int(match.group(1)) for reason in outcome.reasons for match in [_ITEM_FIGURES_RE.match(reason)] if match)
    return ItemScore(
        answered=True,
        kept=outcome.item is not None,
        figures_written=max(len(figures_in(text)), wrong),
        figures_wrong=wrong,
        zest=item_zest(answer) if outcome.item is not None else None,
    )


# --------------------------------------------------------------------------------------------
# The scorecard.


def _mean(values: list[float], digits: int = 1) -> float | None:
    return round(mean(values), digits) if values else None


def scorecard(cases: list[dict[str, Any]], sessions: list[dict[str, Any]], articles: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """One row per job and model, from bake-off cases (model_bakeoff.read_case / item_case)."""
    by_session = {session["label"]: session for session in sessions}
    by_article = {article["label"]: article for article in articles}
    universe = {row["symbol"] for session in sessions for row in session.get("rows", [])}
    rows: list[dict[str, Any]] = []
    for job, task in (("read", "read"), ("briefing", "item")):
        own = [case for case in cases if case.get("task") == task]
        for target in dict.fromkeys(case["target"] for case in own):
            mine = [case for case in own if case["target"] == target]
            answered = [case for case in mine if case.get("reason") == "ok"]
            row: dict[str, Any] = {
                "job": job,
                "target": target,
                "calls": len(mine),
                "answered": len(answered),
                "passed": sum(1 for case in mine if case.get("passed")),
                "seconds_mean": _mean([case["seconds"] for case in answered if case.get("seconds") is not None]),
                "seconds_max": max((case["seconds"] for case in answered if case.get("seconds") is not None), default=None),
                "tokens_in_mean": _mean([case["input_tokens"] for case in answered if case.get("input_tokens")], 0),
                "tokens_out_mean": _mean([case["output_tokens"] for case in answered if case.get("output_tokens")], 0),
                "failures": sorted({case["reason"] for case in mine if case.get("reason") not in (None, "ok")}),
            }
            zests: list[Zest] = []
            figures_written = figures_wrong = sentences_written = sentences_cut = 0
            for case in answered:
                if task == "read":
                    session = by_session.get(case["case"])
                    if session is None:
                        continue
                    score = score_read(case.get("text") or "", session)
                    sentences_written += score.sentences_written
                    sentences_cut += score.sentences_cut
                else:
                    article = by_article.get(case["case"])
                    if article is None:
                        continue
                    score = score_item(case.get("text"), article, universe)  # type: ignore[assignment]
                figures_written += score.figures_written
                figures_wrong += score.figures_wrong
                if score.zest is not None:
                    zests.append(score.zest)
            row.update(
                {
                    "figures_written": figures_written,
                    "figures_right": figures_written - figures_wrong,
                    "sentences_written": sentences_written,
                    "sentences_cut": sentences_cut,
                    "zest": _mean([zest.score for zest in zests], 0),
                    "zest_scored": len(zests),
                    "zest_parts": {name: _mean([zest.parts[name] for zest in zests], 2) for name in ZEST_PARTS} if zests else {},
                }
            )
            rows.append(row)
    return rows


def _share(part: int, whole: int) -> str:
    return "-" if whole == 0 else f"{part}/{whole} ({round(100 * part / whole)}%)"


def render(rows: list[dict[str, Any]], *, title: str = "Free writers: scorecard") -> str:
    """The scorecard as markdown - numbers and labels only, safe for the public Actions summary."""
    lines = [
        f"### {title}",
        "",
        "| job | model | passed | figures right | sentences cut | zest | s per answer (max) | tokens in / out | failures |",
        "| --- | --- | --- | --- | --- | --- | --- | --- | --- |",
    ]
    for row in rows:
        seconds = "-" if row["seconds_mean"] is None else f"{row['seconds_mean']:.1f} ({row['seconds_max']:.1f})"
        tokens = "-" if row["tokens_in_mean"] is None else f"{row['tokens_in_mean']:.0f} / {row['tokens_out_mean'] or 0:.0f}"
        lines.append(
            "| "
            + " | ".join(
                [
                    row["job"],
                    f"`{row['target']}`",
                    _share(row["passed"], row["calls"]),
                    _share(row["figures_right"], row["figures_written"]),
                    _share(row["sentences_cut"], row["sentences_written"]) if row["job"] == "read" else "-",
                    "-" if row["zest"] is None else f"{row['zest']:.0f} (of {row['zest_scored']})",
                    seconds,
                    tokens,
                    ", ".join(row["failures"]) or "-",
                ]
            )
            + " |"
        )
    parts = [row for row in rows if row["zest_parts"]]
    if parts:
        lines += ["", "Zest, part by part (0 to 1, averaged over what passed):", ""]
        lines += ["| job | model | " + " | ".join(ZEST_PARTS) + " |", "| --- | --- | " + " | ".join("---" for _ in ZEST_PARTS) + " |"]
        for row in parts:
            lines.append(f"| {row['job']} | `{row['target']}` | " + " | ".join(f"{row['zest_parts'][name]:.2f}" for name in ZEST_PARTS) + " |")
    return "\n".join(lines) + "\n"


def write_summary(text: str) -> None:
    path = os.environ.get("GITHUB_STEP_SUMMARY")
    if not path:
        return
    with open(path, "a", encoding="utf-8") as handle:
        handle.write(text + "\n")


# --------------------------------------------------------------------------------------------
# Entry points.


def free_targets(targets: list[Target]) -> list[Target]:
    kept = [target for target in targets if target.provider.name in FREE_PROVIDERS]
    if len(kept) < len(targets):
        LOGGER.warning("left out %d target(s) that are not free providers", len(targets) - len(kept))
    return kept


def run() -> int:
    """The free chain's models, each on its own, through the bake-off's fixtures; then the scorecard."""
    targets = free_targets(parse_chain(os.environ.get(TARGETS_ENV) or DEFAULT_TARGETS))
    if not targets:
        LOGGER.error("%s names no free target - nothing to measure", TARGETS_ENV)
        return 2
    sessions, articles = bakeoff.load_fixtures()
    try:
        repeats = max(1, min(5, int(os.environ.get(REPEATS_ENV) or 1)))
    except ValueError:
        repeats = 1
    tasks = tuple(task for task in (part.strip() for part in (os.environ.get(TASKS_ENV) or "read,item").split(",")) if task in ("read", "item")) or ("read", "item")
    out = Path(os.environ.get(RESULTS_ENV) or DEFAULT_RESULTS)

    def save(results: dict[str, Any]) -> None:
        out.write_text(json.dumps(results, indent=1, ensure_ascii=False) + "\n", encoding="utf-8")

    results = bakeoff.run(targets, sessions, articles, checkpoint=save, repeats=repeats, tasks=tasks)
    results["scorecard"] = scorecard(results["cases"], sessions, articles)
    save(results)
    text = render(results["scorecard"])
    print(text)
    write_summary(text)
    return 0 if any(case.get("reason") == "ok" for case in results["cases"]) else 1


def score_files(paths: list[str]) -> int:
    """Score saved bake-off results: one scorecard over every case in every file given."""
    cases: list[dict[str, Any]] = []
    for path in paths:
        try:
            cases.extend(json.loads(Path(path).read_text(encoding="utf-8")).get("cases", []))
        except (OSError, ValueError):
            LOGGER.warning("could not read %s - skipped", Path(path).name)
    if not cases:
        LOGGER.error("no bake-off cases to score")
        return 1
    sessions, articles = bakeoff.load_fixtures()
    text = render(scorecard(cases, sessions, articles))
    print(text)
    write_summary(text)
    return 0


def main(argv: list[str] | None = None) -> int:
    args = list(sys.argv[1:] if argv is None else argv)
    if args and args[0] == "score":
        return score_files(args[1:])
    if not args or args[0] == "run":
        return run()
    LOGGER.error("usage: free_evals [run | score <results.json>...]")
    return 2


if __name__ == "__main__":
    sys.exit(main())
