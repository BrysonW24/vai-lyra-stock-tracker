"""The paid workers run only when the switch file sets their component to paid."""
from __future__ import annotations

import json
import subprocess
import sys
from pathlib import Path

import pytest

from workers.stock_scanner import ai_switch

ROOT = Path(__file__).resolve().parents[1]
PAID_WORKERS = {"daily_read": "Daily Read", "evening_briefing": "AI Briefing", "content_review": "Content Review"}


def _switch_file(tmp_path: Path, components: dict) -> Path:
    path = tmp_path / "ai-components.json"
    path.write_text(json.dumps({"components": components}), encoding="utf-8")
    return path


def _run(tmp_path: Path, argv: list[str], path: Path) -> tuple[str, str, str]:
    output, summary = tmp_path / "output", tmp_path / "summary"
    ai_switch.main(argv, env={"GITHUB_OUTPUT": str(output), "GITHUB_STEP_SUMMARY": str(summary)}, path=path)
    return output.read_text(encoding="utf-8"), summary.read_text(encoding="utf-8"), argv[0]


@pytest.mark.parametrize("component, title", PAID_WORKERS.items())
def test_with_the_switch_file_as_it_ships_every_paid_worker_is_skipped(tmp_path, capsys, component, title):
    output, summary, _ = _run(tmp_path, [component, "--title", title], ai_switch.SWITCH_PATH)
    assert output == "run=false\n"
    line = capsys.readouterr().out.strip()
    assert line == summary.strip()
    assert line == (
        f"{title} is skipped: src/lib/ai/ai-components.json sets {component} to open. "
        f"This run uses a model Lyra pays for, so it runs only when the switch sets {component} to paid."
    )


def test_set_to_paid_and_allowed_the_run_goes(tmp_path, capsys):
    path = _switch_file(tmp_path, {"daily_read": {"runs": "worker", "mode": "paid", "allows": ["open", "paid"]}})
    output, summary, _ = _run(tmp_path, ["daily_read", "--title", "Daily Read"], path)
    assert output == "run=true\n"
    assert summary.strip() == "Daily Read runs: src/lib/ai/ai-components.json sets daily_read to paid."


@pytest.mark.parametrize(
    "entry, reads",
    [
        ({"runs": "worker", "mode": "paid", "allows": ["open"]}, "open"),  # paid not allowed
        ({"runs": "worker", "mode": "byok", "allows": ["open", "byok"]}, "open"),  # a worker has no reader's key
        ({"runs": "app", "mode": "byok", "allows": ["open", "byok"]}, "byok"),  # an app component may
        ({"runs": "worker", "mode": "paid", "allows": ["paid"]}, "paid"),  # open is always allowed, paid still is
        ({"runs": "worker", "mode": "PAID", "allows": ["open", "paid"]}, "open"),  # not a mode
        ({"runs": "worker", "mode": "paid", "allows": "paid"}, "open"),  # allows not a list
        ({"runs": "worker", "allows": ["open", "paid"]}, "open"),  # no mode
        ("paid", "open"),  # not an entry
    ],
)
def test_an_entry_is_read_the_way_the_app_reads_it(entry, reads):
    assert ai_switch.read_entry(entry) == reads


def test_a_mode_the_component_does_not_allow_says_so_and_skips(tmp_path):
    path = _switch_file(tmp_path, {"content_review": {"runs": "worker", "mode": "paid", "allows": ["open"]}})
    output, summary, _ = _run(tmp_path, ["content_review", "--title", "Content Review"], path)
    assert output == "run=false\n"
    assert "sets content_review to paid, which it does not allow here, so it counts as open" in summary


def test_a_component_missing_from_the_file_skips(tmp_path):
    path = _switch_file(tmp_path, {"chat": {"runs": "app", "mode": "paid", "allows": ["open", "paid"]}})
    output, summary, _ = _run(tmp_path, ["daily_read"], path)
    assert output == "run=false\n" and "does not list daily_read, which counts as open" in summary


@pytest.mark.parametrize("text", [None, "{not json", "[1, 2]"])
def test_a_missing_or_broken_file_skips(tmp_path, text):
    path = tmp_path / "ai-components.json"
    if text is not None:
        path.write_text(text, encoding="utf-8")
    output, summary, _ = _run(tmp_path, ["evening_briefing", "--title", "AI Briefing"], path)
    assert output == "run=false\n"
    expected = "could not be read, which counts as open" if text != "[1, 2]" else "does not list evening_briefing"
    assert expected in summary


def test_it_runs_with_nothing_installed():
    """The switch job asks before setup-worker installs anything: the module must import with the
    standard library alone (-S leaves site-packages off the path)."""
    done = subprocess.run(
        [sys.executable, "-S", "-m", "workers.stock_scanner.ai_switch", "daily_read", "--title", "Daily Read"],
        cwd=ROOT,
        capture_output=True,
        text=True,
        env={"PATH": "/usr/bin:/bin"},
        timeout=30,
    )
    assert done.returncode == 0, done.stderr
    assert done.stdout.startswith("Daily Read is skipped: src/lib/ai/ai-components.json sets daily_read to open.")
