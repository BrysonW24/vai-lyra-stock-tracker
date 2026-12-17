"""Langfuse smoke check, run by hand from .github/workflows/langfuse-smoke.yml.

Three steps, each reported on its own line, never with a key in it:

  1. Score configs: creates any of contracts/langfuse/score-configs.json that the project lacks, by
     name. One that exists is left as it is (never edited, never archived).
  2. One synthetic generation and its four scores through the real tracer (langfuse_trace.Tracer),
     about 6 of the month's 50,000 units. Metadata only, like every trace: component "smoke", model
     "synthetic", no prompt and no answer.
  3. Reads that generation back from the v2 observations API until it shows up (ingestion is
     asynchronous): READ_ATTEMPTS tries, READ_WAIT_SECONDS apart, so at most 165 seconds of waiting.
     Spans sent with x-langfuse-ingestion-version 4 go straight to Langfuse's events table, which is
     what the v2 observations API reads. The legacy GET /api/public/traces/{id} reads the old traces
     table and answers 404 on a v4 events-only project, so it is only a fallback for a Langfuse
     without the v2 API.

Every HTTP call is reported as its path, status and a short error class (never a body, never a
header), with a key-shape check up front (swapped, quoted or mistyped keys) that never prints a key.
When the configured host refuses the keys, the other Langfuse Cloud regions are asked whether the
keys belong to them, so a wrong region reads differently from a wrong key.

Exit 0 only when all three worked. Usage: python -m workers.stock_scanner.langfuse_smoke
"""

from __future__ import annotations

import json
import os
import sys
import time
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any, Callable, Mapping
from urllib.parse import urlsplit

import requests

from workers.stock_scanner.langfuse_trace import Config, Tracer, auth_header, read_config

CONFIGS_PATH = Path(__file__).resolve().parents[2] / "contracts" / "langfuse" / "score-configs.json"
READ_ATTEMPTS = 12
READ_WAIT_SECONDS = 15  # 11 waits x 15 s = 165 s at most
OBSERVATIONS_PATH = "/api/public/v2/observations"
TIMEOUT = (3.0, 10.0)
SMOKE_SCORES = {"accuracy": 1.0, "faithfulness": 1.0, "zest": 1.0, "guard_pass": True}
# Langfuse Cloud regions, asked (read-only) only when the configured host answers 401.
CLOUD_HOSTS = (
    "https://jp.cloud.langfuse.com",
    "https://cloud.langfuse.com",
    "https://us.cloud.langfuse.com",
    "https://hipaa.cloud.langfuse.com",
)
_QUOTES = ("\"", "'")


def status_class(status: int) -> str:
    """A short reason for an HTTP status, so a log line says what kind of failure it was."""
    if 200 <= status < 300:
        return "accepted"
    if status == 401:
        return "unauthorized: the key pair is wrong, swapped, revoked, or from another project or region"
    if status == 403:
        return "forbidden: these keys may not do this"
    if status == 404:
        return "not found: wrong host or path"
    if status in (400, 422):
        return "payload rejected"
    if status == 413:
        return "payload too large"
    if status == 429:
        return "rate limited"
    if status >= 500:
        return "Langfuse server error"
    return "unexpected status"


def _rejected(response: Any) -> str:
    """Counts of items Langfuse turned down inside an accepted reply. Never a message or a body."""
    try:
        parsed = json.loads(getattr(response, "text", "") or "{}")
    except Exception:  # noqa: BLE001 - an unreadable reply is reported by its status alone
        return ""
    if not isinstance(parsed, dict):
        return ""
    notes = []
    errors = parsed.get("errors")
    if isinstance(errors, list) and errors:
        statuses = sorted({str(e.get("status")) for e in errors if isinstance(e, dict) and e.get("status") is not None})
        notes.append(f"{len(errors)} item(s) rejected" + (f" ({', '.join(statuses)})" if statuses else ""))
    partial = parsed.get("partialSuccess")
    if isinstance(partial, dict) and int(partial.get("rejectedSpans") or 0) > 0:
        notes.append(f"{int(partial['rejectedSpans'])} span(s) rejected")
    return ", ".join(notes)


class Recorder:
    """Wraps get and post and keeps one line per call: method, path, status and error class."""

    def __init__(self, get: Callable[..., Any], post: Callable[..., Any]):
        self._get, self._post = get, post
        self.lines: list[str] = []
        self.statuses: list[int] = []

    def _call(self, method: str, fn: Callable[..., Any], url: str, *args: Any, **kwargs: Any) -> Any:
        path = urlsplit(url).path
        try:
            response = fn(url, *args, **kwargs)
        except Exception as error:
            self.lines.append(f"{method} {path} -> {type(error).__name__}")
            raise
        status = int(getattr(response, "status_code", 0) or 0)
        self.statuses.append(status)
        rejected = _rejected(response) if 200 <= status < 300 else ""
        self.lines.append(f"{method} {path} -> {status} {status_class(status)}" + (f", {rejected}" if rejected else ""))
        return response

    def get(self, url: str, *args: Any, **kwargs: Any) -> Any:
        return self._call("GET", self._get, url, *args, **kwargs)

    def post(self, url: str, *args: Any, **kwargs: Any) -> Any:
        return self._call("POST", self._post, url, *args, **kwargs)

    def take(self) -> list[str]:
        lines, self.lines = self.lines, []
        return lines


def key_shape(config: Config) -> str:
    """Whether the keys look like Langfuse keys. Prints at most the public key's last 4 characters."""
    public, secret = config.public_key, config.secret_key
    notes = []
    if public.startswith("sk-lf-") and secret.startswith("pk-lf-"):
        notes.append("SWAPPED: LANGFUSE_PUBLIC_KEY holds the secret key and LANGFUSE_SECRET_KEY the public one")
    else:
        if not public.startswith("pk-lf-"):
            notes.append("LANGFUSE_PUBLIC_KEY does not start with pk-lf-")
        if not secret.startswith("sk-lf-"):
            notes.append("LANGFUSE_SECRET_KEY does not start with sk-lf-")
    for name, value in (("LANGFUSE_PUBLIC_KEY", public), ("LANGFUSE_SECRET_KEY", secret)):
        if value.startswith(_QUOTES) or value.endswith(_QUOTES):
            notes.append(f"{name} is wrapped in quotes")
        if any(ch.isspace() for ch in value):
            notes.append(f"{name} has a space or line break inside")
    tail = f"public key ends ...{public[-4:]}, " if public.startswith("pk-lf-") else ""
    return f"keys {'look right' if not notes else '; '.join(notes)} ({tail}lengths {len(public)} and {len(secret)})"


def key_home(config: Config, get: Callable[..., Any]) -> str:
    """Which Langfuse Cloud region accepts these keys, asked only after the configured host said 401."""
    for host in CLOUD_HOSTS:
        if host == config.base_url:
            continue
        try:
            response = get(f"{host}/api/public/projects", headers=_headers(config), timeout=TIMEOUT)
            if getattr(response, "status_code", 0) != 200:
                continue
            rows = (response.json() or {}).get("data") or []
            name = next((r.get("name") for r in rows if isinstance(r, dict) and isinstance(r.get("name"), str)), "unnamed")
        except Exception:  # noqa: BLE001 - a diagnosis never breaks the smoke
            continue
        return f"the keys work on {host} (project {name}), not on {config.base_url}: the keys come from another region"
    return "no Langfuse Cloud region accepts these keys: they are mistyped, revoked, or not a pair from one project"


def wanted_configs() -> list[dict[str, Any]]:
    return list(json.loads(CONFIGS_PATH.read_text())["configs"])


def _headers(config: Config) -> dict[str, str]:
    return {"Authorization": auth_header(config), "Content-Type": "application/json"}


def existing_config_names(config: Config, get: Callable[..., Any]) -> set[str] | None:
    """Names of the project's score configs that are not archived, or None when Langfuse would not say."""
    names: set[str] = set()
    for page in range(1, 11):
        response = get(f"{config.base_url}/api/public/score-configs", params={"page": page, "limit": 100}, headers=_headers(config), timeout=TIMEOUT)
        if getattr(response, "status_code", 0) != 200:
            return None
        body = response.json()
        for row in body.get("data") or []:
            if isinstance(row, dict) and isinstance(row.get("name"), str) and not row.get("isArchived"):
                names.add(row["name"])
        if page >= int((body.get("meta") or {}).get("totalPages") or 1):
            break
    return names


def ensure_score_configs(config: Config, get: Callable[..., Any], post: Callable[..., Any]) -> tuple[bool, list[str]]:
    """(all present, names created this run)."""
    have = existing_config_names(config, get)
    if have is None:
        return False, []
    created: list[str] = []
    ok = True
    for spec in wanted_configs():
        if spec["name"] in have:
            continue
        response = post(f"{config.base_url}/api/public/score-configs", data=json.dumps(spec), headers=_headers(config), timeout=TIMEOUT)
        if 200 <= int(getattr(response, "status_code", 0)) < 300:
            created.append(spec["name"])
        else:
            ok = False
    return ok, created


def _iso(moment: datetime) -> str:
    return moment.astimezone(timezone.utc).isoformat(timespec="seconds").replace("+00:00", "Z")


def read_back(
    config: Config, trace_id: str, get: Callable[..., Any], sleep: Callable[[float], Any], *, sent_at: datetime
) -> dict[str, Any] | None:
    """The smoke generation as Langfuse stores it, or None when it never showed up."""
    params = {
        "traceId": trace_id,
        "fromStartTime": _iso(sent_at - timedelta(minutes=10)),
        "toStartTime": _iso(sent_at + timedelta(minutes=30)),
        "fields": "core,basic",
        "limit": 10,
    }
    for attempt in range(READ_ATTEMPTS):
        if attempt:
            sleep(READ_WAIT_SECONDS)
        try:
            response = get(f"{config.base_url}{OBSERVATIONS_PATH}", params=params, headers=_headers(config), timeout=TIMEOUT)
            status = getattr(response, "status_code", 0)
            if status == 200:
                rows = (response.json() or {}).get("data") or []
                found = next((r for r in rows if isinstance(r, dict) and r.get("traceId") == trace_id), None)
                if found is not None:
                    return found
            elif status == 404:
                legacy = get(f"{config.base_url}/api/public/traces/{trace_id}", headers=_headers(config), timeout=TIMEOUT)
                if getattr(legacy, "status_code", 0) == 200:
                    body = legacy.json()
                    if isinstance(body, dict) and body.get("id") == trace_id:
                        return {"traceId": trace_id, "name": body.get("name"), "environment": body.get("environment"), "type": "TRACE"}
        except requests.RequestException:
            continue
    return None


def main(
    env: Mapping[str, str] | None = None,
    get: Callable[..., Any] = requests.get,
    post: Callable[..., Any] = requests.post,
    sleep: Callable[[float], Any] = time.sleep,
    out: Callable[[str], Any] = print,
) -> int:
    env = os.environ if env is None else env
    config, why = read_config(env)
    if config is None:
        out(f"langfuse-smoke: not configured ({why}); set LANGFUSE_BASE_URL, LANGFUSE_PUBLIC_KEY and LANGFUSE_SECRET_KEY")
        return 1
    out(f"langfuse-smoke: host {config.base_url}")
    out(f"langfuse-smoke: {key_shape(config)}")
    calls = Recorder(get, post)

    def report_calls() -> None:
        for line in calls.take():
            out(f"langfuse-smoke:   {line}")

    try:
        configs_ok, created = ensure_score_configs(config, calls.get, calls.post)
    except Exception:  # noqa: BLE001 - reported as a failed step, never with the response body
        configs_ok, created = False, []
    out(f"langfuse-smoke: score configs {'ok' if configs_ok else 'FAILED'} (created: {', '.join(created) or 'none'})")
    report_calls()

    sent_at = datetime.now(timezone.utc)
    delivery = Tracer(env=env, post=calls.post).emit_generation(
        name="smoke.check", component="smoke", provider="none", model="synthetic", latency_ms=1,
        input_tokens=1, output_tokens=1, outcome="ok", scores=SMOKE_SCORES, tags=["smoke"],
    )
    out(f"langfuse-smoke: trace {delivery.trace_id} {delivery.result} ({delivery.units} units)")
    report_calls()
    if 401 in calls.statuses:
        out(f"langfuse-smoke: {key_home(config, get)}")
    if delivery.result != "sent":
        return 1

    stored = read_back(config, delivery.trace_id, calls.get, sleep, sent_at=sent_at)
    reads = calls.take()
    if stored is None:
        last = f"; last read {reads[-1]}" if reads else ""
        out(f"langfuse-smoke: trace {delivery.trace_id} NOT readable after {READ_ATTEMPTS} tries{last}")
        return 1
    out(f"langfuse-smoke: read back {stored.get('name')} ({stored.get('type')}) in {stored.get('environment')} after {len(reads)} read(s)")
    return 0 if configs_ok else 1


if __name__ == "__main__":
    sys.exit(main())
