"""Whether a paid worker may run: the switch file decides.

`src/lib/ai/ai-components.json` is the one switch for who answers each AI component. The paid
workers - the Daily Read, the AI Briefing and the Content Review - call a model Lyra pays for, so
each of their workflows asks this module first and runs only when the switch sets its component
to `paid`. Anything else skips the run with one plain line saying why.

The file is read the way the app reads it (`readComponent` in src/lib/ai/components.ts):
  * `open` is always allowed; a mode outside the component's `allows` reads as `open`;
  * a worker has no reader, so `byok` is never usable for one and reads as `open`;
  * a missing or unreadable file, or a component not in it, reads as `open`.
Every doubt reads as `open`, and `open` never spends Lyra's money, so a broken file skips the run.

    python -m workers.stock_scanner.ai_switch daily_read --title "Daily Read"

prints the decision, adds it to the run summary and writes `run=true` or `run=false` to
$GITHUB_OUTPUT. It needs nothing beyond the standard library, so a workflow can ask before it
installs anything.
"""

from __future__ import annotations

import argparse
import json
import os
import sys
from collections.abc import Mapping
from dataclasses import dataclass
from pathlib import Path
from typing import Any

SWITCH_FILE = "src/lib/ai/ai-components.json"
SWITCH_PATH = Path(__file__).resolve().parents[2] / SWITCH_FILE
MODES = ("open", "paid", "byok")


@dataclass(frozen=True)
class Switch:
    component: str
    mode: str  # what the switch means for this component, after the app's reading rules
    written: str | None  # the mode as the file writes it, or None when the file or entry is missing
    readable: bool  # False when the file could not be read or parsed


def read_entry(raw: Any) -> str:
    """One entry's mode, cleaned exactly as the app's readComponent cleans it."""
    entry = raw if isinstance(raw, Mapping) else {}
    allows = [mode for mode in entry.get("allows") or [] if mode in MODES] if isinstance(entry.get("allows"), list) else []
    allowed = allows if "open" in allows else ["open", *allows]
    usable = [mode for mode in allowed if mode != "byok"] if entry.get("runs") == "worker" else allowed
    mode = entry.get("mode")
    return mode if isinstance(mode, str) and mode in MODES and mode in usable else "open"


def switch_for(component: str, path: Path = SWITCH_PATH) -> Switch:
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return Switch(component, "open", None, readable=False)
    components = data.get("components") if isinstance(data, Mapping) else None
    raw = components.get(component) if isinstance(components, Mapping) else None
    if raw is None:
        return Switch(component, "open", None, readable=True)
    written = raw.get("mode") if isinstance(raw, Mapping) and isinstance(raw.get("mode"), str) else None
    return Switch(component, read_entry(raw), written, readable=True)


def decision(switch: Switch, *, needs: str, title: str) -> tuple[bool, str]:
    """Whether the run goes, and the one line that says why."""
    if switch.mode == needs:
        return True, f"{title} runs: {SWITCH_FILE} sets {switch.component} to {needs}."
    if not switch.readable:
        why = f"{SWITCH_FILE} could not be read, which counts as open"
    elif switch.written is None:
        why = f"{SWITCH_FILE} does not list {switch.component}, which counts as open"
    elif switch.written != switch.mode:
        why = f"{SWITCH_FILE} sets {switch.component} to {switch.written}, which it does not allow here, so it counts as {switch.mode}"
    else:
        why = f"{SWITCH_FILE} sets {switch.component} to {switch.mode}"
    return False, f"{title} is skipped: {why}. This run uses a model Lyra pays for, so it runs only when the switch sets {switch.component} to {needs}."


def _append(path: str | None, text: str) -> None:
    if not path:
        return
    with open(path, "a", encoding="utf-8") as handle:
        handle.write(text)


def main(argv: list[str] | None = None, env: Mapping[str, str] | None = None, path: Path = SWITCH_PATH) -> int:
    parser = argparse.ArgumentParser(description="Whether the switch file lets a paid worker run.")
    parser.add_argument("component", help="the component's id in the switch file, for example daily_read")
    parser.add_argument("--title", default=None, help="the workflow's name, for the log line")
    parser.add_argument("--needs", default="paid", choices=MODES, help="the mode the run needs (default paid)")
    args = parser.parse_args(argv)
    env = os.environ if env is None else env
    goes, line = decision(switch_for(args.component, path), needs=args.needs, title=args.title or args.component)
    print(line)
    _append(env.get("GITHUB_STEP_SUMMARY"), line + "\n")
    _append(env.get("GITHUB_OUTPUT"), f"run={'true' if goes else 'false'}\n")
    return 0


if __name__ == "__main__":
    sys.exit(main())
