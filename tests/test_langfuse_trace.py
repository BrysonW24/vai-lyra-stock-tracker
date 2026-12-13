"""What the workers' Langfuse tracer does, run for real against a fake network and a fake Redis:
inert without keys, never raises, the 40k/48k budget, the reader opt-out, metadata only (no prompt
or answer ever leaves), the PII scrub and both host variable names. No test here reaches Langfuse
or Upstash.
"""

from __future__ import annotations

import base64
import json
from datetime import datetime, timezone

import pytest
import requests

from workers.stock_scanner import langfuse_trace as lt

NOW = datetime(2026, 12, 13, 9, 30, tzinfo=timezone.utc)  # 8:30pm Sunday in Sydney
KEYS = {
    "LANGFUSE_BASE_URL": "https://jp.cloud.langfuse.com",
    "LANGFUSE_PUBLIC_KEY": "pk-lf-test-public",
    "LANGFUSE_SECRET_KEY": "sk-lf-test-secret",
}
UPSTASH = {"UPSTASH_REDIS_REST_URL": "https://redis.example.upstash.io", "UPSTASH_REDIS_REST_TOKEN": "redis-token"}


class Reply:
    def __init__(self, status: int = 200, text: str = "{}", payload: object = None):
        self.status_code, self.text, self._payload = status, text, payload

    def json(self):
        return self._payload

    def raise_for_status(self):
        if self.status_code >= 400:
            raise requests.HTTPError(str(self.status_code))


class Network:
    """Answers Langfuse like Langfuse and Upstash like Upstash; records what Langfuse was sent."""

    def __init__(self, mode: str = "ok", redis_down: bool = False):
        self.mode, self.redis_down = mode, redis_down
        self.sent: list[dict] = []
        self.counters: dict[str, int] = {}
        self.hashes: dict[str, dict[str, int]] = {}
        self.timeouts: list[object] = []

    def __call__(self, url, data=None, json=None, headers=None, timeout=None):  # noqa: A002 - requests' own names
        if url.startswith("https://redis."):
            if self.redis_down:
                raise requests.ConnectionError("upstash unreachable")
            op, key, *rest = json
            if op == "INCRBY":
                self.counters[key] = self.counters.get(key, 0) + int(rest[0])
                return Reply(payload={"result": self.counters[key]})
            if op == "HINCRBY":
                bucket = self.hashes.setdefault(key, {})
                bucket[rest[0]] = bucket.get(rest[0], 0) + int(rest[1])
                return Reply(payload={"result": bucket[rest[0]]})
            return Reply(payload={"result": 1})
        self.timeouts.append(timeout)
        self.sent.append({"url": url, "headers": headers, "body": _loads(data)})
        if self.mode == "connection":
            raise requests.ConnectionError("getaddrinfo failed")
        if self.mode == "timeout":
            raise requests.ReadTimeout("read timed out")
        if self.mode == "http500":
            return Reply(500, "boom")
        if self.mode == "partial":
            return Reply(207, '{"successes": [], "errors": [{"id": "x", "status": 400}]}')
        return Reply(200, '{"successes": [{"id": "x", "status": 201}], "errors": []}' if url.endswith("/ingestion") else "{}")


def _loads(data):
    return json.loads(data) if isinstance(data, str) else data


def tracer(env=None, network=None, store="auto"):
    network = network or Network()
    t = lt.Tracer(env={**KEYS, **UPSTASH} if env is None else env, post=network, store=store, now=lambda: NOW, release="0.249.0")
    return t, network


def call(**over):
    base = dict(
        name="daily_read.write", component="daily_read", provider="groq", model="openai/gpt-oss-120b",
        latency_ms=1200, input_tokens=800, output_tokens=200, outcome="ok",
    )
    base.update(over)
    return base


def span(sent: dict) -> dict:
    return sent["body"]["resourceSpans"][0]["scopeSpans"][0]["spans"][0]


def attrs(sent: dict) -> dict:
    return {a["key"]: a["value"].get("stringValue", a["value"]) for a in span(sent)["attributes"]}


MONTH = "lyra:langfuse:units:2026-12"
DAY = "lyra:langfuse:day:2026-12-13"


# --- inert without configuration ----------------------------------------------------------------


def test_inert_without_keys_sends_nothing_and_touches_no_redis():
    t, net = tracer(env={"LANGFUSE_BASE_URL": "https://jp.cloud.langfuse.com", **UPSTASH})
    d = t.emit_generation(**call())
    s = t.emit_scores(d.trace_id, {"accuracy": 1.0})
    assert len(d.trace_id) == 32 and d.result == "inert:missing_keys"
    assert s.result == "inert:missing_keys"
    assert net.sent == [] and net.counters == {} and net.hashes == {}
    assert lt.langfuse_status({}) == {"connected": False, "reason": "missing_keys", "host": None}


@pytest.mark.parametrize(
    "extra, reason",
    [
        ({"GITHUB_EVENT_NAME": "pull_request"}, "pull_request"),
        ({"LANGFUSE_TRACING": "off"}, "switched_off"),
        ({"LANGFUSE_BASE_URL": "http://langfuse.example.com"}, "insecure_url"),
    ],
)
def test_stays_off_on_pull_requests_when_switched_off_and_for_plain_http(extra, reason):
    t, net = tracer(env={**KEYS, **extra})
    assert t.emit_generation(**call()).result == f"inert:{reason}"
    assert net.sent == []


# --- both host variable names --------------------------------------------------------------------


def test_reads_langfuse_base_url():
    t, net = tracer()
    t.emit_generation(**call())
    assert [s["url"] for s in net.sent] == ["https://jp.cloud.langfuse.com/api/public/otel/v1/traces"]


def test_reads_langfuse_host_when_base_url_is_not_set():
    t, net = tracer(env={"LANGFUSE_HOST": "https://us.cloud.langfuse.com/", "LANGFUSE_PUBLIC_KEY": "pk", "LANGFUSE_SECRET_KEY": "sk"})
    t.emit_generation(**call())
    assert net.sent[0]["url"] == "https://us.cloud.langfuse.com/api/public/otel/v1/traces"


def test_prefers_base_url_when_both_are_set():
    t, net = tracer(env={**KEYS, "LANGFUSE_HOST": "https://cloud.langfuse.com"})
    t.emit_generation(**call())
    assert net.sent[0]["url"].startswith("https://jp.cloud.langfuse.com/")


# --- what a traced call sends --------------------------------------------------------------------


def test_one_span_with_basic_auth_and_v4_header_and_its_scores_in_one_batch():
    t, net = tracer()
    d = t.emit_generation(**call(trace_id="3f2b9c1e-4d5a-4b6c-8d7e-9f0a1b2c3d4e", scores={"guard_pass": True}))
    assert d.result == "sent" and d.trace_id == "3f2b9c1e4d5a4b6c8d7e9f0a1b2c3d4e"
    otlp, scores = net.sent
    assert otlp["headers"]["Authorization"] == "Basic " + base64.b64encode(b"pk-lf-test-public:sk-lf-test-secret").decode()
    assert otlp["headers"]["x-langfuse-ingestion-version"] == "4"
    sp = span(otlp)
    assert sp["traceId"] == d.trace_id and sp["name"] == "daily_read.write"
    assert int(sp["endTimeUnixNano"]) - int(sp["startTimeUnixNano"]) == 1_200_000_000
    assert attrs(otlp)["langfuse.environment"] == "development"
    assert attrs(otlp)["langfuse.release"] == "0.249.0"
    assert scores["url"] == "https://jp.cloud.langfuse.com/api/public/ingestion"
    (event,) = scores["body"]["batch"]
    assert event["type"] == "score-create"
    assert event["body"].items() >= {"traceId": d.trace_id, "observationId": sp["spanId"], "name": "guard_pass", "value": 1, "dataType": "BOOLEAN"}.items()
    # The same Redis keys the app writes: one month counter, one Sydney-day rollup.
    assert net.counters == {MONTH: 3}
    assert net.hashes[DAY] == {"units": 3, "generations": 1, "scores": 1}
    assert set(net.timeouts) == {lt.SEND_TIMEOUT}


def test_a_nightly_job_on_actions_is_production():
    t, net = tracer(env={**KEYS, "GITHUB_ACTIONS": "true"})
    t.emit_generation(**call())
    assert attrs(net.sent[0])["langfuse.environment"] == "production"


def test_a_later_judge_score_goes_on_its_own_against_the_same_trace():
    t, net = tracer()
    ok = t.emit_scores("3f2b9c1e4d5a4b6c8d7e9f0a1b2c3d4e", {"accuracy": 0.9, "faithfulness": 1.0, "zest": 0.7, "guard_pass": True}, comment="mailed jo@example.com")
    assert ok.result == "sent"
    (sent,) = net.sent
    batch = sent["body"]["batch"]
    assert [e["body"]["name"] for e in batch] == ["accuracy", "faithfulness", "zest", "guard_pass"]
    assert all(e["body"]["comment"] == "mailed [email]" for e in batch)
    assert net.counters == {MONTH: 4}


# --- never raises --------------------------------------------------------------------------------


@pytest.mark.parametrize("mode", ["connection", "timeout", "http500", "partial"])
def test_returns_normally_and_counts_a_failed_send(mode):
    t, net = tracer(network=Network(mode))
    d = t.emit_generation(**call(scores={"guard_pass": True}))
    assert d.result == "send_failed"
    assert net.hashes[DAY]["send_failed"] == 1


def test_carries_on_with_its_own_count_when_redis_is_down():
    t, net = tracer(network=Network(redis_down=True))
    assert t.emit_generation(**call()).result == "sent"
    assert len(net.sent) == 1


def test_the_module_functions_survive_garbage(monkeypatch):
    net = Network()
    monkeypatch.setattr(lt, "_TRACER", lt.Tracer(env=KEYS, post=net, store=None, now=lambda: NOW))
    assert len(lt.trace_generation(nonsense=True)) == 32
    assert len(lt.trace_generation(**call(latency_ms="slow", input_tokens="many", scores="none", tags=7, metadata=[1]))) == 32
    assert lt.score_trace(None, {"accuracy": 2}) is False  # type: ignore[arg-type]
    assert lt.score_trace("run-1", {"accuracy": 1.0}) is True


# --- the monthly unit budget ---------------------------------------------------------------------


def _preset(used: int) -> lt.MemoryStore:
    store = lt.MemoryStore()
    store.incr_by(MONTH, used)
    return store


def test_sends_everything_below_40000():
    store = _preset(39_998)
    t, net = tracer(store=store)
    assert t.emit_generation(**call()).result == "sent"
    assert store.counters[MONTH] == 40_000


def test_from_40000_sends_failures_only_and_gives_back_what_it_refused():
    store = _preset(40_000)
    t, net = tracer(store=store)
    results = [
        t.emit_generation(**call(outcome="ok")).result,
        t.emit_generation(**call(outcome="ok", scores={"guard_pass": False})).result,
        t.emit_generation(**call(outcome="fallback", reason="rate_limit")).result,
        t.emit_scores("run-1", {"zest": 0.9}).result,
        t.emit_scores("run-2", {"accuracy": 0.1}).result,
    ]
    assert results == ["dropped_budget", "sent", "sent", "dropped_budget", "sent"]
    assert store.counters[MONTH] == 40_000 + 3 + 2 + 1
    assert store.hashes[DAY]["dropped_budget"] == 2


def test_stops_at_48000_failures_included():
    store = _preset(48_000)
    t, net = tracer(store=store)
    assert t.emit_generation(**call(outcome="error", reason="connection")).result == "dropped_budget"
    assert t.emit_scores("run-1", {"guard_pass": False}).result == "dropped_budget"
    assert net.sent == [] and store.counters[MONTH] == 48_000


def test_still_sends_a_failure_at_47999():
    t, net = tracer(store=_preset(47_999))
    assert t.emit_generation(**call(outcome="error")).result == "sent"


def test_caps_one_run_at_langfuse_run_unit_cap():
    t, net = tracer(env={**KEYS, "LANGFUSE_RUN_UNIT_CAP": "5"}, store=lt.MemoryStore())
    assert [t.emit_generation(**call(scores={"guard_pass": True})).result, t.emit_generation(**call()).result, t.emit_generation(**call()).result] == [
        "sent",
        "sent",
        "dropped_cap",
    ]


# --- privacy ---------------------------------------------------------------------------------------


def test_sends_nothing_for_a_reader_who_opted_out_only_a_count():
    t, net = tracer()
    d = t.emit_generation(**call(reader_opted_out=True, session_id="thread-9", metadata={"route": "/api/ai/chat"}))
    s = t.emit_scores(d.trace_id, {"accuracy": 1.0}, reader_opted_out=True)
    assert (d.result, s.result) == ("dropped_optout", "dropped_optout")
    assert net.sent == [] and net.counters == {}
    assert net.hashes[DAY] == {"dropped_optout": 2}


def test_a_trace_is_metadata_only_whatever_the_environment_says():
    # LANGFUSE_CAPTURE_CONTENT is the Langfuse SDKs' switch for sending prompts; here it changes nothing.
    t, net = tracer(env={**KEYS, "LANGFUSE_CAPTURE_CONTENT": "true"})
    d = t.emit_generation(**call(scores={"guard_pass": True}))
    assert d.result == "sent"
    a = attrs(net.sent[0])
    assert not [k for k in a if k.endswith((".input", ".output")) or ("prompt" in k and k != "langfuse.observation.metadata.prompt_version")]
    assert set(a) <= {
        "langfuse.observation.type", "langfuse.trace.name", "langfuse.trace.tags", "langfuse.environment",
        "langfuse.release", "langfuse.observation.model.name", "langfuse.observation.level",
        "langfuse.observation.metadata.component", "langfuse.observation.metadata.provider",
        "langfuse.observation.metadata.outcome", "langfuse.observation.metadata.latency_ms",
        "langfuse.trace.metadata.component", "langfuse.trace.metadata.outcome", "langfuse.observation.usage_details",
    }


def test_a_prompt_handed_to_the_module_function_never_leaves_and_never_raises(monkeypatch):
    net = Network()
    monkeypatch.setattr(lt, "_TRACER", lt.Tracer(env=KEYS, post=net, store=lt.MemoryStore(), now=lambda: NOW))
    trace_id = lt.trace_generation(**call(input_text="I hold 400 NVDA, jo@example.com", output_text="Hold it."))
    assert len(trace_id) == 32
    assert "NVDA" not in json.dumps(net.sent) and "Hold it" not in json.dumps(net.sent)


def test_scrubs_every_string_that_does_leave():
    t, net = tracer()
    t.emit_generation(
        **call(
            session_id="user-42-thread",
            reason="refused for jo@example.com",
            prompt_version="chat@abc 0412 345 678",
            tags=["reader:jo@example.com"],
            metadata={"email": "jo@example.com", "note": "call +61 412 345 678", "user_id": "u-1", "row": "3f2b9c1e-4d5a-4b6c-8d7e-9f0a1b2c3d4e"},
        )
    )
    wire = json.dumps(net.sent[0]["body"])
    for leak in ["jo@example.com", "412 345 678", "3f2b9c1e-4d5a", "user-42-thread", "u-1"]:
        assert leak not in wire
    a = attrs(net.sent[0])
    assert a["langfuse.observation.metadata.note"] == "call [phone]"
    assert a["langfuse.observation.metadata.row"] == "[id]"
    assert a["langfuse.observation.status_message"] == "refused for [email]"
    assert a["langfuse.session.id"].startswith("sess-")
    assert "langfuse.observation.metadata.email" not in a and "langfuse.observation.metadata.user_id" not in a
