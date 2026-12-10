"""Row 323: a workflow that runs a sender which counts into the messaging ledger must hand it the
Upstash pair. message_ledger.count_send reads UPSTASH_REDIS_REST_URL / _TOKEN from the job's environment
and quietly counts nothing without them, so a workflow that forgets them looks fine and records nothing.
The secrets themselves are the founder's to set; passing an unset one is a no-op."""

from __future__ import annotations

import re
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
PACKAGE = ROOT / "workers" / "stock_scanner"
WORKFLOWS = ROOT / ".github" / "workflows"


def _counting_modules() -> set[str]:
    return {
        path.stem
        for path in PACKAGE.glob("*.py")
        if path.stem not in {"message_ledger", "scheduled_send"}
        # scheduled_send is where the morning guide, evening read and AI briefing now count; whoever imports it counts.
        and any(marker in path.read_text(encoding="utf-8") for marker in ("message_ledger import", "scheduled_send import"))
    }


def test_there_are_counting_senders_to_guard():
    assert {"main", "morning_guide", "daily_read", "ai_briefing"} <= _counting_modules()


def test_every_workflow_running_a_counting_sender_passes_the_upstash_pair():
    counting = _counting_modules()
    missing: list[str] = []
    for workflow in sorted(WORKFLOWS.glob("*.yml")):
        text = workflow.read_text(encoding="utf-8")
        ran = set(re.findall(r"python -m workers\.stock_scanner\.(\w+)", text)) & counting
        if not ran:
            continue
        for name in ("UPSTASH_REDIS_REST_URL", "UPSTASH_REDIS_REST_TOKEN"):
            if f"{name}: ${{{{ secrets.{name} }}}}" not in text:
                missing.append(f"{workflow.name}: runs {sorted(ran)} but does not pass {name}")
    assert not missing, "\n".join(missing)
