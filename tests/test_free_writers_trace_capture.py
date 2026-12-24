"""The free writers on the record: every model call is a Langfuse generation on one trace per
workflow run, the run's scores land on that same trace, and a kept read or item becomes one
training example when (and only when) FINETUNE_CAPTURE_PATH is set.

The tracer is the real one with its network stood in (tests/test_langfuse_trace.py's Network), so a
wrong keyword - which the tracer swallows by design - shows up here as nothing on the wire.
"""
from __future__ import annotations

import json
from collections import Counter
from datetime import datetime, timezone

import pytest

import workers.stock_scanner.ai_usage as usage
import workers.stock_scanner.langfuse_trace as lt
import workers.stock_scanner.run_score as rs
from tests.test_free_briefing_lazy_local import Run as BriefingRun
from tests.test_free_briefing_lazy_local import Writer
from tests.test_free_read_lazy_local import PROSE, narration
from tests.test_free_read_lazy_local import Run as ReadRun
from tests.test_langfuse_trace import KEYS, Network
from workers.stock_scanner.free_read import MARKET_READ_PROMPT, READ_REQUEST
from workers.stock_scanner.open_model import Completion, parse_chain
from workers.stock_scanner.outside_text import FENCE_START, NOTICE

NOW = datetime(2026, 12, 13, 9, 30, tzinfo=timezone.utc)
GROQ = parse_chain("groq:openai/gpt-oss-120b")[0]
RUN = {"GITHUB_RUN_ID": "49100000001", "GITHUB_RUN_ATTEMPT": "1"}


@pytest.fixture
def wire(monkeypatch):
    """The real tracer, keys set, sending to a stand-in network."""
    net = Network()
    monkeypatch.setattr(lt, "_TRACER", lt.Tracer(env=KEYS, post=net, store=None, now=lambda: NOW))
    return net


def _on_wire(net: Network, needle: str) -> list[dict]:
    return [sent for sent in net.sent if needle in json.dumps(sent["body"])]


# --------------------------------------------------------------------------------------------
# One trace per workflow run.


def test_both_passes_of_one_workflow_run_share_a_trace_and_another_attempt_does_not():
    hosted = usage.run_trace_id("daily_read", RUN)
    local = usage.run_trace_id("daily_read", dict(RUN))
    assert hosted == local
    assert usage.run_trace_id("daily_read", {**RUN, "GITHUB_RUN_ATTEMPT": "2"}) != hosted
    assert usage.run_trace_id("evening_briefing", RUN) != hosted
    assert usage.run_trace_id("daily_read", {}) == usage.run_trace_id("daily_read", {}), "one per process off Actions"


def test_every_call_in_a_job_is_a_generation_on_the_runs_trace(wire):
    done = Completion("SECRET PROSE", GROQ, input_tokens=1480, output_tokens=281, seconds=0.94)
    usage.record(done, env=RUN, argv=["free_daily_read.py"], post=lambda *a, **k: None, now=NOW)
    trace_id = lt.normalize_trace_id(usage.run_trace_id("daily_read", RUN))
    sent = _on_wire(wire, trace_id)
    assert sent, "the generation reached the wire on the run's trace (a wrong keyword would send nothing)"
    assert "SECRET PROSE" not in json.dumps(wire.sent), "metadata only: never the answer"


def test_a_failed_call_is_traced_as_an_error_and_a_call_outside_a_job_is_not_traced(wire):
    failed = Completion(None, GROQ, reason="rate_limit", seconds=0.2)
    assert usage.trace_outcome(failed) == "error"
    assert usage.trace_outcome(Completion(None, GROQ, reason="refusal")) == "refused"
    usage.record(failed, env=RUN, argv=["/x/pytest/__main__.py"], post=lambda *a, **k: None, now=NOW)
    assert wire.sent == []


# --------------------------------------------------------------------------------------------
# The run's scores on its trace.


@pytest.mark.parametrize(
    ("score", "expected"),
    [
        (rs.RunScore("market_read", "groq:x", 4, 0, 94, tried=((GROQ.spec, "ok"),)), {"zest": 0.94, "guard_pass": True}),
        (rs.RunScore("market_read", "groq:x", 3, 1, 80, tried=((GROQ.spec, "ok"),), chain=(("guard_cut", GROQ.spec, 1),)), {"zest": 0.8, "guard_pass": False}),
        (rs.RunScore("market_read", None, 0, 0, None, reason="rate_limited", tried=((GROQ.spec, "rate_limited"),)), {}),
        (rs.RunScore("free_briefing", None, 0, 2, None, reason="nothing_kept", chain=(("guard_cut", GROQ.spec, 2),)), {"guard_pass": False}),
    ],
)
def test_the_scores_are_zest_and_whether_the_guard_let_everything_through(score, expected):
    assert rs.trace_scores(score) == expected


def test_a_published_runs_scores_land_on_the_same_trace_as_its_calls(wire):
    score = rs.score_briefing([], Counter({"removed": 1}), Counter({GROQ.spec: 1}), Counter({("guard_cut", GROQ.spec): 1}))
    rs.score_run(score, env=RUN, argv=["free_evening_briefing.py"])
    trace_id = lt.normalize_trace_id(usage.run_trace_id("evening_briefing", RUN))
    assert _on_wire(wire, trace_id), "the score reached the wire on the run's trace"


def test_outside_a_job_nothing_is_scored(wire):
    rs.score_run(rs.RunScore("market_read", "groq:x", 4, 0, 94), env=RUN, argv=["/x/pytest/__main__.py"])
    assert wire.sent == []


def test_a_tracer_that_fails_never_breaks_the_report():
    def broken(*_args, **_kwargs):
        raise RuntimeError("langfuse down")

    rs.score_run(rs.RunScore("market_read", "groq:x", 4, 0, 94), env=RUN, argv=["free_daily_read.py"], send=broken)  # does not raise


# --------------------------------------------------------------------------------------------
# Training examples, only when FINETUNE_CAPTURE_PATH is set.


def _captured(path) -> list[dict]:
    return [json.loads(line) for line in path.read_text().splitlines()] if path.exists() else []


def test_a_read_the_app_kept_is_captured_with_the_prompt_and_sheet_the_model_saw(monkeypatch, tmp_path):
    out = tmp_path / "captures.jsonl"
    monkeypatch.setenv("FINETUNE_CAPTURE_PATH", str(out))
    run = ReadRun(monkeypatch, tmp_path, env={"FREE_READ_PASS": "hosted"}, answer=narration(PROSE))
    (example,) = _captured(out)
    read = run.published[0]
    assert example["job"] == "market_read" and example["answer"] == PROSE
    assert example["system"] == MARKET_READ_PROMPT
    assert example["user"] == READ_REQUEST.format(facts=read["sheet"])
    assert (example["provider"], example["model"]) == ("groq", "openai/gpt-oss-120b")
    assert example["guard"] == {"passed": True, "removed": 0} and example["mode"] == "production"


def test_no_capture_without_the_path_or_when_there_was_no_prose(monkeypatch, tmp_path):
    out = tmp_path / "captures.jsonl"
    ReadRun(monkeypatch, tmp_path, env={"FREE_READ_PASS": "hosted"}, answer=narration(PROSE))
    assert not out.exists(), "nothing is written unless FINETUNE_CAPTURE_PATH is set"
    monkeypatch.setenv("FINETUNE_CAPTURE_PATH", str(out))
    ReadRun(monkeypatch, tmp_path, env={"FREE_READ_PASS": "hosted", "OPEN_MODEL_CHAIN": "groq:openai/gpt-oss-120b"}, answer=narration(None, reason="rate_limited"))
    assert _captured(out) == []


def test_each_item_the_guard_kept_is_captured_with_the_page_the_model_saw(monkeypatch, tmp_path):
    out = tmp_path / "captures.jsonl"
    monkeypatch.setenv("FINETUNE_CAPTURE_PATH", str(out))
    BriefingRun(monkeypatch, tmp_path, env={"FREE_BRIEFING_PASS": "hosted"}, writer=Writer())
    examples = _captured(out)
    assert len(examples) == 2
    assert {example["job"] for example in examples} == {"free_briefing"}
    assert all(example["user"].startswith(f"{FENCE_START}\n{NOTICE}\n<page>\nA title\n\nNvidia said") for example in examples)
    assert all(example["answer"] == "{}" and example["mode"] == "production" for example in examples)


def test_the_pages_lyras_own_model_wrote_in_the_local_pass_are_captured_too(monkeypatch, tmp_path):
    out = tmp_path / "captures.jsonl"
    monkeypatch.setenv("FINETUNE_CAPTURE_PATH", str(out))
    BriefingRun(monkeypatch, tmp_path, env={"FREE_BRIEFING_PASS": "hosted"}, writer=Writer(groq_fails={"https://rss-b."}))
    BriefingRun(monkeypatch, tmp_path, env={"FREE_BRIEFING_PASS": "local"}, writer=Writer())
    assert sorted(example["provider"] for example in _captured(out)) == ["groq", "local"]
