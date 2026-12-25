"""An outside process can detect a missed daily job even if GitHub never starts one."""

import json
import re
from datetime import datetime, timedelta, timezone
from http.client import IncompleteRead
from pathlib import Path
from zoneinfo import ZoneInfo

import pytest

from scripts import external_schedule_watch as watch
from scripts.external_schedule_watch import GOAL_MESSAGE, JOBS, WALK, expected_slot, main, scheduled_run_after

WORKFLOWS = Path(__file__).resolve().parents[1] / ".github" / "workflows"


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


@pytest.mark.parametrize(("now", "slot"), [
    ("2026-12-26T00:59:00Z", "2026-12-24T23:00:00Z"),  # 11:59am in summer: today's grace is not over
    ("2026-12-26T01:00:00Z", "2026-12-25T23:00:00Z"),  # noon in summer: 10am is 23:00 UTC
    ("2026-07-15T01:59:00Z", "2026-07-14T00:00:00Z"),
    ("2026-07-15T02:00:00Z", "2026-07-15T00:00:00Z"),  # noon in winter: 10am is 00:00 UTC
    ("2026-10-04T01:00:00Z", "2026-10-03T23:00:00Z"),  # the Sunday the clocks go forward
    ("2027-04-04T02:00:00Z", "2027-04-04T00:00:00Z"),  # the Sunday they go back
])
def test_the_goal_message_is_due_at_ten_in_sydney_every_day_of_the_year(now, slot):
    assert expected_slot(at(now), GOAL_MESSAGE) == at(slot)


def test_the_walk_is_due_every_night_weekends_too():
    assert expected_slot(at("2026-12-27T18:09:00Z"), WALK) == at("2026-12-26T16:10:00Z")
    assert expected_slot(at("2026-12-27T18:10:00Z"), WALK) == at("2026-12-27T16:10:00Z")


def rehearse(tmp_path, job, now, *created):
    fixture = tmp_path / "runs.json"
    fixture.write_text(json.dumps({"workflow_runs": [{"event": "schedule", "created_at": stamp} for stamp in created]}))
    return main(["--job", job, "--runs-file", str(fixture), "--now", now])


def test_a_winter_firing_before_ten_does_not_cover_the_goal_message(tmp_path):
    # 23:06 and 23:40 UTC are 9:06am and 9:40am in a Sydney winter: the app answers both "too early".
    early = ["2026-07-14T23:06:00Z", "2026-07-14T23:40:00Z"]
    assert rehearse(tmp_path, "goal-message", "2026-07-15T02:35:00Z", *early) == 1
    assert rehearse(tmp_path, "goal-message", "2026-07-15T02:35:00Z", *early, "2026-07-15T00:11:00Z") == 0


def test_a_goal_message_run_that_starts_after_noon_is_missed(tmp_path):
    assert rehearse(tmp_path, "goal-message", "2026-12-26T02:35:00Z", "2026-12-26T01:20:00Z") == 1
    assert rehearse(tmp_path, "goal-message", "2026-12-26T02:35:00Z", "2026-12-26T00:50:00Z") == 0


def test_a_late_walk_still_counts_once_it_has_started(tmp_path):
    assert rehearse(tmp_path, "walk", "2026-12-26T02:35:00Z", "2026-12-24T16:16:00Z") == 1
    assert rehearse(tmp_path, "walk", "2026-12-26T02:35:00Z", "2026-12-25T19:30:00Z") == 0


def github(monkeypatch, answers):
    """Stand in for GitHub: each workflow's own answer, or an error to raise."""
    def fetch(repo, workflow):
        answer = answers[workflow]
        if isinstance(answer, Exception):
            raise answer
        return {"workflow_runs": [{"event": "schedule", "created_at": stamp} for stamp in answer]}
    monkeypatch.setattr(watch, "fetch_runs", fetch)


GOOD = {
    "nightly-maintenance.yml": ["2026-12-25T22:11:05Z"],
    "goal-message.yml": ["2026-12-25T23:06:13Z"],
    "no-dead-ends.yml": ["2026-12-25T16:15:55Z"],
}


@pytest.mark.parametrize("workflow", GOOD)
def test_one_call_checks_every_job_and_any_missed_one_fails_it(monkeypatch, capsys, workflow):
    call = ["--job", "all", "--now", "2026-12-26T02:35:00Z"]
    github(monkeypatch, GOOD)
    assert main(call) == 0
    assert capsys.readouterr().out.count("OK: ") == 3
    github(monkeypatch, {**GOOD, workflow: []})
    assert main(call) == 1
    out = capsys.readouterr().out
    assert out.count("OK: ") == 2 and out.count("MISSED: ") == 1


def test_an_unreadable_job_is_unknown_and_never_hides_a_missed_one(monkeypatch, capsys):
    call = ["--job", "all", "--now", "2026-12-26T02:35:00Z"]
    cut_off = {**GOOD, "nightly-maintenance.yml": IncompleteRead(b"{")}
    github(monkeypatch, cut_off)
    assert main(call) == 2
    heard = capsys.readouterr()
    assert heard.out.count("OK: ") == 2 and "UNKNOWN" in heard.err
    github(monkeypatch, {**cut_off, "no-dead-ends.yml": []})
    assert main(call) == 1


def test_one_saved_file_cannot_stand_for_every_job(tmp_path):
    with pytest.raises(SystemExit) as stopped:
        main(["--job", "all", "--runs-file", str(tmp_path / "runs.json")])
    assert stopped.value.code == 2


@pytest.mark.parametrize("day", ["2026-01-14", "2026-07-15"])  # a summer Wednesday and a winter one
@pytest.mark.parametrize("name", JOBS)
def test_each_slot_matches_the_timer_in_its_workflow(name, day):
    """Move a timer without moving its slot here and this fails, in summer or in winter."""
    job = JOBS[name]
    crons = re.findall(r"^\s*- cron: '([^']+)'", (WORKFLOWS / job.workflow).read_text(), re.M)
    assert crons and all(cron.endswith("* * 1-5" if job.weekdays_only else "* * *") for cron in crons)
    midnight = at(f"{day}T00:00:00Z")
    firings = [
        midnight + timedelta(days=back, hours=int(cron.split()[1]), minutes=int(minute))
        for cron in crons for minute in cron.split()[0].split(",") for back in (-1, 0)
    ]
    zone = timezone.utc if job.zone == "UTC" else ZoneInfo(job.zone)
    slot = datetime.fromisoformat(f"{day}T{job.hour:02}:{job.minute:02}:00").replace(tzinfo=zone)
    first = min(firing for firing in firings if firing >= slot)
    assert first - slot <= timedelta(minutes=5)
