"""The fine-tune export: what a capture writes, what may train a model, and how the files split."""
from __future__ import annotations

import json
from datetime import datetime, timezone
from pathlib import Path

import pytest

from workers.stock_scanner import finetune_export as fe

GOOD_READ = (
    "Chips led a broad slide: NVDA slid 4.1% and AMD lagged, down 3.2%.\n\n"
    "The sell-off pushed SMCI onto the board as a strong setup, while MU weakened as its turn faded."
)
DULL_READ = "It is worth noting that the market moved. Stocks rose and fell during the session overall today."
GOOD_ITEM = json.dumps(
    {
        "headline": "Nvidia wins a new supply deal",
        "lead": "Nvidia signed a three-year supply deal with a Taiwanese packager, the company said.",
        "what_happened": "The deal covers advanced packaging capacity through 2029.",
        "why_it_matters": "Packaging capacity has capped how many accelerators Nvidia can ship each quarter.",
        "risks": "The company gave no volumes, and the packager has missed delivery targets before.",
    }
)
NOW = datetime(2026, 12, 13, 5, 0, tzinfo=timezone.utc)


def step(**changes):
    """One writing step as a free writer would hand it to capture()."""
    base = {
        "job": "market_read",
        "prompt_version": "market_read@abc123def456",
        "day": "2026-12-12",
        "provider": "groq",
        "model": "openai/gpt-oss-120b",
        "system": "You write the market read for Lyra.",
        "user": "Facts for the session: NVDA down 4.1%, AMD down 3.2%.",
        "answer": GOOD_READ,
        "guard_passed": True,
        "guard_removed": 0,
    }
    base.update(changes)
    return base


def captured(tmp_path: Path, *steps: dict) -> list[dict]:
    """Run each step through capture() into one file and read the records back."""
    path = tmp_path / "capture.jsonl"
    for one in steps:
        assert fe.capture(**one, env={fe.CAPTURE_ENV: str(path)}, now=NOW)
    records, broken = fe.read_captures([path])
    assert broken == 0
    return records


def test_capture_does_nothing_without_the_variable(tmp_path):
    assert fe.capture(**step(), env={}) is False
    assert list(tmp_path.iterdir()) == []


def test_capture_skips_a_step_with_no_answer(tmp_path):
    path = tmp_path / "capture.jsonl"
    assert fe.capture(**step(answer=None), env={fe.CAPTURE_ENV: str(path)}) is False
    assert not path.exists()


def test_capture_appends_one_line_per_step_with_the_guards_verdict(tmp_path):
    records = captured(tmp_path, step(), step(day="2026-12-11", guard_removed=1))
    assert len(records) == 2
    assert records[0]["guard"] == {"passed": True, "removed": 0}
    assert records[1]["guard"] == {"passed": True, "removed": 1}
    assert records[0]["captured_at"] == NOW.isoformat()


def test_capture_never_raises_when_the_file_cannot_be_written(tmp_path):
    blocker = tmp_path / "a-file"
    blocker.write_text("x")
    # A folder cannot be made under a file: the write fails, the writer carries on.
    assert fe.capture(**step(), env={fe.CAPTURE_ENV: str(blocker / "capture.jsonl")}) is False


@pytest.mark.parametrize(
    ("changes", "reason"),
    [
        ({"guard_passed": False}, "guard_failed"),
        ({"guard_removed": 2}, "guard_cut"),
        ({"provider": "anthropic", "model": "claude-sonnet-5-5"}, "paid_provider"),
        ({"model": "google/gemma-4-26b-a4b-it", "provider": "cloudflare"}, "licence:gemma"),
        ({"model": "some-new-model"}, "licence:unknown"),
        ({"answer": DULL_READ}, "dull"),
        ({"user": "Facts for the session, sent to pat@example.com"}, "personal"),
        ({"job": "daily_read"}, "malformed"),
        ({"day": "12 Dec"}, "malformed"),
        ({"job": "free_briefing", "answer": "not json at all"}, "unparsable"),
    ],
)
def test_what_may_not_train_a_model(tmp_path, changes, reason):
    [record] = captured(tmp_path, step(**changes))
    assert fe.why_not(record) == reason


def test_a_clean_read_and_a_clean_briefing_item_may_train_a_model(tmp_path):
    records = captured(tmp_path, step(), step(job="free_briefing", answer=GOOD_ITEM, model="qwen/qwen3.8-27b"))
    assert [fe.why_not(record) for record in records] == [None, None]


def test_gemma_output_is_allowed_only_when_named(tmp_path):
    [record] = captured(tmp_path, step(model="google/gemma-4-26b-a4b-it", provider="cloudflare"))
    assert fe.why_not(record) == "licence:gemma"
    assert fe.why_not(record, licences=fe.DEFAULT_LICENCES | {"gemma"}) is None


def test_a_line_from_an_unknown_schema_is_kept_out(tmp_path):
    [record] = captured(tmp_path, step())
    assert fe.why_not({**record, "v": 2}) == "malformed"
    assert fe.why_not("not a record") == "malformed"


def test_days_split_newest_to_test_and_no_day_is_in_two_splits():
    days = [f"2026-11-{day:02d}" for day in range(1, 21)]
    split = fe.split_days(days + days[:5])
    assert sorted(split) == days
    assert [day for day in days if split[day] == "test"] == days[-4:]
    assert [day for day in days if split[day] == "valid"] == days[-6:-4]
    assert all(split[day] == "train" for day in days[:-6])


def test_build_writes_chat_rows_and_keeps_a_repeated_prompt_once(tmp_path):
    steps = [step(day=f"2026-11-{day:02d}", user=f"Facts for 2026-11-{day:02d}") for day in range(1, 11)]
    repeat = step(day="2026-11-01", user="Facts for 2026-11-01", answer=GOOD_READ.replace("4.1%", "4.1 %"))
    records = captured(tmp_path, *steps, repeat, step(guard_removed=1))
    built = fe.build(records, now=NOW)

    assert built.manifest["counts"] == {"train": 7, "valid": 1, "test": 2}
    assert built.manifest["duplicates"] == 1
    assert built.manifest["dropped"] == {"guard_cut": 1}
    assert built.manifest["days"]["test"] == ["2026-11-09", "2026-11-10"]
    row = built.files["train"][0]
    assert [message["role"] for message in row["messages"]] == ["system", "user", "assistant"]
    assert row["messages"][1]["content"] == "Facts for 2026-11-01"
    assert built.manifest["ready"] is False  # ten days is far short of a training set


def test_build_counts_broken_lines_and_reports_ready_only_with_enough_examples(tmp_path):
    steps = [step(day=f"2026-{(i // 28) + 1:02d}-{(i % 28) + 1:02d}", user=f"Facts {i}") for i in range(300)]
    built = fe.build(captured(tmp_path, *steps), broken=3, now=NOW)
    assert built.manifest["dropped"] == {"not_json": 3}
    assert built.manifest["counts"]["train"] >= fe.MIN_TRAIN
    assert built.manifest["ready"] is True


def test_the_manifest_holds_counts_and_never_the_text(tmp_path):
    out = tmp_path / "out"
    built = fe.build(captured(tmp_path, step(), step(day="2026-12-11", user="other facts")), now=NOW)
    hashes = fe.write(built, out)
    manifest_text = (out / "manifest.json").read_text()
    assert GOOD_READ[:20] not in manifest_text and "Facts for the session" not in manifest_text
    assert set(hashes) == {"train.jsonl", "valid.jsonl", "test.jsonl"}
    assert json.loads(manifest_text)["files"] == hashes
    for name in hashes:
        for line in (out / name).read_text().splitlines():
            assert set(json.loads(line)) == {"messages"}


def test_the_command_refuses_to_write_inside_the_repository(tmp_path, capsys):
    capture_file = tmp_path / "capture.jsonl"
    fe.capture(**step(), env={fe.CAPTURE_ENV: str(capture_file)})
    assert fe.main(["build", str(capture_file), "--out", str(fe.ROOT / "lyra-evals" / "finetune-out")]) == 2
    assert not (fe.ROOT / "lyra-evals" / "finetune-out").exists()
    assert fe.main(["build", str(capture_file), "--out", str(tmp_path / "out")]) == 0
    assert "train 0, valid 0, test 1" in capsys.readouterr().out
