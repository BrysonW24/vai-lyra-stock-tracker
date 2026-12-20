"""Telemetry for every open-model call the workers make: latency, tokens, outcome. Never content.

The founder asked on 2026-12-13 for latency, tokens and accuracy across every AI component. The
database is near its 500 MB free limit, so there is no per-call table. Two places instead:

  * ONE LINE PER CALL in the Actions run summary: component, provider, model, outcome, seconds,
    tokens in and out. A person opening a run sees what each model did.
  * A DAILY ROLLUP in Upstash, shared with the app (the key shape agreed with the app lane on
    2026-12-13, so the owner page reads both sides the same way), when UPSTASH_REDIS_REST_URL and
    UPSTASH_REDIS_REST_TOKEN are set (KV_REST_API_URL / KV_REST_API_TOKEN also read):

        lyra:ai-usage:<YYYY-MM-DD Sydney>:<component>:<provider>:<model>     HASH, HINCRBY
            calls ok failed rate_limited timeout latency_ms tokens_in tokens_out
            lat_1s lat_3s lat_10s lat_30s lat_over       (one bucket a call: p50 / p95 estimates)
            fell_next fell_figures guard_cut             (chain outcomes, counted by the caller)
        lyra:ai-usage:index:<YYYY-MM-DD>                  SET of <component>|<provider>|<model>

    Both keys expire 30 days after their last write. The model goes last because some ids contain
    ':'. The prefix is the literal `lyra:` (the app's prefix on any deployment with a database).
    `python -m workers.stock_scanner.ai_usage report` reads the last week back.

`open_model.complete` calls `record` after every call, so no caller has to remember. The chain
outcomes - a later model answered after one failed (`fell_next`), no model answered and the
figures went alone (`fell_figures`), the guard cut or refused an answer (`guard_cut`) - only the
caller knows, so it calls `count` for them. The component is the job that is running - worked out
from the module `python -m` started, or AI_COMPONENT when a job sets it - and nothing is recorded
outside a known job, so a test run writes nothing.

Each call is also one generation in Langfuse (langfuse_trace.py: metadata only, inert without its
keys and on pull requests), on ONE trace per workflow run and component (`run_trace_id`): both passes
of a lazy-local run share it, and run_score.py scores it once the run's output is out.

Telemetry never breaks a job: every failure here is swallowed and logged as a label. Nothing here
writes a prompt, an answer, a URL, a key or who asked - the run summary is public.
"""
from __future__ import annotations

import os
import secrets
import sys
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any, Callable, Mapping
from zoneinfo import ZoneInfo

import requests

from workers.stock_scanner import langfuse_trace
from workers.stock_scanner.logger import get_logger

LOGGER = get_logger("stock_scanner.ai_usage")

COMPONENT_ENV = "AI_COMPONENT"
PREFIX = "lyra:"
URL_ENVS = ("UPSTASH_REDIS_REST_URL", "KV_REST_API_URL")
TOKEN_ENVS = ("UPSTASH_REDIS_REST_TOKEN", "KV_REST_API_TOKEN")
TTL_SECONDS = 2_592_000  # 30 days
TIMEOUT_SECONDS = 3.0
SYDNEY = ZoneInfo("Australia/Sydney")
CHAIN_OUTCOMES = ("fell_next", "fell_figures", "guard_cut")
LATENCY_BUCKETS = ((1.0, "lat_1s"), (3.0, "lat_3s"), (10.0, "lat_10s"), (30.0, "lat_30s"))
FIELDS = (
    "calls", "ok", "failed", "rate_limited", "timeout", "latency_ms", "tokens_in", "tokens_out",
    "lat_1s", "lat_3s", "lat_10s", "lat_30s", "lat_over", *CHAIN_OUTCOMES,
)

# The jobs that call models, by the module `python -m` runs, and the component each one is. The
# first three, filing_summary and indicator_read are the switch file's ids (src/lib/ai/ai-components.json).
COMPONENTS = {
    "free_daily_read": "daily_read",
    "free_evening_briefing": "evening_briefing",
    "open_content_judge": "content_review",
    "model_bakeoff": "bakeoff",
    "free_evals": "evals",
    "filing_summary": "filing_summary",
    "indicator_read": "indicator_read",
}

_summary_started = False
_process_run: str | None = None


def component(env: Mapping[str, str] | None = None, argv: list[str] | None = None) -> str | None:
    """The job that is running, or None outside one (a test run, a REPL)."""
    env = env if env is not None else os.environ
    named = (env.get(COMPONENT_ENV) or "").strip()
    if named:
        return named
    args = argv if argv is not None else sys.argv
    return COMPONENTS.get(Path(args[0]).stem) if args and args[0] else None


def sydney_day(now: datetime | None = None) -> str:
    return (now or datetime.now(timezone.utc)).astimezone(SYDNEY).date().isoformat()


def usage_key(day: str, name: str, provider: str, model: str) -> str:
    return f"{PREFIX}ai-usage:{day}:{name}:{provider}:{model}"


def index_key(day: str) -> str:
    return f"{PREFIX}ai-usage:index:{day}"


def latency_bucket(seconds: float) -> str:
    return next((field for limit, field in LATENCY_BUCKETS if seconds <= limit), "lat_over")


def _first(env: Mapping[str, str], names: tuple[str, ...]) -> str:
    return next((value.strip() for value in (env.get(name) for name in names) if value and value.strip()), "")


def summary_line(name: str, completion: Any) -> str:
    return (
        f"| {name} | {completion.target.provider.name} | `{completion.target.model}` | {completion.reason} | "
        f"{completion.seconds:.1f} | {completion.input_tokens} | {completion.output_tokens} |"
    )


def _write_summary(path: str, line: str) -> None:
    global _summary_started
    with open(path, "a", encoding="utf-8") as handle:
        if not _summary_started:
            handle.write("\n### AI calls\n\n| component | provider | model | outcome | seconds | tokens in | tokens out |\n| --- | --- | --- | --- | --- | --- | --- |\n")
            _summary_started = True
        handle.write(line + "\n")


def run_trace_id(name: str, env: Mapping[str, str] | None = None) -> str:
    """The Langfuse trace for this run of `name`: the workflow run (and its attempt) on Actions, so
    the hosted and the local pass land on one trace; one per process anywhere else."""
    global _process_run
    env = env if env is not None else os.environ
    run = (env.get("GITHUB_RUN_ID") or "").strip()
    if run:
        return f"{name}:{run}:{(env.get('GITHUB_RUN_ATTEMPT') or '1').strip()}"
    if _process_run is None:
        _process_run = secrets.token_hex(16)
    return f"{name}:{_process_run}"


def trace_outcome(completion: Any) -> str:
    if completion.ok:
        return "ok"
    return "refused" if completion.reason == "refusal" else "error"


def trace_call(name: str, completion: Any, env: Mapping[str, str]) -> None:
    """One call as a Langfuse generation on the run's trace: labels and numbers, never text."""
    langfuse_trace.trace_generation(
        name=f"{name}.write",
        component=name,
        provider=completion.target.provider.name,
        model=completion.target.model,
        latency_ms=float(completion.seconds or 0.0) * 1000.0,
        outcome=trace_outcome(completion),
        input_tokens=completion.input_tokens,
        output_tokens=completion.output_tokens,
        reason=completion.reason,
        trace_id=run_trace_id(name, env),
    )


def call_fields(completion: Any) -> dict[str, int]:
    """What one call adds to its hash."""
    ok = 1 if completion.ok else 0
    fields = {
        "calls": 1,
        "ok": ok,
        "failed": 1 - ok,
        "latency_ms": int(round(completion.seconds * 1000)),
        "tokens_in": int(completion.input_tokens or 0),
        "tokens_out": int(completion.output_tokens or 0),
        latency_bucket(completion.seconds): 1,
    }
    if completion.reason == "rate_limit":
        fields["rate_limited"] = 1
    elif completion.reason == "timeout":
        fields["timeout"] = 1
    return fields


def add_to_day(name: str, provider: str, model: str, fields: Mapping[str, int], *, env: Mapping[str, str], post: Callable[..., Any], now: datetime | None = None) -> bool:
    """Add to the day's hash for one component, provider and model, and index it. False when not
    configured or the store refused."""
    url, token = _first(env, URL_ENVS), _first(env, TOKEN_ENVS)
    if not url or not token:
        return False
    day = sydney_day(now)
    key, index = usage_key(day, name, provider, model), index_key(day)
    commands: list[list[Any]] = [["HINCRBY", key, field, value] for field, value in fields.items() if value]
    commands += [["EXPIRE", key, TTL_SECONDS], ["SADD", index, f"{name}|{provider}|{model}"], ["EXPIRE", index, TTL_SECONDS]]
    response = post(f"{url.rstrip('/')}/pipeline", json=commands, headers={"Authorization": f"Bearer {token}"}, timeout=TIMEOUT_SECONDS)
    if getattr(response, "status_code", 0) != 200:
        LOGGER.warning("usage total not added: status %s", getattr(response, "status_code", "?"))
        return False
    return True


def record(completion: Any, *, env: Mapping[str, str] | None = None, argv: list[str] | None = None, post: Callable[..., Any] | None = None, now: datetime | None = None) -> None:
    """One call, on the record: the run summary, the daily total and a Langfuse generation, each
    on its own so one failing never stops the others. Never raises."""
    try:
        env = env if env is not None else os.environ
        name = component(env, argv)
    except Exception as exc:  # noqa: BLE001 - telemetry must never break the job it watches
        LOGGER.warning("usage not recorded: %s", type(exc).__name__)
        return
    if name is None:
        return
    try:
        summary = env.get("GITHUB_STEP_SUMMARY")
        if summary:
            _write_summary(summary, summary_line(name, completion))
        add_to_day(name, completion.target.provider.name, completion.target.model, call_fields(completion), env=env, post=post or requests.post, now=now)
    except Exception as exc:  # noqa: BLE001
        LOGGER.warning("usage not recorded: %s", type(exc).__name__)
    try:
        trace_call(name, completion, env)
    except Exception as exc:  # noqa: BLE001
        LOGGER.warning("call not traced: %s", type(exc).__name__)


def count(outcome: str, target: Any, *, n: int = 1, env: Mapping[str, str] | None = None, argv: list[str] | None = None, post: Callable[..., Any] | None = None, now: datetime | None = None) -> None:
    """A chain outcome only the caller knows, on the model it belongs to: `fell_next` on the model
    that answered after an earlier one failed, `guard_cut` on the model whose answer was cut or
    refused, `fell_figures` on the last model tried when none answered. `n` of them at once (a
    briefing counts its pages in one write). Never raises."""
    try:
        if outcome not in CHAIN_OUTCOMES:
            raise ValueError("not a chain outcome")
        if not isinstance(n, int) or isinstance(n, bool) or n < 1:
            raise ValueError("not a count")
        env = env if env is not None else os.environ
        name = component(env, argv)
        if name is None:
            return
        add_to_day(name, target.provider.name, target.model, {outcome: n}, env=env, post=post or requests.post, now=now)
    except Exception as exc:  # noqa: BLE001 - telemetry must never break the job it watches
        LOGGER.warning("usage outcome not recorded: %s", type(exc).__name__)


# --------------------------------------------------------------------------------------------
# Reading it back.


def _command(url: str, token: str, post: Callable[..., Any], command: list[Any]) -> Any:
    return post(url.rstrip("/"), json=command, headers={"Authorization": f"Bearer {token}"}, timeout=TIMEOUT_SECONDS).json()["result"]


def read_days(days: int = 7, *, env: Mapping[str, str] | None = None, post: Callable[..., Any] | None = None, now: datetime | None = None) -> list[dict[str, Any]]:
    """The daily rollups for the last `days` Sydney days, newest first: one row per hash."""
    env = env if env is not None else os.environ
    send = post or requests.post
    url, token = _first(env, URL_ENVS), _first(env, TOKEN_ENVS)
    if not url or not token:
        return []
    today = datetime.fromisoformat(sydney_day(now))
    rows: list[dict[str, Any]] = []
    for back in range(days):
        day = (today - timedelta(days=back)).date().isoformat()
        for member in sorted(_command(url, token, send, ["SMEMBERS", index_key(day)]) or []):
            name, provider, model = str(member).split("|", 2)
            values = _command(url, token, send, ["HGETALL", usage_key(day, name, provider, model)]) or []
            fields = dict(zip(values[0::2], values[1::2]))
            rows.append({"day": day, "component": name, "provider": provider, "model": model, **{field: int(fields.get(field, 0)) for field in FIELDS}})
    return rows


def render(rows: list[dict[str, Any]]) -> str:
    lines = [
        "| day (Sydney) | component | provider | model | calls | ok | failed | rate-limited | timed out | fell to next | figures only | guard cut | mean s | under 3s | tokens in | tokens out |",
        "| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |",
    ]
    for row in rows:
        calls = row["calls"]
        mean = row["latency_ms"] / calls / 1000 if calls else 0.0
        quick = f"{round(100 * (row['lat_1s'] + row['lat_3s']) / calls)}%" if calls else "-"
        lines.append(
            f"| {row['day']} | {row['component']} | {row['provider']} | `{row['model']}` | {calls} | {row['ok']} | {row['failed']} | "
            f"{row['rate_limited']} | {row['timeout']} | {row['fell_next']} | {row['fell_figures']} | {row['guard_cut']} | {mean:.1f} | {quick} | "
            f"{row['tokens_in']} | {row['tokens_out']} |"
        )
    return "\n".join(lines) + "\n"


def main(argv: list[str] | None = None) -> int:
    args = list(sys.argv[1:] if argv is None else argv)
    if args[:1] != ["report"]:
        LOGGER.error("usage: ai_usage report [days]")
        return 2
    if not (_first(os.environ, URL_ENVS) and _first(os.environ, TOKEN_ENVS)):
        LOGGER.error("UPSTASH_REDIS_REST_URL and UPSTASH_REDIS_REST_TOKEN are not set - nothing to read")
        return 2
    days = int(args[1]) if len(args) > 1 and args[1].isdigit() else 7
    print(render(read_days(days)))
    return 0


if __name__ == "__main__":
    sys.exit(main())
