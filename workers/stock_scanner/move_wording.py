"""Makes a move read properly in a sentence a model wrote: "led that group with up 6.6%" becomes
"led that group, up 6.6%". Only the joining words change, never the figure or its direction.

The rules live in contracts/guardrails/move-wording.json, shared with src/lib/ai/guardrails/move-wording.ts."""

from __future__ import annotations

import json
import re
from pathlib import Path

CONTRACT_PATH = Path(__file__).resolve().parents[2] / "contracts" / "guardrails" / "move-wording.json"

# "up 60% of names" is a share of something, not a move.
_MOVE = r"(up|down)\s+([0-9]+(?:\.[0-9]+)?%)(?!\s+of\b)"
# "flat" is a move only where the thought ends there: "flat volume" is about something else.
_FLAT = r"(flat|unchanged)(?=[.,;:!?)]|$|\s+on average)"


def _compiled() -> list[tuple[re.Pattern[str], re.Pattern[str], dict[str, str]]]:
    rules = json.loads(CONTRACT_PATH.read_text(encoding="utf-8"))["rules"]
    found = []
    for rule in rules:
        edge = "" if rule["before"].startswith(",") else r"\b"
        tail = r"(?:\s+on average)?" if rule.get("tail") == "average" else ""
        found.append((re.compile(f"{edge}({rule['before']})\\s+{_MOVE}{tail}"), re.compile(f"{edge}({rule['before']})\\s+{_FLAT}{tail}"), rule))
    return found


_RULES = _compiled()


def _written(template: str, before: str, word: str, figure: str) -> str:
    text = template.replace("{b}", before).replace("{w}", word).replace("{n}", figure)
    return text[0].upper() + text[1:] if before[0].isupper() else text


def move_wording(text: str) -> str:
    """`text` with every move joined to its sentence properly."""
    for move, flat, rule in _RULES:
        text = move.sub(lambda m: _written(rule[m[2]], m[1], m[2], m[3]) if m[2] in rule else m[0], text)
        if "flat" in rule:
            text = flat.sub(lambda m: _written(rule["flat"], m[1], m[2], ""), text)
    return text
