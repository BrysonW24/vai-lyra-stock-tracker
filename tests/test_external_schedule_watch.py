"""An outside process can detect a Nightly slot even if GitHub never starts a job."""

import json
from datetime import datetime, timezone

from scripts.external_schedule_watch import expected_slot, main, scheduled_run_after


def at(iso):
    return datetime.fromisoformat(iso.replace("Z", "+00:00"))


def test_latest_due_slot_skips_weekend_and_waits_for_grace():
    assert expected_slot(at("2026-12-15T00:04:00Z")) == at("2026-12-11T22:05:00Z")
    assert expected_slot(at("2026-12-15T00:05:00Z")) == at("2026-12-14T22:05:00Z")


def test_manual_run_does_not_cover_missing_schedule():
    now = at("2026-12-15T00:35:00Z")
    slot = expected_slot(now)
    payload = {"workflow_runs": [
        {"event": "schedule", "created_at": "2026-12-11T22:07:00Z"},
        {"event": "workflow_dispatch", "created_at": "2026-12-14T22:20:00Z"},
    ]}
    assert scheduled_run_after(payload, slot, now) is None
    payload["workflow_runs"].append({"event": "schedule", "created_at": "2026-12-14T22:18:00Z"})
    assert scheduled_run_after(payload, slot, now) == at("2026-12-14T22:18:00Z")


def test_offline_cli_reports_missing_and_observed_slots(tmp_path, capsys):
    fixture = tmp_path / "runs.json"
    fixture.write_text(json.dumps({"workflow_runs": []}))
    args = ["--runs-file", str(fixture), "--now", "2026-12-15T00:35:00Z"]
    assert main(args) == 1
    assert "MISSED" in capsys.readouterr().out
    fixture.write_text(json.dumps({"workflow_runs": [{"event": "schedule", "created_at": "2026-12-14T22:09:00Z"}]}))
    assert main(args) == 0
    assert "OK" in capsys.readouterr().out


def test_bad_or_unavailable_evidence_is_unknown_not_green(tmp_path, capsys):
    fixture = tmp_path / "runs.json"
    fixture.write_text("{}")
    assert main(["--runs-file", str(fixture), "--now", "2026-12-15T00:35:00Z"]) == 2
    assert "UNKNOWN" in capsys.readouterr().err
