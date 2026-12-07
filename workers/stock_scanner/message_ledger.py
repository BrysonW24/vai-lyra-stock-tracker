"""Counts of what the workers send, in the same Redis ledger the web app writes
(src/lib/messaging/ledger.ts): day, message type, channel, outcome. Never who and never the words.

Needs UPSTASH_REDIS_REST_URL and UPSTASH_REDIS_REST_TOKEN in the job's environment; without them
nothing is counted. A ledger that cannot be written never stops a message.
"""

from __future__ import annotations

import os
from datetime import datetime, timezone
from typing import Any

import requests

PREFIX = "lyra:msg:"
LEDGER_DAYS = 120
_METRICS = {"sent": "accepted", "failed": "failed", "unsubscribed": "switched_off"}


def count_send(message_type: str, channel: str, status: str, *, post_fn: Any = None) -> bool:
    """Count one person's copy. `status` is the sender's own: sent, failed or unsubscribed; anything else (skipped) is not a send."""
    metric = _METRICS.get(status)
    url = (os.environ.get("UPSTASH_REDIS_REST_URL") or os.environ.get("KV_REST_API_URL") or "").strip().rstrip("/")
    token = (os.environ.get("UPSTASH_REDIS_REST_TOKEN") or os.environ.get("KV_REST_API_TOKEN") or "").strip()
    if not metric or not url or not token:
        return False
    key = f"{PREFIX}{datetime.now(timezone.utc).date().isoformat()}"
    field = f"{message_type}|{channel}|{metric}|all|code"
    try:
        post = post_fn or requests.post
        headers = {"Authorization": f"Bearer {token}"}
        for command in (["HINCRBY", key, field, 1], ["EXPIRE", key, LEDGER_DAYS * 86_400]):
            post(url, json=command, headers=headers, timeout=3).raise_for_status()
    except Exception:  # noqa: BLE001 - counting is never worth failing a delivery
        return False
    return True
