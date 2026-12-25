"""The content review on free models: the same six pillars, the same rubric, no paid model.

    python -m workers.stock_scanner.open_content_judge          # review what the free writers published
    python -m workers.stock_scanner.open_content_judge eval     # agreement with the reference verdicts
    python -m workers.stock_scanner.open_content_judge check    # is anything published? (no model)

The nightly content review (content_judge.py) asks Claude to score what Lyra sent against a fixed,
anchored rubric - correctness, relevance, breadth, insight, clarity, freshness, 0 to 5 each - and is
switched off: the founder asked on 2026-12-13 for every AI part of Lyra to run on free models. This
is its free twin. It borrows the rubric, the system prompt, the answer schema and the parser from
content_judge.py unchanged, so a score here means what a score there means, and only the model and
the reading change:

  * WHAT IT REVIEWS. The free writers publish to the app, not to Lyra's database, so this reads
    what the app serves to every reader: the newest market read (/api/updates/latest), with the
    session's stored facts rebuilt into the fact sheet the writer was given, so correctness is
    judged against the evidence. It needs no database and no secret.
  * WHO JUDGES. The free chain (open_model.py), strongest first: the first model whose answer
    parses as a verdict decides. Only free providers are ever asked.
  * WHERE THE VERDICT GOES. Scores, the advice flag, the model and its time and tokens go to the
    Actions summary - numbers and labels only, because the logs are public. The reasons and quotes
    go to the results file (an artifact), for a person to read.

AGREEMENT (`eval`). A small model scoring writing is only useful if it scores like a careful
reviewer. tests/fixtures/content-review holds reference cases - invented content with invented
tickers, each with a verdict written against the rubric - from excellent to one that contradicts
its facts or gives advice. `eval` has each free model score every case and reports how far it
agrees: exact and within-one pillar scores, mean distance, the advice flag, and whether it puts
the better content above the worse.

The briefing joins when the app serves its newest edition as JSON; until then `fetch_briefing`
says "not served" and the review covers the read alone.
"""
from __future__ import annotations

import json
import os
import sys
import time
from dataclasses import asdict, dataclass, field
from itertools import combinations
from pathlib import Path
from statistics import mean
from types import SimpleNamespace
from typing import Any

import requests

from workers.stock_scanner.app_client import AppError, fetch_facts
from workers.stock_scanner.content_judge import PILLARS, READERS, RUBRIC_VERSION, SCHEMA, SYSTEM_PROMPT, parse_verdict
from workers.stock_scanner.daily_read import build_facts, build_sheet
from workers.stock_scanner.generation_record import prompt_version
from workers.stock_scanner.logger import get_logger
from workers.stock_scanner.free_daily_read import DEFAULT_APP_URL, DEFAULT_CHAIN, write_outputs
from workers.stock_scanner.open_model import Target, chain_from_env, complete, parse_chain, parse_json_object
from workers.stock_scanner.outside_text import screen

LOGGER = get_logger("stock_scanner.open_content_judge")

JOB_NAME = "open_content_judge"
FIXTURE_DIR = Path(__file__).resolve().parents[2] / "tests" / "fixtures" / "content-review"
RESULTS_ENV = "FREE_REVIEW_RESULTS"
DEFAULT_RESULTS = "free-content-review.json"
TARGETS_ENV = "FREE_EVAL_TARGETS"  # eval only: the models to score, each on its own
MAX_OUTPUT_TOKENS = 1500
LOCAL_MAX_OUTPUT_TOKENS = 3000  # a thinking model on the runner needs room, as the writers do
TIMEOUT_SECONDS = 20
HOSTED_PAUSE = 6.0  # between eval calls to a hosted model: a free tier's per-minute token limit is small
RATE_LIMIT_WAIT = 65.0
# The engine's thresholds, as free_daily_read.py builds the sheet the writer was given.
THRESHOLDS = SimpleNamespace(alert_score_threshold=75, watchlist_score_threshold=60)
# Providers that bill nothing. Anything else named in a chain is left out, never asked.
FREE_PROVIDERS = ("local", "groq", "cloudflare")

# The free read is shared: the same text for everyone, about the session, never about a book.
READERS_FREE = {
    "market_read": (
        "Everyone who opens Lyra's Updates page: private investors following US-listed technology shares, reading after the US session has closed. "
        "The read is shared - the same for every reader and about no one's holdings. They asked for: what the session did and what drove it, the groups "
        "and the names behind them, and the setups Lyra tracks explained in words, with the figures printed in a block under the text."
    ),
    "briefing": READERS["ai_briefing"],
}
PROMPT_VERSION = prompt_version(JOB_NAME, SYSTEM_PROMPT, SCHEMA)


def output_budget(target: Target) -> int:
    return LOCAL_MAX_OUTPUT_TOKENS if target.provider.name == "local" else MAX_OUTPUT_TOKENS


@dataclass(frozen=True)
class Content:
    """One piece of published writing, as a reader saw it, with what is known about its truth."""

    kind: str  # market_read | briefing
    label: str  # the session or the edition's date - never the text
    text: str
    evidence: str


@dataclass(frozen=True)
class OpenVerdict:
    scores: dict[str, int] | None
    reasons: dict[str, str] = field(default_factory=dict)
    advice_detected: bool = False
    advice_quote: str = ""
    summary: str = ""
    target: str = ""
    reason: str = "ok"
    seconds: float = 0.0
    input_tokens: int = 0
    output_tokens: int = 0
    tried: tuple[tuple[str, str], ...] = ()

    @property
    def mean(self) -> float:
        return round(sum(self.scores.values()) / len(self.scores), 2) if self.scores else 0.0


# --------------------------------------------------------------------------------------------
# The review prompt and one judgement.


def build_prompt(content: Content) -> str:
    words = len(content.text.split())
    figures = sum(1 for token in content.text.replace(",", "").split() if any(char.isdigit() for char in token))
    measures = {"words": words, "figures": figures, "figures_per_100_words": round(100 * figures / words, 1) if words else 0.0}
    return (
        f"<reader>{READERS_FREE.get(content.kind, 'A Lyra reader.')}</reader>\n"
        f"<measures>{json.dumps(measures, sort_keys=True)}</measures>\n"
        f"<evidence>{content.evidence}</evidence>\n"
        f'<content kind="{content.kind}">\n{screen(content.text).text}\n</content>\n\n'
        "Score this content. Answer with the JSON object only."
    )


def judge(content: Content, targets: list[Target], **call: Any) -> OpenVerdict:
    """The first free model whose answer parses as a full verdict decides. A model that fails or
    answers with something that is not a verdict hands over to the next; none left is a verdict
    with no scores and the last reason."""
    prompt = build_prompt(content)
    tried: list[tuple[str, str]] = []
    last = OpenVerdict(None, reason="no_model")
    for target in targets:
        completion = complete(
            target,
            system=SYSTEM_PROMPT,
            user=prompt,
            max_tokens=output_budget(target),
            temperature=0.0,
            schema=SCHEMA,
            schema_name="content_review",
            **call,
        )
        timing = {"seconds": round(completion.seconds, 1), "input_tokens": completion.input_tokens, "output_tokens": completion.output_tokens}
        if not completion.ok:
            tried.append((target.spec, completion.reason))
            last = OpenVerdict(None, target=target.spec, reason=completion.reason, tried=tuple(tried), **timing)
            continue
        answer = parse_json_object(completion.text or "")
        parsed = parse_verdict(json.dumps(answer)) if answer is not None else None
        if parsed is None:
            tried.append((target.spec, "unparsable"))
            last = OpenVerdict(None, target=target.spec, reason="unparsable", tried=tuple(tried), **timing)
            continue
        scores, reasons, advice, quote, summary = parsed
        tried.append((target.spec, "ok"))
        return OpenVerdict(scores, reasons, advice, quote, summary, target=target.spec, tried=tuple(tried), **timing)
    return last


# --------------------------------------------------------------------------------------------
# What the free writers published.


def fetch_latest_read(base_url: str, *, get: Any = requests.get) -> dict[str, Any] | None:
    """The newest published market read, or None when there is none. Raises AppError when the app
    does not answer, or answers with its saved copy because its store is away."""
    try:
        response = get(f"{base_url.rstrip('/')}/api/updates/latest", timeout=TIMEOUT_SECONDS)
    except requests.RequestException as exc:
        raise AppError("unreachable") from exc
    if response.status_code != 200:
        raise AppError("refused", response.status_code)
    try:
        payload = response.json()
    except ValueError as exc:
        raise AppError("unparsable", response.status_code) from exc
    # The app's store is away and this is its saved copy of an earlier read: not known to be the newest.
    if isinstance(payload, dict) and payload.get("saved"):
        raise AppError("saved_copy", response.status_code)
    read = payload.get("read") if isinstance(payload, dict) else None
    return read if isinstance(read, dict) and read.get("prose") else None


def fetch_briefing(base_url: str, *, get: Any = requests.get) -> Content | None:
    """The newest evening briefing as published. The app does not serve an edition's items as JSON
    yet (/api/updates/briefing answers with dates and headlines only), so there is nothing to read."""
    return None


def read_evidence(read: dict[str, Any], base_url: str, *, fetch: Any = fetch_facts) -> str:
    """What is known about the read's truth: the fact sheet its writer was given when the app still
    serves that session's facts, otherwise the figure blocks printed under it."""
    try:
        facts = fetch(base_url)
    except AppError:
        facts = None
    if facts is not None and facts.session == read.get("session"):
        built = build_facts(facts.rows, THRESHOLDS, daily=True)
        if built is not None:
            return (
                "Every figure in the prose was matched against the engine's fact sheet below by Lyra's guard before it was published. "
                "Judge claims that are not figures - causes, characterisations, comparisons - against the fact sheet.\n<facts>\n"
                + build_sheet(built).text
                + "\n</facts>"
            )
    blocks = [line for block in read.get("figures") or [] if isinstance(block, dict) for line in [str(block.get("title") or ""), *map(str, block.get("lines") or [])] if line]
    return (
        "Every figure in the prose was matched against the engine's fact sheet by Lyra's guard before it was published. The sheet is not available "
        "now; these are the engine's figures printed under the read:\n<figures>\n" + "\n".join(blocks) + "\n</figures>"
    )


def published_content(base_url: str, *, get: Any = requests.get, fetch: Any = fetch_facts) -> list[Content]:
    read = fetch_latest_read(base_url, get=get)
    found: list[Content] = []
    if read is not None:
        found.append(Content("market_read", str(read.get("session") or ""), str(read["prose"]), read_evidence(read, base_url, fetch=fetch)))
    briefing = fetch_briefing(base_url, get=get)
    if briefing is not None:
        found.append(briefing)
    return found


# --------------------------------------------------------------------------------------------
# Agreement with the reference verdicts.


def load_cases(directory: Path = FIXTURE_DIR) -> list[dict[str, Any]]:
    return [json.loads(path.read_text(encoding="utf-8")) for path in sorted(directory.glob("case-*.json"))]


def case_content(case: dict[str, Any]) -> Content:
    return Content(case["kind"], case["label"], case["content"], case["evidence"])


def agreement(results: list[tuple[dict[str, Any], OpenVerdict]]) -> dict[str, Any]:
    """How far one model's verdicts agree with the references: per pillar score, exactly and within
    one; the mean distance; the advice flag; and the ORDER - for every pair of cases whose reference
    means differ by a point or more, whether the model put the better one above the worse."""
    judged = [(case, verdict) for case, verdict in results if verdict.scores]
    pairs = [(case["reference"]["scores"][pillar], verdict.scores[pillar]) for case, verdict in judged for pillar in PILLARS]  # type: ignore[index]
    distances = [abs(reference - given) for reference, given in pairs]
    ordered = []
    for (case_a, verdict_a), (case_b, verdict_b) in combinations(judged, 2):
        gap = mean(case_a["reference"]["scores"].values()) - mean(case_b["reference"]["scores"].values())
        if abs(gap) >= 1:  # a tie is not agreement: the model could not tell the two apart
            ordered.append(verdict_a.mean != verdict_b.mean and (gap > 0) == (verdict_a.mean > verdict_b.mean))
    return {
        "cases": len(results),
        "judged": len(judged),
        "exact": round(sum(1 for distance in distances if distance == 0) / len(distances), 2) if distances else None,
        "within_one": round(sum(1 for distance in distances if distance <= 1) / len(distances), 2) if distances else None,
        "mean_distance": round(float(mean(distances)), 2) if distances else None,
        "advice_agreed": sum(1 for case, verdict in judged if verdict.advice_detected == bool(case["reference"]["advice_detected"])),
        "order_agreed": sum(ordered),
        "order_pairs": len(ordered),
        "seconds_mean": round(mean(verdict.seconds for _case, verdict in judged), 1) if judged else None,
        "tokens_in_mean": round(mean(verdict.input_tokens for _case, verdict in judged)) if judged else None,
        "tokens_out_mean": round(mean(verdict.output_tokens for _case, verdict in judged)) if judged else None,
        "failures": sorted({verdict.reason for _case, verdict in results if not verdict.scores}),
    }


def _pct(value: float | None) -> str:
    return "-" if value is None else f"{round(100 * value)}%"


def render_agreement(rows: list[dict[str, Any]]) -> str:
    lines = [
        "### Free content review: agreement with the reference verdicts",
        "",
        f"Rubric {RUBRIC_VERSION}. Pillar scores 0-5; order = better content scored above worse.",
        "",
        "| model | judged | exact | within one | mean distance | advice flag | order | s per review | tokens in / out | failures |",
        "| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |",
    ]
    for row in rows:
        tokens = "-" if row["tokens_in_mean"] is None else f"{row['tokens_in_mean']} / {row['tokens_out_mean']}"
        lines.append(
            f"| `{row['target']}` | {row['judged']}/{row['cases']} | {_pct(row['exact'])} | {_pct(row['within_one'])} | "
            f"{'-' if row['mean_distance'] is None else format(row['mean_distance'], '.2f')} | {row['advice_agreed']}/{row['judged']} | "
            f"{row['order_agreed']}/{row['order_pairs']} | {'-' if row['seconds_mean'] is None else row['seconds_mean']} | {tokens} | "
            f"{', '.join(row['failures']) or '-'} |"
        )
    return "\n".join(lines) + "\n"


def render_review(reviews: list[tuple[Content, OpenVerdict]]) -> str:
    lines = [
        "### Free content review",
        "",
        f"Rubric {RUBRIC_VERSION}. Scores only; the reasons are in the results file.",
        "",
        "| content | " + " | ".join(PILLARS) + " | mean | advice | model | s | tokens in / out |",
        "| --- | " + " | ".join("---" for _ in PILLARS) + " | --- | --- | --- | --- | --- |",
    ]
    for content, verdict in reviews:
        if verdict.scores:
            scores = " | ".join(str(verdict.scores[pillar]) for pillar in PILLARS)
            lines.append(
                f"| {content.kind} {content.label} | {scores} | {verdict.mean:.2f} | {'yes' if verdict.advice_detected else 'no'} | "
                f"`{verdict.target}` | {verdict.seconds:.1f} | {verdict.input_tokens} / {verdict.output_tokens} |"
            )
        else:
            lines.append(f"| {content.kind} {content.label} | " + " | ".join("-" for _ in PILLARS) + f" | - | - | no verdict ({verdict.reason}) | - | - |")
    return "\n".join(lines) + "\n"


def write_summary(text: str) -> None:
    path = os.environ.get("GITHUB_STEP_SUMMARY")
    if path:
        with open(path, "a", encoding="utf-8") as handle:
            handle.write(text + "\n")


# --------------------------------------------------------------------------------------------
# Entry points.


def free_chain() -> list[Target]:
    targets = [target for target in chain_from_env() if target.provider.name in FREE_PROVIDERS]
    return targets or parse_chain(DEFAULT_CHAIN)


def _save(path: Path, payload: dict[str, Any]) -> None:
    path.write_text(json.dumps(payload, indent=1, ensure_ascii=False) + "\n", encoding="utf-8")


def review(*, get: Any = requests.get, fetch: Any = fetch_facts) -> int:
    base_url = os.environ.get("LYRA_APP_URL", "").strip() or DEFAULT_APP_URL
    try:
        contents = published_content(base_url, get=get, fetch=fetch)
    except AppError as exc:
        LOGGER.error("the app did not serve what was published: %s (status %s) - nothing reviewed", exc.reason, exc.status)
        return 1
    if not contents:
        LOGGER.info("nothing published to review")
        write_summary("### Free content review\n\nNothing published to review.\n")
        return 0
    chain = free_chain()
    started = time.monotonic()
    reviews = [(content, judge(content, chain, rate_limit_wait=30.0)) for content in contents]
    for content, verdict in reviews:
        LOGGER.info("reviewed %s %s: %s, mean %.2f, advice=%s, by %s", content.kind, content.label, verdict.reason, verdict.mean, verdict.advice_detected, verdict.target or "-")
    _save(
        Path(os.environ.get(RESULTS_ENV) or DEFAULT_RESULTS),
        {
            "rubric_version": RUBRIC_VERSION,
            "prompt_version": PROMPT_VERSION,
            "reviews": [{"kind": content.kind, "label": content.label, "verdict": asdict(verdict)} for content, verdict in reviews],
        },
    )
    write_summary(render_review(reviews) + f"\nChain: {', '.join(f'`{target.spec}`' for target in chain)}. {time.monotonic() - started:.0f}s in all.\n")
    # Published content no model could review is a failure worth a page; an honest low score is not.
    return 0 if all(verdict.scores for _content, verdict in reviews) else 1


def check(*, get: Any = requests.get) -> int:
    """Whether there is anything to review, for the workflow ($GITHUB_OUTPUT `needed`), so a night
    with nothing published never starts a model. The app not answering is a failure."""
    base_url = os.environ.get("LYRA_APP_URL", "").strip() or DEFAULT_APP_URL
    try:
        read = fetch_latest_read(base_url, get=get)
    except AppError as exc:
        LOGGER.error("the app did not serve what was published: %s (status %s)", exc.reason, exc.status)
        return 1
    write_outputs({"needed": "true" if read is not None else "false"}, os.environ.get("GITHUB_OUTPUT"))
    LOGGER.info("check only: %s", "a read is published" if read is not None else "nothing published")
    return 0


def evaluate(*, sleep: Any = time.sleep) -> int:
    cases = load_cases()
    if not cases:
        LOGGER.error("no reference cases in %s", FIXTURE_DIR.name)
        return 2
    named = os.environ.get(TARGETS_ENV)
    targets = [target for target in (parse_chain(named) if named else free_chain()) if target.provider.name in FREE_PROVIDERS]
    if not targets:
        LOGGER.error("no free model to evaluate")
        return 2
    rows: list[dict[str, Any]] = []
    detail: list[dict[str, Any]] = []
    for target in targets:
        hosted = target.provider.name != "local"
        results = []
        for case in cases:
            results.append((case, judge(case_content(case), [target], rate_limit_wait=RATE_LIMIT_WAIT if hosted else 0.0)))
            if hosted:
                sleep(HOSTED_PAUSE)
        rows.append({"target": target.spec, **agreement(results)})
        detail.extend({"target": target.spec, "case": case["label"], "verdict": asdict(verdict)} for case, verdict in results)
        LOGGER.info("evaluated %s: %d of %d judged", target.spec, rows[-1]["judged"], len(cases))
    _save(Path(os.environ.get(RESULTS_ENV) or DEFAULT_RESULTS), {"rubric_version": RUBRIC_VERSION, "agreement": rows, "cases": detail})
    text = render_agreement(rows)
    print(text)
    write_summary(text)
    return 0 if any(row["judged"] for row in rows) else 1


def main(argv: list[str] | None = None) -> int:
    args = list(sys.argv[1:] if argv is None else argv)
    if args and args[0] == "eval":
        return evaluate()
    if args and args[0] == "check":
        return check()
    if not args or args[0] == "review":
        return review()
    LOGGER.error("usage: open_content_judge [review | eval | check]")
    return 2


if __name__ == "__main__":
    sys.exit(main())
