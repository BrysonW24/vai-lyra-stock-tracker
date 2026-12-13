"""Langfuse tracing for the workers' model calls - the Python twin of src/lib/ai/langfuse.

One call per model answer, from a nightly job:

    from workers.stock_scanner.langfuse_trace import trace_generation, score_trace
    trace_id = trace_generation(name="daily_read.write", component="daily_read",
        provider="groq", model="openai/gpt-oss-120b", latency_ms=1234,
        input_tokens=900, output_tokens=300, outcome="ok", trace_id=row_id,
        scores={"guard_pass": True})
    score_trace(trace_id, {"accuracy": 0.8, "faithfulness": 1.0, "zest": 0.6})

What it promises, the same as the app's module:

  * Inert without LANGFUSE_BASE_URL (or LANGFUSE_HOST) and both keys: no network, no Redis. Off on a
    pull request run and when LANGFUSE_TRACING is off. The workflows pass the keys only to the steps
    that trace, so CI and per-PR evals never trace.
  * Never raises. Every POST has a short deadline (3s to connect, 4s to read), and a failed send is
    only counted. Nothing here logs content, keys or a provider's error text: this repository and its
    Actions logs are public.
  * Metadata only. A trace carries names, the model, latency, token counts, the outcome and scores:
    never a prompt, an answer or anything a reader wrote. There is no switch that sends text. The few
    strings that do travel (labels, a reason code, metadata values, a score comment) still pass the
    scrub for emails, phone numbers, account ids and secrets, and a reader who opted out sends nothing.
  * The month's units are guarded in the same Redis counter the app uses: failures only from 40,000,
    nothing from 48,000. LANGFUSE_RUN_UNIT_CAP caps one run (the weekly bake-off uses 5000).

Transport: generations are OTLP/HTTP JSON spans on /api/public/otel/v1/traces (with the v4 ingestion
header); scores are score-create events on the batched /api/public/ingestion endpoint (Langfuse's
Tracing rate bucket, 1,000 a minute on Hobby, not the General API's 30). No Langfuse SDK: two POSTs
with `requests`, which the workers already use.

The span attributes and score bodies are pinned by contracts/langfuse/trace-shape.json, which the
TypeScript module must match too (tests/test_langfuse_contract.py, and its twin under src/).
"""

from __future__ import annotations

import base64
import hashlib
import json
import math
import os
import re
import secrets
from dataclasses import dataclass
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Callable, Mapping
from zoneinfo import ZoneInfo

import requests

OUTCOMES = ("ok", "fallback", "refused", "blocked", "error")
NUMERIC_SCORES = ("accuracy", "faithfulness", "zest")
SCORE_NAMES = NUMERIC_SCORES + ("guard_pass",)
PASS_MARK = 0.5
GENERATION_UNITS = 2

PLAN_UNITS = 50_000
SOFT_UNITS = 40_000
HARD_UNITS = 48_000
DAY_FIELDS = ("units", "generations", "scores", "dropped_budget", "dropped_optout", "dropped_cap", "send_failed")

PREFIX = "lyra:langfuse:"
MONTH_TTL_SECONDS = 40 * 86_400
DAY_TTL_SECONDS = 35 * 86_400
OTLP_PATH = "/api/public/otel/v1/traces"
INGESTION_PATH = "/api/public/ingestion"
SEND_TIMEOUT = (3.0, 4.0)
REDIS_TIMEOUT = 3
SERVICE = "lyra-workers"
SYDNEY = ZoneInfo("Australia/Sydney")

# --- The scrub: same patterns, same order as src/lib/ai/langfuse/scrub.ts -------------------------
# ASCII-only, like JavaScript's \d and \w, so both languages agree on what a digit or a word is.

_A = re.ASCII
SECRET = re.compile(r"\b(?:sk|pk|gsk|xai|rk)[-_][A-Za-z0-9_-]{16,}", _A)
BEARER = re.compile(r"\bBearer\s+[A-Za-z0-9._~+/=-]{8,}", _A | re.IGNORECASE)
EMAIL = re.compile(r"[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}", _A)
UUID_RE = re.compile(r"\b[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}\b", _A)
KEYED_ID = re.compile(
    r"\b((?:chat|user|account|reader|subscriber|customer)[_ -]?id)(\s*[:=]\s*)[\"']?[A-Za-z0-9_-]+[\"']?",
    _A | re.IGNORECASE,
)
PHONE = re.compile(r"(?<![\w+])(?:\+\d|\(0\d\)|0\d)[\d \-()]{6,18}\d(?!\w)", _A)
PERSONAL_KEY = re.compile(
    r"(?:.*[_-])?(?:e-?mail|phone|mobile|ip|ip_?address|user_?id|account_?id|chat_?id|reader_?id"
    r"|subscriber_?id|customer_?id|(?:first|last|full|display)_?name)",
    _A | re.IGNORECASE,
)
SAFE_KEY = re.compile(r"[a-z][a-z0-9_]{0,39}", _A)
ENVIRONMENT = re.compile(r"[a-z0-9_-]{1,40}", _A)
HEX32 = re.compile(r"[0-9a-f]{32}", _A)
HEX16 = re.compile(r"[0-9a-f]{16}", _A)

CONTENT_MAX = 8_000
LABEL_MAX = 100
TAG_MAX = 10
MAX_METADATA_KEYS = 20


def truncate(text: str, limit: int) -> str:
    """Cut by code points (the TypeScript side uses Array.from for the same count)."""
    return text[:limit] + "..." if len(text) > limit else text


def _phone(match: re.Match[str]) -> str:
    digits = sum(1 for ch in match.group(0) if "0" <= ch <= "9")
    return "[phone]" if 9 <= digits <= 15 else match.group(0)


def scrub_text(text: str, limit: int = CONTENT_MAX) -> str:
    """Replace every email, phone number, account id and secret in `text`, then cap its length."""
    out = SECRET.sub("[secret]", text)
    out = BEARER.sub("[secret]", out)
    out = EMAIL.sub("[email]", out)
    out = UUID_RE.sub("[id]", out)
    out = KEYED_ID.sub(r"\1\2[id]", out)
    out = PHONE.sub(_phone, out)
    return truncate(out, limit)


def format_number(value: float) -> str:
    """Up to 8 decimals, trailing zeros removed: the same text JavaScript's side writes."""
    if float(value).is_integer():
        return str(int(value))
    fixed = f"{value:.8f}".rstrip("0").rstrip(".")
    return "0" if fixed == "-0" else fixed


def _is_number(value: Any) -> bool:
    return isinstance(value, (int, float)) and not isinstance(value, bool) and math.isfinite(value)


def scrub_metadata(metadata: Any) -> dict[str, str]:
    """Personal keys dropped, short snake_case keys only, strings scrubbed to 200 characters, every value a string."""
    out: dict[str, str] = {}
    if not isinstance(metadata, Mapping):
        return out
    for key in sorted(k for k in metadata.keys() if isinstance(k, str)):
        if len(out) >= MAX_METADATA_KEYS:
            break
        if not SAFE_KEY.fullmatch(key) or PERSONAL_KEY.fullmatch(key):
            continue
        value = metadata[key]
        if isinstance(value, str):
            out[key] = scrub_text(value, 200)
        elif isinstance(value, bool):
            out[key] = "true" if value else "false"
        elif _is_number(value):
            out[key] = format_number(value)
    return out


# --- The shape: same as src/lib/ai/langfuse/shape.ts ---------------------------------------------


def _label(value: Any, fallback: str = "unknown") -> str:
    text = scrub_text(value.strip(), LABEL_MAX) if isinstance(value, str) else ""
    return text or fallback


def _whole(value: Any) -> int | None:
    return int(math.floor(value)) if _is_number(value) and value >= 0 else None


def safe_environment(value: str | None) -> str:
    env = (value or "").strip().lower()
    return env if ENVIRONMENT.fullmatch(env) and not env.startswith("langfuse") else "default"


def normalize_outcome(value: Any) -> str:
    return value if isinstance(value, str) and value in OUTCOMES else "error"


def normalize_trace_id(value: Any) -> str | None:
    """A uuid loses its dashes, 32 hex is kept, anything else is hashed: the same answer as TypeScript."""
    if not isinstance(value, str) or not value.strip():
        return None
    compact = value.strip().lower().replace("-", "")
    if HEX32.fullmatch(compact) and compact.strip("0"):
        return compact
    return hashlib.sha256(value.strip().encode("utf-8")).hexdigest()[:32]


def hash_session(value: str) -> str:
    return "sess-" + hashlib.sha256(value.encode("utf-8")).hexdigest()[:16]


def score_bodies(scores: Any, comment: Any = None) -> list[dict[str, Any]]:
    """The valid scores in a fixed order; out of range or the wrong type is dropped."""
    out: list[dict[str, Any]] = []
    if not isinstance(scores, Mapping):
        return out
    note = scrub_text(comment.strip(), 500) if isinstance(comment, str) and comment.strip() else None
    for name in SCORE_NAMES:
        value = scores.get(name)
        body: dict[str, Any] | None = None
        if name == "guard_pass":
            if isinstance(value, bool):
                body = {"name": name, "value": 1 if value else 0, "dataType": "BOOLEAN"}
        elif _is_number(value) and 0 <= value <= 1:
            body = {"name": name, "value": value, "dataType": "NUMERIC"}
        if body is not None:
            if note:
                body["comment"] = note
            out.append(body)
    return out


def scores_fail(bodies: list[dict[str, Any]]) -> bool:
    return any(b["value"] == 0 if b["dataType"] == "BOOLEAN" else b["value"] < PASS_MARK for b in bodies)


def is_failure(outcome: str, bodies: list[dict[str, Any]]) -> bool:
    return outcome != "ok" or scores_fail(bodies)


def _level(outcome: str) -> str:
    return "ERROR" if outcome == "error" else "DEFAULT" if outcome == "ok" else "WARNING"


def span_attributes(fields: Mapping[str, Any], *, environment: str, release: str) -> dict[str, Any]:
    """The span attributes for one generation, keyed by Langfuse's OpenTelemetry attribute names.

    `fields` uses the contract's snake_case names: name, component, provider, model, latency_ms,
    input_tokens, output_tokens, outcome, reason, session_id, prompt_version, cost_usd, tags, metadata.
    Any other field (a prompt or an answer included) is ignored: it never reaches an attribute.
    """
    name = _label(fields.get("name"))
    component = _label(fields.get("component"))
    provider = _label(fields.get("provider"))
    outcome = normalize_outcome(fields.get("outcome"))
    raw_latency = fields.get("latency_ms")
    latency = max(0, int(math.floor((raw_latency if _is_number(raw_latency) else 0) + 0.5)))

    raw_tags = fields.get("tags")
    caller_tags = [t.strip() for t in (raw_tags if isinstance(raw_tags, list) else []) if isinstance(t, str) and t.strip()]
    caller_tags = [scrub_text(t, 50) for t in caller_tags[:TAG_MAX]]
    tags = sorted({f"component:{component}", f"provider:{provider}", f"outcome:{outcome}", *caller_tags})

    attrs: dict[str, Any] = {
        "langfuse.observation.type": "generation",
        "langfuse.trace.name": name,
        "langfuse.trace.tags": tags,
        "langfuse.environment": safe_environment(environment),
        "langfuse.release": _label(release),
        "langfuse.observation.model.name": _label(fields.get("model")),
        "langfuse.observation.level": _level(outcome),
        "langfuse.observation.metadata.component": component,
        "langfuse.observation.metadata.provider": provider,
        "langfuse.observation.metadata.outcome": outcome,
        "langfuse.observation.metadata.latency_ms": str(latency),
        "langfuse.trace.metadata.component": component,
        "langfuse.trace.metadata.outcome": outcome,
    }

    tokens_in, tokens_out = _whole(fields.get("input_tokens")), _whole(fields.get("output_tokens"))
    if tokens_in is not None or tokens_out is not None:
        usage = []
        if tokens_in is not None:
            usage.append(f'"input":{tokens_in}')
        if tokens_out is not None:
            usage.append(f'"output":{tokens_out}')
        attrs["langfuse.observation.usage_details"] = "{" + ",".join(usage) + "}"
    cost = fields.get("cost_usd")
    if _is_number(cost) and cost >= 0:
        attrs["langfuse.observation.cost_details"] = '{"total":' + format_number(cost) + "}"
    reason = fields.get("reason")
    if isinstance(reason, str) and reason.strip():
        attrs["langfuse.observation.status_message"] = scrub_text(reason.strip(), 200)
    version = fields.get("prompt_version")
    if isinstance(version, str) and version.strip():
        clean = scrub_text(version.strip(), LABEL_MAX)
        attrs["langfuse.version"] = clean
        attrs["langfuse.observation.metadata.prompt_version"] = clean
    session = fields.get("session_id")
    if isinstance(session, str) and session.strip():
        attrs["langfuse.session.id"] = hash_session(session.strip())
    for key, value in scrub_metadata(fields.get("metadata")).items():
        attrs.setdefault(f"langfuse.observation.metadata.{key}", value)
    return attrs


# --- Configuration and transport -----------------------------------------------------------------


@dataclass(frozen=True)
class Config:
    base_url: str
    public_key: str
    secret_key: str


_OFF = {"0", "false", "off", "no"}
_LOCAL = re.compile(r"http://(?:localhost|127\.0\.0\.1)(?::\d+)?(?:/.*)?", _A)


def read_config(env: Mapping[str, str] | None = None) -> tuple[Config | None, str | None]:
    """(config, None) when tracing can run, else (None, why not). Same rules as transport.ts."""
    env = os.environ if env is None else env
    if (env.get("LANGFUSE_TRACING") or "").strip().lower() in _OFF:
        return None, "switched_off"
    if (env.get("GITHUB_EVENT_NAME") or "").strip() in ("pull_request", "pull_request_target"):
        return None, "pull_request"
    base = ((env.get("LANGFUSE_BASE_URL") or "").strip() or (env.get("LANGFUSE_HOST") or "").strip()).rstrip("/")
    public = (env.get("LANGFUSE_PUBLIC_KEY") or "").strip()
    secret = (env.get("LANGFUSE_SECRET_KEY") or "").strip()
    if not base or not public or not secret:
        return None, "missing_keys"
    if not base.startswith("https://") and not _LOCAL.fullmatch(base):
        return None, "insecure_url"
    return Config(base, public, secret), None


def langfuse_enabled(env: Mapping[str, str] | None = None) -> bool:
    return read_config(env)[0] is not None


def environment_of(env: Mapping[str, str]) -> str:
    chosen = (env.get("LANGFUSE_TRACING_ENVIRONMENT") or "").strip() or (
        "production" if (env.get("GITHUB_ACTIONS") or "").strip().lower() == "true" else "development"
    )
    return safe_environment(chosen)


def _release() -> str:
    try:
        return str(json.loads((Path(__file__).resolve().parents[2] / "package.json").read_text())["version"])
    except Exception:  # noqa: BLE001 - a missing version is only a label
        return "unknown"


def auth_header(config: Config) -> str:
    return "Basic " + base64.b64encode(f"{config.public_key}:{config.secret_key}".encode()).decode()


def post_json(config: Config, path: str, body: Any, post: Callable[..., Any], timeout: Any = SEND_TIMEOUT) -> bool:
    """True only when Langfuse accepted all of it. Never raises and never logs a response body."""
    try:
        headers = {"Authorization": auth_header(config), "Content-Type": "application/json"}
        if path == OTLP_PATH:
            headers["x-langfuse-ingestion-version"] = "4"
        response = post(config.base_url + path, data=json.dumps(body), headers=headers, timeout=timeout)
        status = int(getattr(response, "status_code", 0))
        if status < 200 or status >= 300:
            return False
        text = getattr(response, "text", "") or ""
        if not text:
            return True
        parsed = json.loads(text)
        if isinstance(parsed, dict):
            errors = parsed.get("errors")
            if isinstance(errors, list) and errors:
                return False
            partial = parsed.get("partialSuccess")
            if isinstance(partial, dict) and int(partial.get("rejectedSpans") or 0) > 0:
                return False
        return True
    except Exception:  # noqa: BLE001 - a tracer never breaks the job it traces
        return False


def otlp_body(*, trace_id: str, span_id: str, name: str, start_ms: int, end_ms: int, attributes: Mapping[str, Any], error: bool) -> dict[str, Any]:
    def attribute(key: str, value: Any) -> dict[str, Any]:
        if isinstance(value, list):
            return {"key": key, "value": {"arrayValue": {"values": [{"stringValue": v} for v in value]}}}
        return {"key": key, "value": {"stringValue": value}}

    return {
        "resourceSpans": [
            {
                "resource": {"attributes": [{"key": "service.name", "value": {"stringValue": SERVICE}}]},
                "scopeSpans": [
                    {
                        "scope": {"name": "lyra.langfuse", "version": "1"},
                        "spans": [
                            {
                                "traceId": trace_id,
                                "spanId": span_id,
                                "name": name,
                                "kind": 1,
                                "startTimeUnixNano": f"{int(start_ms)}000000",
                                "endTimeUnixNano": f"{int(end_ms)}000000",
                                "attributes": [attribute(k, v) for k, v in attributes.items()],
                                "status": {"code": 2 if error else 0},
                            }
                        ],
                    }
                ],
            }
        ]
    }


def score_batch(bodies: list[dict[str, Any]], *, trace_id: str, observation_id: str | None, environment: str, timestamp: str) -> dict[str, Any]:
    events = []
    for b in bodies:
        score_id = f"{trace_id}-{b['name']}"
        body: dict[str, Any] = {
            "id": score_id,
            "traceId": trace_id,
            "name": b["name"],
            "value": b["value"],
            "dataType": b["dataType"],
            "environment": environment,
        }
        if observation_id:
            body["observationId"] = observation_id
        if b.get("comment"):
            body["comment"] = b["comment"]
        events.append({"id": f"{score_id}-event-{timestamp}", "timestamp": timestamp, "type": "score-create", "body": body})
    return {"batch": events}


# --- The budget guard: same keys and rules as src/lib/ai/langfuse/budget.ts ----------------------


def month_key(now: datetime) -> str:
    return f"{PREFIX}units:{now.astimezone(timezone.utc).strftime('%Y-%m')}"


def sydney_day(now: datetime) -> str:
    return now.astimezone(SYDNEY).date().isoformat()


def day_key(day: str) -> str:
    return f"{PREFIX}day:{day}"


def budget_mode(used: int) -> str:
    if used >= HARD_UNITS:
        return "stopped"
    if used >= SOFT_UNITS:
        return "failures_only"
    return "all"


class MemoryStore:
    """This process's own count: used when Redis is not configured or does not answer."""

    def __init__(self) -> None:
        self.counters: dict[str, int] = {}
        self.hashes: dict[str, dict[str, int]] = {}

    def incr_by(self, key: str, by: int) -> int:
        self.counters[key] = self.counters.get(key, 0) + by
        return self.counters[key]

    def hincr_by(self, key: str, field: str, by: int) -> None:
        bucket = self.hashes.setdefault(key, {})
        bucket[field] = bucket.get(field, 0) + by

    def expire(self, key: str, seconds: int) -> None:
        return None


class UpstashStore:
    """The shared counter over Upstash REST, the same store src/lib/cache.ts and message_ledger.py use."""

    def __init__(self, url: str, token: str, post: Callable[..., Any]) -> None:
        self.url, self.token, self.post = url, token, post

    def _command(self, command: list[Any]) -> Any:
        response = self.post(self.url, json=command, headers={"Authorization": f"Bearer {self.token}"}, timeout=REDIS_TIMEOUT)
        response.raise_for_status()
        data = response.json()
        if isinstance(data, dict) and data.get("error"):
            raise RuntimeError("upstash error")
        return data.get("result") if isinstance(data, dict) else None

    def incr_by(self, key: str, by: int) -> int:
        return int(self._command(["INCRBY", key, by]))

    def hincr_by(self, key: str, field: str, by: int) -> None:
        self._command(["HINCRBY", key, field, by])

    def expire(self, key: str, seconds: int) -> None:
        self._command(["EXPIRE", key, seconds])


def store_from_env(env: Mapping[str, str], post: Callable[..., Any]) -> Any:
    url = ((env.get("UPSTASH_REDIS_REST_URL") or env.get("KV_REST_API_URL") or "").strip()).rstrip("/")
    token = (env.get("UPSTASH_REDIS_REST_TOKEN") or env.get("KV_REST_API_TOKEN") or "").strip()
    return UpstashStore(url, token, post) if url and token else None


def reserve_units(store: Any, fallback: MemoryStore, units: int, failure: bool, now: datetime) -> tuple[bool, str, int]:
    """(send, mode, used before) - one atomic INCRBY, given back when the guard says no."""
    key = month_key(now)
    active = store if store is not None else fallback
    try:
        after = active.incr_by(key, units)
    except Exception:  # noqa: BLE001 - Redis down: count in this process and carry on
        active = fallback
        after = fallback.incr_by(key, units)
    if after == units:
        try:
            active.expire(key, MONTH_TTL_SECONDS)
        except Exception:  # noqa: BLE001
            pass
    used = after - units
    mode = budget_mode(used)
    send = mode == "all" or (mode == "failures_only" and failure)
    if not send:
        try:
            active.incr_by(key, -units)
        except Exception:  # noqa: BLE001
            pass
    return send, mode, used


def record_day(store: Any, now: datetime, counts: Mapping[str, int]) -> None:
    if store is None:
        return
    key = day_key(sydney_day(now))
    try:
        for field in DAY_FIELDS:
            if counts.get(field):
                store.hincr_by(key, field, int(counts[field]))
        store.expire(key, DAY_TTL_SECONDS)
    except Exception:  # noqa: BLE001 - a rollup never stops a trace
        pass


# --- The tracer ----------------------------------------------------------------------------------


@dataclass(frozen=True)
class Delivery:
    trace_id: str
    result: str  # sent | send_failed | dropped_budget | dropped_optout | dropped_cap | nothing_to_send | inert:<why>
    units: int = 0


class Tracer:
    def __init__(
        self,
        *,
        env: Mapping[str, str] | None = None,
        post: Callable[..., Any] | None = None,
        store: Any = "auto",
        now: Callable[[], datetime] | None = None,
        timeout: Any = SEND_TIMEOUT,
        release: str | None = None,
        random_hex: Callable[[int], str] | None = None,
    ) -> None:
        self._env = env
        self._post = post
        self._store = store
        self._now = now or (lambda: datetime.now(timezone.utc))
        self._timeout = timeout
        self._release = release
        self._random_hex = random_hex or (lambda n: secrets.token_hex(n))
        self._fallback = MemoryStore()
        self.run_units = 0

    def _env_now(self) -> Mapping[str, str]:
        return os.environ if self._env is None else self._env

    def _post_fn(self) -> Callable[..., Any]:
        return self._post or requests.post

    def _store_for(self, env: Mapping[str, str]) -> Any:
        if self._store == "auto":
            return store_from_env(env, self._post_fn()) or self._fallback
        return self._store if self._store is not None else self._fallback

    def _deliver(self, env: Mapping[str, str], trace_id: str, at: datetime, units: int, failure: bool, counts: dict[str, int], sends: list[Callable[[], bool]]) -> Delivery:
        store = self._store_for(env)
        try:
            cap = int(float(env.get("LANGFUSE_RUN_UNIT_CAP") or 0))
        except ValueError:
            cap = 0
        if cap > 0 and self.run_units + units > cap:
            record_day(store, at, {"dropped_cap": 1})
            return Delivery(trace_id, "dropped_cap")
        send, _mode, _used = reserve_units(store, self._fallback, units, failure, at)
        if not send:
            record_day(store, at, {"dropped_budget": 1})
            return Delivery(trace_id, "dropped_budget")
        self.run_units += units
        ok = all([fn() for fn in sends])
        record_day(store, at, counts if ok else {**counts, "send_failed": 1})
        return Delivery(trace_id, "sent" if ok else "send_failed", units)

    def emit_generation(
        self,
        *,
        name: str,
        component: str,
        provider: str,
        model: str,
        latency_ms: float,
        outcome: str,
        input_tokens: int | None = None,
        output_tokens: int | None = None,
        reason: str | None = None,
        trace_id: str | None = None,
        session_id: str | None = None,
        prompt_version: str | None = None,
        cost_usd: float | None = None,
        reader_opted_out: bool = False,
        scores: Mapping[str, Any] | None = None,
        tags: list[str] | None = None,
        metadata: Mapping[str, Any] | None = None,
        ended_at: datetime | None = None,
    ) -> Delivery:
        tid = ""
        try:
            tid = normalize_trace_id(trace_id) or self._random_hex(16)
            env = self._env_now()
            config, why = read_config(env)
            if config is None:
                return Delivery(tid, f"inert:{why}")
            at = self._now()
            if reader_opted_out is True:
                record_day(self._store_for(env), at, {"dropped_optout": 1})
                return Delivery(tid, "dropped_optout")
            environment = environment_of(env)
            fields = {
                "name": name, "component": component, "provider": provider, "model": model,
                "latency_ms": latency_ms, "input_tokens": input_tokens, "output_tokens": output_tokens,
                "outcome": outcome, "reason": reason, "session_id": session_id,
                "prompt_version": prompt_version, "cost_usd": cost_usd, "tags": tags, "metadata": metadata,
            }
            attributes = span_attributes(fields, environment=environment, release=self._release or _release())
            bodies = score_bodies(scores)
            clean_outcome = normalize_outcome(outcome)
            span_id = self._random_hex(8)
            end = ended_at if isinstance(ended_at, datetime) else at
            end_ms = int(end.timestamp() * 1000)
            latency = max(0, int(math.floor((latency_ms if _is_number(latency_ms) else 0) + 0.5)))
            body = otlp_body(
                trace_id=tid, span_id=span_id, name=attributes["langfuse.trace.name"],
                start_ms=end_ms - latency, end_ms=end_ms, attributes=attributes, error=clean_outcome == "error",
            )
            post = self._post_fn()
            sends: list[Callable[[], bool]] = [lambda: post_json(config, OTLP_PATH, body, post, self._timeout)]
            if bodies:
                batch = score_batch(bodies, trace_id=tid, observation_id=span_id, environment=environment, timestamp=_iso(at))
                sends.append(lambda: post_json(config, INGESTION_PATH, batch, post, self._timeout))
            units = GENERATION_UNITS + len(bodies)
            counts = {"units": units, "generations": 1, "scores": len(bodies)}
            return self._deliver(env, tid, at, units, is_failure(clean_outcome, bodies), counts, sends)
        except Exception:  # noqa: BLE001 - a tracer never breaks the job it traces
            return Delivery(tid or secrets.token_hex(16), "send_failed")

    def emit_scores(
        self,
        trace_id: str,
        scores: Mapping[str, Any],
        *,
        comment: str | None = None,
        reader_opted_out: bool = False,
        observation_id: str | None = None,
    ) -> Delivery:
        tid = ""
        try:
            tid = normalize_trace_id(trace_id) or ""
            if not tid:
                return Delivery("", "nothing_to_send")
            env = self._env_now()
            config, why = read_config(env)
            if config is None:
                return Delivery(tid, f"inert:{why}")
            at = self._now()
            if reader_opted_out is True:
                record_day(self._store_for(env), at, {"dropped_optout": 1})
                return Delivery(tid, "dropped_optout")
            bodies = score_bodies(scores, comment)
            if not bodies:
                return Delivery(tid, "nothing_to_send")
            observation = observation_id if isinstance(observation_id, str) and HEX16.fullmatch(observation_id) else None
            batch = score_batch(bodies, trace_id=tid, observation_id=observation, environment=environment_of(env), timestamp=_iso(at))
            post = self._post_fn()
            send = lambda: post_json(config, INGESTION_PATH, batch, post, self._timeout)  # noqa: E731
            counts = {"units": len(bodies), "scores": len(bodies)}
            return self._deliver(env, tid, at, len(bodies), scores_fail(bodies), counts, [send])
        except Exception:  # noqa: BLE001
            return Delivery(tid, "send_failed")


def _iso(at: datetime) -> str:
    return at.astimezone(timezone.utc).isoformat(timespec="milliseconds").replace("+00:00", "Z")


_TRACER = Tracer()


def trace_generation(**kwargs: Any) -> str:
    """Trace one model call; returns the 32-hex trace id to score it later. Never raises."""
    try:
        return _TRACER.emit_generation(**kwargs).trace_id
    except Exception:  # noqa: BLE001 - even a wrong keyword never breaks the job
        return secrets.token_hex(16)


def score_trace(trace_id: str, scores: Mapping[str, Any], *, comment: str | None = None, reader_opted_out: bool = False) -> bool:
    """Score a trace: accuracy, faithfulness and zest 0 to 1, guard_pass true or false. True when sent."""
    try:
        return _TRACER.emit_scores(trace_id, scores, comment=comment, reader_opted_out=reader_opted_out).result == "sent"
    except Exception:  # noqa: BLE001
        return False


def langfuse_status(env: Mapping[str, str] | None = None) -> dict[str, Any]:
    """Whether tracing is on here, and why not when it is not. Never includes a key."""
    config, why = read_config(env)
    return {"connected": config is not None, "reason": why, "host": config.base_url if config else None}
