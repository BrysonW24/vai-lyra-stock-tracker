"""Telemetry for open-model calls: the run-summary line, the daily total, reading it back, and that
it never breaks a job or writes content. No network: Upstash is a fake `post`."""
from __future__ import annotations

import json
from datetime import datetime, timezone

import pytest

import workers.stock_scanner.ai_usage as usage
import workers.stock_scanner.open_model as om
from workers.stock_scanner.open_model import Completion, parse_chain

GROQ = parse_chain("groq:openai/gpt-oss-120b")[0]
LOCAL = parse_chain("local:gemma-4-e4b-qat")[0]
UPSTASH = {"UPSTASH_REDIS_REST_URL": "https://redis.test", "UPSTASH_REDIS_REST_TOKEN": "t0ken"}
# 23:30 UTC on 12 Dec is 10:30 on 13 Dec in Sydney (AEDT): the day is Sydney's.
NOW = datetime(2026, 12, 12, 23, 30, tzinfo=timezone.utc)


@pytest.fixture(autouse=True)
def fresh_summary(monkeypatch):
    monkeypatch.setattr(usage, "_summary_started", False)


def _done(target=GROQ, *, ok=True, seconds=0.94, tokens=(1480, 281), reason="ok"):
    return Completion("SECRET PROSE" if ok else None, target, reason=reason if ok else "rate_limit", input_tokens=tokens[0], output_tokens=tokens[1], seconds=seconds)


class Upstash:
    def __init__(self, status=200, answers=None):
        self.calls, self.status, self.answers = [], status, list(answers or [])

    def __call__(self, url, **kwargs):
        self.calls.append({"url": url, **kwargs})
        answer = self.answers.pop(0) if self.answers else None
        return type("R", (), {"status_code": self.status, "json": lambda _self: answer})()


def test_the_component_is_the_job_python_m_started_or_the_one_named():
    assert usage.component({}, ["/x/workers/stock_scanner/free_daily_read.py"]) == "daily_read"
    assert usage.component({}, ["/x/free_evening_briefing.py"]) == "briefing"
    assert usage.component({}, ["/x/open_content_judge.py"]) == "content_review"
    assert usage.component({"AI_COMPONENT": "scout"}, ["/x/pytest"]) == "scout"
    assert usage.component({}, ["/x/pytest/__main__.py"]) is None  # a test run records nothing
    assert usage.component({}, []) is None


def test_the_day_is_sydneys():
    assert usage.sydney_day(NOW) == "2026-12-13"
    assert usage.usage_key("2026-12-13", "daily_read", "groq", "openai/gpt-oss-120b") == "lyra:ai-usage:2026-12-13:daily_read:groq:openai/gpt-oss-120b"


def test_each_call_is_one_summary_line_of_numbers_and_labels(tmp_path):
    summary = tmp_path / "summary.md"
    env = {"GITHUB_STEP_SUMMARY": str(summary)}
    usage.record(_done(), env=env, argv=["free_daily_read.py"])
    usage.record(_done(LOCAL, ok=False, seconds=12.04, tokens=(0, 0)), env=env, argv=["free_daily_read.py"])
    text = summary.read_text()
    assert text.count("### AI calls") == 1  # one header per run
    assert "| daily_read | groq | `openai/gpt-oss-120b` | ok | 0.9 | 1480 | 281 |" in text
    assert "| daily_read | local | `gemma-4-e4b-qat` | rate_limit | 12.0 | 0 | 0 |" in text
    assert "SECRET PROSE" not in text


def test_the_daily_total_is_one_pipeline_of_increments_with_a_30_day_expiry():
    post = Upstash()
    assert usage.add_to_day("briefing", _done(), env=UPSTASH, post=post, now=NOW) is True
    call = post.calls[0]
    assert call["url"] == "https://redis.test/pipeline"
    assert call["headers"] == {"Authorization": "Bearer t0ken"}
    key = "lyra:ai-usage:2026-12-13:briefing:groq:openai/gpt-oss-120b"
    assert call["json"] == [
        ["HINCRBY", key, "calls", 1],
        ["HINCRBY", key, "ok", 1],
        ["HINCRBY", key, "failed", 0],
        ["HINCRBY", key, "latency_ms", 940],
        ["HINCRBY", key, "tokens_in", 1480],
        ["HINCRBY", key, "tokens_out", 281],
        ["EXPIRE", key, 30 * 24 * 3600],
    ]
    assert "SECRET PROSE" not in json.dumps(call)
    post = Upstash()
    usage.add_to_day("briefing", _done(ok=False), env={**UPSTASH, "LYRA_STORE_PREFIX": "lyra:demo:"}, post=post, now=NOW)
    assert post.calls[0]["json"][1][3] == 0 and post.calls[0]["json"][2][3] == 1
    assert post.calls[0]["json"][0][1].startswith("lyra:demo:ai-usage:")


def test_no_upstash_pair_means_no_total_and_no_call():
    post = Upstash()
    assert usage.add_to_day("briefing", _done(), env={}, post=post, now=NOW) is False
    assert usage.add_to_day("briefing", _done(), env={"UPSTASH_REDIS_REST_URL": "https://redis.test"}, post=post, now=NOW) is False
    assert post.calls == []
    # The legacy Vercel KV names the app's cache also accepts.
    assert usage.add_to_day("briefing", _done(), env={"KV_REST_API_URL": "https://kv.test", "KV_REST_API_TOKEN": "k"}, post=post, now=NOW) is True


def test_telemetry_never_breaks_the_job(tmp_path):
    def broken(*_args, **_kwargs):
        raise ConnectionError("redis is down")

    usage.record(_done(), env={**UPSTASH, "GITHUB_STEP_SUMMARY": str(tmp_path / "s.md")}, argv=["free_daily_read.py"], post=broken)
    assert usage.add_to_day("briefing", _done(), env=UPSTASH, post=Upstash(status=500), now=NOW) is False
    usage.record(_done(), env={"GITHUB_STEP_SUMMARY": str(tmp_path / "no-such-dir" / "s.md")}, argv=["free_daily_read.py"])


def test_nothing_is_recorded_outside_a_job(tmp_path):
    summary, post = tmp_path / "s.md", Upstash()
    usage.record(_done(), env={**UPSTASH, "GITHUB_STEP_SUMMARY": str(summary)}, argv=["/x/pytest/__main__.py"], post=post)
    assert not summary.exists() and post.calls == []


def test_the_report_reads_each_day_back(monkeypatch):
    key = "lyra:ai-usage:2026-12-13:daily_read:groq:openai/gpt-oss-120b"
    answers = [
        {"result": ["0", [key]]},
        {"result": ["calls", "2", "ok", "2", "failed", "0", "latency_ms", "1900", "tokens_in", "2960", "tokens_out", "560"]},
        {"result": ["0", []]},
    ]
    post = Upstash(answers=answers)
    rows = usage.read_days(2, env=UPSTASH, post=post, now=NOW)
    assert rows == [{"day": "2026-12-13", "component": "daily_read", "provider": "groq", "model": "openai/gpt-oss-120b", "calls": 2, "ok": 2, "failed": 0, "latency_ms": 1900, "tokens_in": 2960, "tokens_out": 560}]
    assert post.calls[0]["json"][:4] == ["SCAN", "0", "MATCH", "lyra:ai-usage:2026-12-13:*"]
    assert post.calls[2]["json"][3] == "lyra:ai-usage:2026-12-12:*"
    assert "| 2026-12-13 | daily_read | groq | `openai/gpt-oss-120b` | 2 | 2 | 0 | 0.9 | 2960 | 560 |" in usage.render(rows)


def test_the_report_needs_the_upstash_pair(monkeypatch):
    for name in usage.URL_ENVS + usage.TOKEN_ENVS:
        monkeypatch.delenv(name, raising=False)
    assert usage.main(["report"]) == 2
    assert usage.main(["anything"]) == 2


# --------------------------------------------------------------------------------------------
# Wired into every call.


class FakeResponse:
    status_code = 200
    headers: dict = {}

    def __init__(self, model):
        self._payload = {"choices": [{"message": {"content": "Breadth was narrow."}, "finish_reason": "stop"}], "usage": {"prompt_tokens": 120, "completion_tokens": 30}, "model": model}
        self.text = json.dumps(self._payload)

    def json(self):
        return self._payload


def test_every_complete_call_is_recorded(monkeypatch):
    seen = []
    monkeypatch.setattr(usage, "record", lambda outcome: seen.append(outcome))
    outcome = om.complete(LOCAL, system="s", user="u", post=lambda *_a, **_k: FakeResponse("gemma"))
    assert seen == [outcome] and outcome.ok


def test_a_local_servers_weights_path_is_not_the_writers_name(monkeypatch):
    monkeypatch.setattr(usage, "record", lambda outcome: None)
    path = "/home/runner/work/_temp/local-model/model.gguf"
    outcome = om.complete(LOCAL, system="s", user="u", post=lambda *_a, **_k: FakeResponse(path))
    assert outcome.served_model == "gemma-4-e4b-qat"
    assert om.served_name(GROQ, "openai/gpt-oss-120b") == "openai/gpt-oss-120b"
    assert om.served_name(GROQ, "") == "openai/gpt-oss-120b"
    assert om.served_name(LOCAL, "weights.safetensors") == "gemma-4-e4b-qat"
