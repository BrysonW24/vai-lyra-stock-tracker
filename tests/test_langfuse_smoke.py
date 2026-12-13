"""The manual Langfuse smoke check, run against a fake Langfuse: it creates only the missing score
configs, sends one metadata-only trace, reads it back, and fails loudly at each step that does not
work. Nothing here reaches Langfuse.
"""

from __future__ import annotations

import json

import requests

from workers.stock_scanner import langfuse_smoke as smoke
from workers.stock_scanner.langfuse_trace import SCORE_NAMES

KEYS = {
    "LANGFUSE_BASE_URL": "https://jp.cloud.langfuse.com",
    "LANGFUSE_PUBLIC_KEY": "pk-lf-test-public",
    "LANGFUSE_SECRET_KEY": "sk-lf-test-secret",
}


class Reply:
    def __init__(self, status: int = 200, payload: object = None, text: str = "{}"):
        self.status_code, self._payload, self.text = status, payload, text

    def json(self):
        return self._payload


class FakeLangfuse:
    def __init__(self, existing=("accuracy",), readable_after: int = 1, configs_status: int = 200):
        self.existing = list(existing)
        self.readable_after = readable_after
        self.configs_status = configs_status
        self.created: list[dict] = []
        self.spans: list[dict] = []
        self.trace_reads = 0

    def get(self, url, params=None, headers=None, timeout=None):
        if url.endswith("/api/public/score-configs"):
            rows = [{"name": n, "isArchived": False} for n in self.existing] + [{"name": "zest", "isArchived": True}]
            return Reply(self.configs_status, {"data": rows, "meta": {"totalPages": 1}})
        if "/api/public/traces/" in url:
            self.trace_reads += 1
            trace_id = url.rsplit("/", 1)[1]
            if self.trace_reads < self.readable_after:
                return Reply(404, {"message": "not found"})
            return Reply(200, {"id": trace_id, "name": "smoke.check", "environment": "smoke", "scores": [{"name": n} for n in SCORE_NAMES]})
        raise AssertionError(f"unexpected GET {url}")

    def post(self, url, data=None, json=None, headers=None, timeout=None):  # noqa: A002
        if url.endswith("/api/public/score-configs"):
            self.created.append(_loads(data))
            return Reply(200, {})
        if url.endswith("/api/public/otel/v1/traces"):
            self.spans.append(_loads(data))
            return Reply(200, text="{}")
        if url.endswith("/api/public/ingestion"):
            return Reply(207, text='{"successes": [{"id": "x", "status": 201}], "errors": []}')
        raise AssertionError(f"unexpected POST {url}")


def _loads(data):
    return json.loads(data) if isinstance(data, str) else data


def run(fake: FakeLangfuse, env=None):
    lines: list[str] = []
    sleeps: list[float] = []
    code = smoke.main(env=KEYS if env is None else env, get=fake.get, post=fake.post, sleep=sleeps.append, out=lines.append)
    return code, lines, sleeps


def test_the_score_configs_match_the_tracers_score_names():
    configs = smoke.wanted_configs()
    assert [c["name"] for c in configs] == list(SCORE_NAMES)
    for c in configs:
        if c["name"] == "guard_pass":
            assert c["dataType"] == "BOOLEAN"
        else:
            assert (c["dataType"], c["minValue"], c["maxValue"]) == ("NUMERIC", 0, 1)


def test_not_configured_exits_1_and_calls_nobody():
    fake = FakeLangfuse()
    code, lines, _ = run(fake, env={})
    assert code == 1 and "not configured (missing_keys)" in lines[0]
    assert fake.created == [] and fake.spans == [] and fake.trace_reads == 0


def test_creates_only_the_missing_configs_sends_one_trace_and_reads_it_back():
    fake = FakeLangfuse(existing=("accuracy",), readable_after=3)
    code, lines, sleeps = run(fake)
    assert code == 0
    # zest exists but is archived, so it is created again; accuracy is left alone.
    assert [c["name"] for c in fake.created] == ["faithfulness", "zest", "guard_pass"]
    assert len(fake.spans) == 1 and sleeps == [smoke.READ_WAIT_SECONDS] * 2
    assert any("score configs ok (created: faithfulness, zest, guard_pass)" in line for line in lines)
    assert any("read back smoke.check in smoke" in line for line in lines)


def test_the_smoke_trace_is_metadata_only_and_no_key_is_printed():
    fake = FakeLangfuse(existing=SCORE_NAMES)
    code, lines, _ = run(fake)
    assert code == 0 and fake.created == []
    attrs = {a["key"] for a in fake.spans[0]["resourceSpans"][0]["scopeSpans"][0]["spans"][0]["attributes"]}
    assert not {k for k in attrs if k.endswith((".input", ".output"))}
    printed = "\n".join(lines)
    assert "sk-lf-test-secret" not in printed and "pk-lf-test-public" not in printed


def test_fails_when_the_trace_never_shows_up():
    fake = FakeLangfuse(existing=SCORE_NAMES, readable_after=99)
    code, lines, sleeps = run(fake)
    assert code == 1 and fake.trace_reads == smoke.READ_ATTEMPTS
    assert len(sleeps) == smoke.READ_ATTEMPTS - 1
    assert "NOT readable" in lines[-1]


def test_fails_when_the_configs_cannot_be_listed_but_still_proves_the_trace():
    fake = FakeLangfuse(configs_status=401)
    code, lines, _ = run(fake)
    assert code == 1 and fake.created == []
    assert any("score configs FAILED" in line for line in lines)
    assert len(fake.spans) == 1


def test_a_network_error_reading_back_is_retried_not_raised():
    fake = FakeLangfuse(existing=SCORE_NAMES)
    calls = {"n": 0}

    def flaky_get(url, **kw):
        if "/api/public/traces/" in url and calls["n"] == 0:
            calls["n"] += 1
            raise requests.ConnectionError("reset")
        return fake.get(url, **kw)

    lines: list[str] = []
    code = smoke.main(env=KEYS, get=flaky_get, post=fake.post, sleep=lambda s: None, out=lines.append)
    assert code == 0
