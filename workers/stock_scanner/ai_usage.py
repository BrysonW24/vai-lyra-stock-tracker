"""Telemetry for every open-model call the workers make: latency, tokens, outcome. Never content.

The founder asked on 2026-12-13 for latency, tokens and accuracy across every AI component. The
database is near its 500 MB free limit, so there is no per-call table. Two places instead:

  * ONE LINE PER CALL in the Actions run summary: component, provider, model, outcome, seconds,
    tokens in and out. A person opening a run sees what each model did.
  * A DAILY TOTAL in Upstash, when UPSTASH_REDIS_REST_URL and UPSTASH_REDIS_REST_TOKEN are set (the
    same pair the app's cache reads): one hash per Sydney day x component x provider x model,

        lyra:ai-usage:<YYYY-MM-DD>:<component>:<provider>:<model>
            calls  ok  failed  latency_ms  tokens_in  tokens_out

    kept 30 days. `python -m workers.stock_scanner.ai_usage report` reads the last week back.

`open_model.complete` calls `record` after every call, so no caller has to remember. The component
is the job that is running - worked out from the module `python -m` started, or AI_COMPONENT when a
job sets it - and nothing is recorded outside a known job, so a test run writes nothing.

Telemetry never breaks a job: every failure here is swallowed and logged as a label. Nothing here
writes a prompt, an answer, a URL or a key - the run summary is public.
"""
from __future__ import annotations

import os
import sys
import time
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any, Callable, Mapping
from zoneinfo import ZoneInfo

import requests

from workers.stock_scanner.logger import get_logger

LOGGER = get_logger("stock_scanner.ai_usage")

COMPONENT_ENV = "AI_COMPONENT"
PREFIX_ENV = "LYRA_STORE_PREFIX"
DEFAULT_PREFIX = "lyra:"  # the app's storePrefix() on a deployment with a database
URL_ENVS = ("UPSTASH_REDIS_REST_URL", "KV_REST_API_URL")
TOKEN_ENVS = ("UPSTASH_REDIS_REST_TOKEN", "KV_REST_API_TOKEN")
TTL_SECONDS = 30 * 24 * 3600
TIMEOUT_SECONDS = 3.0
SYDNEY = ZoneInfo("Australia/Sydney")
FIELDS = ("calls", "ok", "failed", "latency_ms", "tokens_in", "tokens_out")

# The jobs that call models, by the module `python -m` runs, and the component each one is.
COMPONENTS = {
    "free_daily_read": "daily_read",
    "free_evening_briefing": "briefing",
    "open_content_judge": "content_review",
    "model_bakeoff": "bakeoff",
    "free_evals": "evals",
}

_summary_started = False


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


def usage_key(day: str, name: str, provider: str, model: str, prefix: str = DEFAULT_PREFIX) -> str:
    return f"{prefix}ai-usage:{day}:{name}:{provider}:{model}"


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


def add_to_day(name: str, completion: Any, *, env: Mapping[str, str], post: Callable[..., Any], now: datetime | None = None) -> bool:
    """Add one call to the day's total in Upstash. False when not configured or it failed."""
    url, token = _first(env, URL_ENVS), _first(env, TOKEN_ENVS)
    if not url or not token:
        return False
    key = usage_key(sydney_day(now), name, completion.target.provider.name, completion.target.model, (env.get(PREFIX_ENV) or "").strip() or DEFAULT_PREFIX)
    ok = 1 if completion.ok else 0
    commands = [
        ["HINCRBY", key, "calls", 1],
        ["HINCRBY", key, "ok", ok],
        ["HINCRBY", key, "failed", 1 - ok],
        ["HINCRBY", key, "latency_ms", int(round(completion.seconds * 1000))],
        ["HINCRBY", key, "tokens_in", int(completion.input_tokens or 0)],
        ["HINCRBY", key, "tokens_out", int(completion.output_tokens or 0)],
        ["EXPIRE", key, TTL_SECONDS],
    ]
    response = post(f"{url.rstrip('/')}/pipeline", json=commands, headers={"Authorization": f"Bearer {token}"}, timeout=TIMEOUT_SECONDS)
    if getattr(response, "status_code", 0) != 200:
        LOGGER.warning("usage total not added: status %s", getattr(response, "status_code", "?"))
        return False
    return True


def record(completion: Any, *, env: Mapping[str, str] | None = None, argv: list[str] | None = None, post: Callable[..., Any] | None = None, now: datetime | None = None) -> None:
    """One call, on the record. Never raises."""
    try:
        env = env if env is not None else os.environ
        name = component(env, argv)
        if name is None:
            return
        summary = env.get("GITHUB_STEP_SUMMARY")
        if summary:
            _write_summary(summary, summary_line(name, completion))
        add_to_day(name, completion, env=env, post=post or requests.post, now=now)
    except Exception as exc:  # noqa: BLE001 - telemetry must never break the job it watches
        LOGGER.warning("usage not recorded: %s", type(exc).__name__)


# --------------------------------------------------------------------------------------------
# Reading it back.


def read_days(days: int = 7, *, env: Mapping[str, str] | None = None, post: Callable[..., Any] | None = None, now: datetime | None = None) -> list[dict[str, Any]]:
    """The daily totals for the last `days` Sydney days, newest first: one row per key."""
    env = env if env is not None else os.environ
    send = post or requests.post
    url, token = _first(env, URL_ENVS), _first(env, TOKEN_ENVS)
    if not url or not token:
        return []
    prefix = (env.get(PREFIX_ENV) or "").strip() or DEFAULT_PREFIX
    headers = {"Authorization": f"Bearer {token}"}
    today = datetime.fromisoformat(sydney_day(now))
    rows: list[dict[str, Any]] = []
    for back in range(days):
        day = (today - timedelta(days=back)).date().isoformat()
        cursor, keys = "0", []
        for _ in range(50):  # a day has a few dozen keys at most
            answer = send(f"{url.rstrip('/')}", json=["SCAN", cursor, "MATCH", f"{prefix}ai-usage:{day}:*", "COUNT", 200], headers=headers, timeout=TIMEOUT_SECONDS).json()
            cursor, found = answer["result"]
            keys.extend(found)
            if cursor == "0":
                break
        for key in sorted(set(keys)):
            values = send(f"{url.rstrip('/')}", json=["HGETALL", key], headers=headers, timeout=TIMEOUT_SECONDS).json()["result"] or []
            fields = dict(zip(values[0::2], values[1::2]))
            _day, name, provider, model = key[len(prefix) + len("ai-usage:"):].split(":", 3)
            rows.append({"day": _day, "component": name, "provider": provider, "model": model, **{field: int(fields.get(field, 0)) for field in FIELDS}})
    return rows


def render(rows: list[dict[str, Any]]) -> str:
    lines = [
        "| day (Sydney) | component | provider | model | calls | ok | failed | mean s | tokens in | tokens out |",
        "| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |",
    ]
    for row in rows:
        mean = row["latency_ms"] / row["calls"] / 1000 if row["calls"] else 0.0
        lines.append(
            f"| {row['day']} | {row['component']} | {row['provider']} | `{row['model']}` | {row['calls']} | {row['ok']} | "
            f"{row['failed']} | {mean:.1f} | {row['tokens_in']} | {row['tokens_out']} |"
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
    started = time.monotonic()
    print(render(read_days(days)))
    LOGGER.info("read %d day(s) in %.1fs", days, time.monotonic() - started)
    return 0


if __name__ == "__main__":
    sys.exit(main())
