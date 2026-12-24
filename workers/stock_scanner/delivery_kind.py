"""What kind of failure a send was. The Python twin of src/lib/notifications/delivery-kind.ts.

  refused_retry   the provider said "not now", or was never reached; one more try is safe
  refused_final   the provider said no and will again (blocked, chat gone, too long)
  unknown         no clear answer came back, so the message may have arrived; never sent again

Anything that cannot be proven never to have left is unknown. Standard library only, so any worker
can import it. OFF unless DELIVERY_RECOVERY is `on`.
"""

from __future__ import annotations

import os
import re

KINDS = ("refused_retry", "refused_final", "unknown")

_TAG = re.compile(r"^\[(refused_retry|refused_final|unknown)\] ")
_STATUS = re.compile(r"(?:sendMessage|HTTP) (\d{3})\b")


def recovery_on(env: dict[str, str] | None = None) -> bool:
    return (os.environ if env is None else env).get("DELIVERY_RECOVERY", "").strip().lower() == "on"


def tag_reason(kind: str, reason: str | None) -> str:
    """The stored reason: the kind first, then the sender's own words."""
    text = _TAG.sub("", reason or "").strip()
    return f"[{kind}] {text or 'no reason given'}"


def tagged_kind(reason: str | None) -> str | None:
    """The kind a row was written with, or None for a row from before the switch."""
    match = _TAG.match(reason or "")
    return match.group(1) if match else None


def kind_of(reason: str | None) -> str:
    """The kind a stored failure carries. An untagged row is read from the sender's words where they
    are plain, and is unknown otherwise: never "safe to retry" by guess."""
    text = reason or ""
    tagged = tagged_kind(text)
    if tagged:
        return tagged
    if re.search(r"\bnot sent\b|are required$", text):
        return "refused_final"
    status = _STATUS.search(text)
    if status and status.group(1) == "429":
        return "refused_retry"
    if status and status.group(1).startswith("4"):
        return "refused_final"
    return "unknown"
