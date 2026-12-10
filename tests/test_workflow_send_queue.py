"""Every workflow job that runs a send-queue-aware worker must pass ENABLE_SEND_QUEUE.

send_queue.open_queue() reads ENABLE_SEND_QUEUE from the environment and is OFF unless it is true. Setting the
repository variable does nothing for a job that does not hand it on: the nightly digest ran without the exactly-once
queue for exactly that reason. A sender is "queue-aware" when its module imports send_queue; the list is read from
the code, so a new queue-aware sender is covered the day it is written.
"""

from __future__ import annotations

import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
WORKFLOWS = ROOT / ".github" / "workflows"
WORKERS = ROOT / "workers" / "stock_scanner"
RUN_MODULE = re.compile(r"python3? -m workers\.stock_scanner\.([a-z_0-9]+)")


def queue_aware_modules() -> set[str]:
    found = set()
    for path in WORKERS.glob("*.py"):
        if path.stem == "send_queue":
            continue
        if re.search(r"^from workers\.stock_scanner\.send_queue import|^import workers\.stock_scanner\.send_queue", path.read_text(), re.M):
            found.add(path.stem)
    return found


def jobs(text: str) -> dict[str, str]:
    """Job name -> its YAML text (job entries sit at two-space indent under `jobs:`)."""
    lines = text.splitlines()
    try:
        start = next(i for i, line in enumerate(lines) if line.startswith("jobs:"))
    except StopIteration:
        return {}
    out: dict[str, list[str]] = {}
    current = None
    for line in lines[start + 1 :]:
        match = re.match(r"^  ([A-Za-z0-9_-]+):\s*$", line)
        if match:
            current = match.group(1)
            out[current] = []
        elif current is not None:
            out[current].append(line)
    return {name: "\n".join(body) for name, body in out.items()}


# An env KEY (not a comment, not a bare mention) whose value reads the repository variable.
PASSES_VARIABLE = re.compile(r"^\s*ENABLE_SEND_QUEUE:\s*.*\$\{\{[^}]*\bvars\.ENABLE_SEND_QUEUE\b[^}]*\}\}", re.M)


def passes_variable(job_text: str) -> bool:
    return PASSES_VARIABLE.search(job_text) is not None


def test_what_counts_as_passing_the_variable() -> None:
    good = "    env:\n      ENABLE_SEND_QUEUE: ${{ vars.ENABLE_SEND_QUEUE || 'false' }}\n"
    assert passes_variable(good)
    assert passes_variable("        env:\n          ENABLE_SEND_QUEUE: ${{ vars.ENABLE_SEND_QUEUE }}\n")
    # A comment that names it, or a value hardcoded in the file, switches nothing on.
    assert not passes_variable("    # ENABLE_SEND_QUEUE: ${{ vars.ENABLE_SEND_QUEUE }}\n    env: {}\n")
    assert not passes_variable("    # remember to pass ENABLE_SEND_QUEUE here\n")
    assert not passes_variable("    env:\n      ENABLE_SEND_QUEUE: 'false'\n")
    assert not passes_variable("    env:\n      ENABLE_SEND_QUEUE: 'true'\n")
    assert not passes_variable("    env:\n      ENABLE_SEND_QUEUE: ${{ secrets.SOMETHING_ELSE }}\n")
    assert not passes_variable("    env:\n      OTHER: ${{ vars.ENABLE_SEND_QUEUE }}\n")  # wrong key


def test_the_aware_senders_are_found() -> None:
    # If this list ever comes back empty the guard below would pass for the wrong reason.
    assert {"digest_job", "reader_guide", "delivery_canary", "review_job"} <= queue_aware_modules()


def test_every_job_that_runs_a_queue_aware_sender_passes_the_variable() -> None:
    aware = queue_aware_modules()
    missing = []
    ran = 0
    for workflow in sorted(WORKFLOWS.glob("*.yml")):
        for name, body in jobs(workflow.read_text()).items():
            senders = sorted(m for m in RUN_MODULE.findall(body) if m in aware)
            if not senders:
                continue
            ran += 1
            if not passes_variable(body):
                missing.append(f"{workflow.name} job '{name}' runs {', '.join(senders)} without an env key ENABLE_SEND_QUEUE whose value reads vars.ENABLE_SEND_QUEUE")
    assert ran >= 3, "found too few jobs that run a queue-aware sender; the parser has drifted"
    assert not missing, "\n".join(missing)
