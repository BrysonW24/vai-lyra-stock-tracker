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
    """Langfuse Cloud as it is now: v4 events-only, so the legacy trace endpoint never finds a trace
    and only the v2 observations API sees what the tracer sent. legacy=True models an older Langfuse
    that has no v2 API and serves the trace from the old endpoint."""

    def __init__(self, existing=("accuracy",), readable_after: int = 1, configs_status: int = 200, legacy: bool = False):
        self.existing = list(existing)
        self.readable_after = readable_after
        self.configs_status = configs_status
        self.legacy = legacy
        self.created: list[dict] = []
        self.spans: list[dict] = []
        self.trace_reads = 0
        self.legacy_reads = 0
        self.read_params: list[dict] = []

    def get(self, url, params=None, headers=None, timeout=None):
        if url.endswith("/api/public/score-configs"):
            rows = [{"name": n, "isArchived": False} for n in self.existing] + [{"name": "zest", "isArchived": True}]
            return Reply(self.configs_status, {"data": rows, "meta": {"totalPages": 1}})
        if url.endswith("/api/public/v2/observations"):
            self.trace_reads += 1
            self.read_params.append(dict(params or {}))
            if self.legacy:
                return Reply(404, {"message": "The observations v2 API is only available in a Langfuse v4 write mode."})
            if self.trace_reads < self.readable_after:
                return Reply(200, {"data": [], "meta": {}})
            rows = [{"id": "obs1", "traceId": (params or {}).get("traceId"), "type": "GENERATION", "name": "smoke.check", "environment": "smoke"}]
            return Reply(200, {"data": rows, "meta": {}})
        if "/api/public/traces/" in url:
            self.legacy_reads += 1
            trace_id = url.rsplit("/", 1)[1]
            if not self.legacy or self.trace_reads < self.readable_after:
                return Reply(404, {"message": "not available in Langfuse v4 events_only mode"})
            return Reply(200, {"id": trace_id, "name": "smoke.check", "environment": "smoke", "scores": []})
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
    assert any("read back smoke.check (GENERATION) in smoke after 3 read(s)" in line for line in lines)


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
        if "/api/public/v2/observations" in url and calls["n"] == 0:
            calls["n"] += 1
            raise requests.ConnectionError("reset")
        return fake.get(url, **kw)

    lines: list[str] = []
    code = smoke.main(env=KEYS, get=flaky_get, post=fake.post, sleep=lambda s: None, out=lines.append)
    assert code == 0


# --- Diagnosis: every call says what came back, and no key is ever printed ---------------------

# The tails are not hex on purpose: the printed trace id is random hex and must never match them.
PUBLIC = "pk-lf-11111111-2222-3333-4444-55555555wxyz"
SECRET = "sk-lf-99999999-8888-7777-6666-55555555qrst"
REAL_SHAPED = {"LANGFUSE_BASE_URL": "https://jp.cloud.langfuse.com", "LANGFUSE_PUBLIC_KEY": PUBLIC, "LANGFUSE_SECRET_KEY": SECRET}


class Refusing(FakeLangfuse):
    """The configured host answers 401 to everything; one other region may own the keys."""

    def __init__(self, home: str | None = None):
        super().__init__()
        self.home = home
        self.region_asks: list[str] = []

    def get(self, url, params=None, headers=None, timeout=None):
        if url.endswith("/api/public/projects"):
            host = url[: -len("/api/public/projects")]
            self.region_asks.append(host)
            if host == self.home:
                return Reply(200, {"data": [{"id": "p1", "name": "Lyra"}]})
            return Reply(401, {"message": "Invalid credentials"})
        return Reply(401, {"message": "Invalid credentials"})

    def post(self, url, data=None, json=None, headers=None, timeout=None):  # noqa: A002
        return Reply(401, text='{"message": "Invalid credentials", "error": "Unauthorized"}')


def _printed_no_key(lines):
    printed = "\n".join(lines)
    return PUBLIC not in printed and SECRET not in printed and SECRET[-4:] not in printed


def test_a_refused_key_pair_prints_each_status_and_says_no_region_owns_it():
    fake = Refusing(home=None)
    code, lines, _ = run(fake, env=REAL_SHAPED)
    assert code == 1
    printed = "\n".join(lines)
    assert "keys look right (public key ends ...wxyz, lengths 42 and 42)" in printed
    assert "GET /api/public/score-configs -> 401 unauthorized" in printed
    assert "POST /api/public/otel/v1/traces -> 401 unauthorized" in printed
    assert "no Langfuse Cloud region accepts these keys" in lines[-1]
    # The configured host is not asked twice; the other regions are each asked once.
    assert "https://jp.cloud.langfuse.com" not in fake.region_asks
    assert fake.region_asks == [h for h in smoke.CLOUD_HOSTS if h != "https://jp.cloud.langfuse.com"]
    assert _printed_no_key(lines)


def test_keys_from_another_region_are_named_as_such():
    fake = Refusing(home="https://cloud.langfuse.com")
    code, lines, _ = run(fake, env=REAL_SHAPED)
    assert code == 1
    assert "the keys work on https://cloud.langfuse.com (project Lyra), not on https://jp.cloud.langfuse.com" in lines[-1]
    assert _printed_no_key(lines)


def test_swapped_keys_are_called_out_without_printing_either_one():
    env = dict(REAL_SHAPED, LANGFUSE_PUBLIC_KEY=SECRET, LANGFUSE_SECRET_KEY=PUBLIC)
    code, lines, _ = run(Refusing(), env=env)
    assert code == 1
    assert any("SWAPPED" in line for line in lines)
    assert "public key ends" not in "\n".join(lines)
    assert _printed_no_key(lines)


def test_quoted_or_broken_keys_are_called_out():
    env = dict(REAL_SHAPED, LANGFUSE_PUBLIC_KEY=f'"{PUBLIC}"', LANGFUSE_SECRET_KEY="sk-lf-abc def")
    _, lines, _ = run(Refusing(), env=env)
    shape = next(line for line in lines if "keys " in line and "lengths" in line)
    assert "LANGFUSE_PUBLIC_KEY does not start with pk-lf-" in shape
    assert "LANGFUSE_PUBLIC_KEY is wrapped in quotes" in shape
    assert "LANGFUSE_SECRET_KEY has a space or line break inside" in shape
    assert "public key ends" not in shape


def test_a_network_error_is_named_by_its_class_and_never_raised():
    def down(url, *args, **kwargs):
        raise requests.ConnectionError("no route")

    lines: list[str] = []
    code = smoke.main(env=REAL_SHAPED, get=down, post=down, sleep=lambda s: None, out=lines.append)
    assert code == 1
    printed = "\n".join(lines)
    assert "GET /api/public/score-configs -> ConnectionError" in printed
    assert "POST /api/public/otel/v1/traces -> ConnectionError" in printed
    assert "region" not in printed  # no 401, so no region probe
    assert _printed_no_key(lines)


def test_items_rejected_inside_an_accepted_reply_are_counted_not_quoted():
    class Picky(FakeLangfuse):
        def post(self, url, data=None, json=None, headers=None, timeout=None):  # noqa: A002
            if url.endswith("/api/public/otel/v1/traces"):
                return Reply(200, text='{"partialSuccess": {"rejectedSpans": 1, "errorMessage": "bad attribute pk-lf-echo"}}')
            if url.endswith("/api/public/ingestion"):
                return Reply(207, text='{"successes": [], "errors": [{"id": "a", "status": 400, "message": "m"}, {"id": "b", "status": 400}]}')
            return super().post(url, data=data, headers=headers, timeout=timeout)

    code, lines, _ = run(Picky(existing=SCORE_NAMES), env=REAL_SHAPED)
    assert code == 1
    printed = "\n".join(lines)
    assert "send_failed" in printed
    assert "POST /api/public/otel/v1/traces -> 200 accepted, 1 span(s) rejected" in printed
    assert "pk-lf-echo" not in printed and "bad attribute" not in printed


def test_a_healthy_run_reports_the_calls_and_no_region_probe():
    fake = FakeLangfuse(existing=SCORE_NAMES)
    code, lines, _ = run(fake, env=REAL_SHAPED)
    assert code == 0
    printed = "\n".join(lines)
    assert "keys look right" in printed
    assert "GET /api/public/score-configs -> 200 accepted" in printed
    assert "POST /api/public/otel/v1/traces -> 200 accepted" in printed
    assert "region" not in printed
    assert _printed_no_key(lines)


# --- Read-back: the v2 observations API, because Langfuse Cloud is v4 events-only ------------------


def test_an_events_only_langfuse_is_read_through_v2_observations_not_the_legacy_trace():
    # The smoke run of 13 Dec 6:50pm: the trace was sent, but the legacy GET /api/public/traces/{id}
    # answered 404 on every try because v4 writes go to the events table it does not read.
    fake = FakeLangfuse(existing=SCORE_NAMES)
    code, lines, _ = run(fake)
    assert code == 0
    assert fake.legacy_reads == 0
    assert "read back smoke.check (GENERATION) in smoke after 1 read(s)" in lines[-1]


def test_the_read_asks_for_that_trace_inside_a_window_around_the_send():
    from datetime import datetime, timedelta, timezone

    fake = FakeLangfuse(existing=SCORE_NAMES)
    before = datetime.now(timezone.utc)
    run(fake)
    after = datetime.now(timezone.utc)
    params = fake.read_params[0]
    trace_id = fake.spans[0]["resourceSpans"][0]["scopeSpans"][0]["spans"][0]["traceId"]
    assert params["traceId"] == trace_id
    start = datetime.fromisoformat(params["fromStartTime"].replace("Z", "+00:00"))
    end = datetime.fromisoformat(params["toStartTime"].replace("Z", "+00:00"))
    assert start <= before - timedelta(minutes=9) and end >= after + timedelta(minutes=29)
    assert params["fromStartTime"].endswith("Z") and params["toStartTime"].endswith("Z")


def test_a_langfuse_without_the_v2_api_falls_back_to_the_legacy_trace():
    fake = FakeLangfuse(existing=SCORE_NAMES, legacy=True, readable_after=2)
    code, lines, sleeps = run(fake)
    assert code == 0 and fake.legacy_reads == 2 and sleeps == [smoke.READ_WAIT_SECONDS]
    assert "read back smoke.check (TRACE) in smoke" in lines[-1]


def test_the_wait_is_bounded_and_the_failure_names_the_last_read():
    fake = FakeLangfuse(existing=SCORE_NAMES, readable_after=99)
    code, lines, sleeps = run(fake)
    assert code == 1
    assert len(sleeps) == smoke.READ_ATTEMPTS - 1 and sum(sleeps) == 165
    assert "NOT readable after 12 tries; last read GET /api/public/v2/observations -> 200 accepted" in lines[-1]
