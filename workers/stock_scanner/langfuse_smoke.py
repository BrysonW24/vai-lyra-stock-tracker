"""Langfuse smoke check, run by hand from .github/workflows/langfuse-smoke.yml.

Three steps, each reported on its own line, never with a key in it:

  1. Score configs: creates any of contracts/langfuse/score-configs.json that the project lacks, by
     name. One that exists is left as it is (never edited, never archived).
  2. One synthetic generation and its four scores through the real tracer (langfuse_trace.Tracer),
     about 6 of the month's 50,000 units. Metadata only, like every trace: component "smoke", model
     "synthetic", no prompt and no answer.
  3. Reads that trace back from the public API until it shows up (ingestion is asynchronous), up to
     READ_ATTEMPTS tries.

Exit 0 only when all three worked. Usage: python -m workers.stock_scanner.langfuse_smoke
"""

from __future__ import annotations

import json
import os
import sys
import time
from pathlib import Path
from typing import Any, Callable, Mapping

import requests

from workers.stock_scanner.langfuse_trace import Config, Tracer, auth_header, read_config

CONFIGS_PATH = Path(__file__).resolve().parents[2] / "contracts" / "langfuse" / "score-configs.json"
READ_ATTEMPTS = 9
READ_WAIT_SECONDS = 10
TIMEOUT = (3.0, 10.0)
SMOKE_SCORES = {"accuracy": 1.0, "faithfulness": 1.0, "zest": 1.0, "guard_pass": True}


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


def read_back(config: Config, trace_id: str, get: Callable[..., Any], sleep: Callable[[float], Any]) -> dict[str, Any] | None:
    """The trace as Langfuse stores it, or None when it never showed up."""
    for attempt in range(READ_ATTEMPTS):
        if attempt:
            sleep(READ_WAIT_SECONDS)
        try:
            response = get(f"{config.base_url}/api/public/traces/{trace_id}", headers=_headers(config), timeout=TIMEOUT)
        except requests.RequestException:
            continue
        if getattr(response, "status_code", 0) == 200:
            body = response.json()
            if isinstance(body, dict) and body.get("id") == trace_id:
                return body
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

    try:
        configs_ok, created = ensure_score_configs(config, get, post)
    except Exception:  # noqa: BLE001 - reported as a failed step, never with the response body
        configs_ok, created = False, []
    out(f"langfuse-smoke: score configs {'ok' if configs_ok else 'FAILED'} (created: {', '.join(created) or 'none'})")

    delivery = Tracer(env=env, post=post).emit_generation(
        name="smoke.check", component="smoke", provider="none", model="synthetic", latency_ms=1,
        input_tokens=1, output_tokens=1, outcome="ok", scores=SMOKE_SCORES, tags=["smoke"],
    )
    out(f"langfuse-smoke: trace {delivery.trace_id} {delivery.result} ({delivery.units} units)")
    if delivery.result != "sent":
        return 1

    stored = read_back(config, delivery.trace_id, get, sleep)
    if stored is None:
        out(f"langfuse-smoke: trace {delivery.trace_id} NOT readable after {READ_ATTEMPTS} tries")
        return 1
    scores = sorted(s.get("name", "?") for s in stored.get("scores") or [] if isinstance(s, dict))
    out(f"langfuse-smoke: read back {stored.get('name')} in {stored.get('environment')}, scores: {', '.join(scores) or 'none yet'}")
    return 0 if configs_ok else 1


if __name__ == "__main__":
    sys.exit(main())
