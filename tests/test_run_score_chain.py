"""The chain outcomes of every real free-writer run reach the daily usage rollup (ai_usage.py).

`fell_next` goes on the model that answered after an earlier one failed, `guard_cut` on the model
whose answer the guard blocked, cut or removed, and `fell_figures` on the last model tried when none
answered. A pass that hands over to Lyra's own model counts no `fell_figures`, because the next pass
may yet answer. No network: the counter is a stand-in, and the real one records nothing under pytest.
"""
from __future__ import annotations

import json
import logging
from collections import Counter

import pytest

import workers.stock_scanner.ai_usage as usage
import workers.stock_scanner.daily_read as dr
import workers.stock_scanner.run_score as rs
from tests.test_free_briefing_lazy_local import Run as BriefingRun
from tests.test_free_briefing_lazy_local import Writer
from tests.test_free_read_lazy_local import PROSE
from tests.test_free_read_lazy_local import Run as ReadRun
from workers.stock_scanner.open_model import parse_chain

GROQ = "groq:openai/gpt-oss-120b"
LOCAL = "local:gemma-4-e4b-qat"


def narration(text, *, reason="ok", provider="groq", model="openai/gpt-oss-120b", removed=0):
    return dr.Narration(text=text, model=model, effort="", reason=reason, provider=provider, guard_removed=removed)


class Counted:
    """A stand-in for ai_usage.count: what would have gone to the rollup, as (outcome, spec, n)."""

    def __init__(self):
        self.calls: list[tuple[str, str, int]] = []

    def __call__(self, outcome, target, *, n=1, **_kwargs):
        self.calls.append((outcome, target.spec, n))


@pytest.fixture
def counted(monkeypatch):
    stand_in = Counted()
    monkeypatch.setattr(usage, "count", stand_in)
    return stand_in


# --------------------------------------------------------------------------------------------
# The read.


def test_the_first_writer_writing_a_clean_read_counts_nothing():
    assert rs.read_chain(narration(PROSE), [(GROQ, "ok")]) == Counter()


def test_a_read_written_after_the_guard_blocked_the_first_writer_counts_both():
    chain = rs.read_chain(narration(PROSE, provider="local", model="gemma-4-e4b-qat"), [(GROQ, "guard_blocked"), (LOCAL, "ok")])
    assert chain == Counter({("guard_cut", GROQ): 1, ("fell_next", LOCAL): 1})


def test_sentences_the_guard_cut_from_the_read_count_on_its_writer():
    assert rs.read_chain(narration(PROSE, removed=2), [(GROQ, "ok")]) == Counter({("guard_cut", GROQ): 1})


def test_a_read_with_no_prose_counts_the_figures_on_the_last_model_tried_only_when_no_pass_follows():
    tried = [(GROQ, "rate_limited")]
    assert rs.read_chain(narration(None, reason="rate_limited"), tried) == Counter({("fell_figures", GROQ): 1})
    assert rs.read_chain(narration(None, reason="rate_limited"), tried, final=False) == Counter()


def test_lyras_model_writing_after_the_hosted_pass_failed_counts_as_falling_to_the_next():
    chain = rs.read_chain(narration(PROSE, provider="local", model="gemma-4-e4b-qat"), [(LOCAL, "ok")], after_failure=True)
    assert chain == Counter({("fell_next", LOCAL): 1})


def test_an_empty_chain_counts_nothing():
    assert rs.read_chain(None, []) == Counter()


# --------------------------------------------------------------------------------------------
# A briefing page.


@pytest.mark.parametrize(
    ("outcome", "tried", "after_failure", "expected"),
    [
        ("kept", [(GROQ, "kept")], False, {}),
        ("skipped", [(GROQ, "skipped")], False, {}),
        ("removed", [(GROQ, "removed")], False, {("guard_cut", GROQ): 1}),
        ("kept", [(GROQ, "rate_limited"), (LOCAL, "kept")], False, {("fell_next", LOCAL): 1}),
        ("kept", [(LOCAL, "kept")], True, {("fell_next", LOCAL): 1}),
        ("removed", [(LOCAL, "removed")], True, {("guard_cut", LOCAL): 1, ("fell_next", LOCAL): 1}),
        ("rate_limited", [(GROQ, "unparsable"), (LOCAL, "rate_limited")], False, {("fell_figures", LOCAL): 1}),
        ("no_model", [], False, {}),
    ],
)
def test_each_page_counts_on_the_model_it_belongs_to(outcome, tried, after_failure, expected):
    assert rs.page_chain(outcome, tried, after_failure=after_failure) == Counter(expected)


# --------------------------------------------------------------------------------------------
# Into the rollup.


def test_report_sends_each_outcome_once_with_its_count_and_says_it_in_counts_only(counted, caplog, tmp_path):
    caplog.set_level(logging.INFO)
    score = rs.score_briefing([], Counter({"removed": 2}), Counter({GROQ: 2}), Counter({("guard_cut", GROQ): 2, ("fell_next", LOCAL): 1}))
    rs.report(score, logger=logging.getLogger("t"), summary_path=str(tmp_path / "summary.md"))
    assert counted.calls == [("fell_next", LOCAL, 1), ("guard_cut", GROQ, 2)]
    assert f"chain=fell_next:{LOCAL}:1,guard_cut:{GROQ}:2" in caplog.text
    assert f"| Chain outcomes | fell_next `{LOCAL}` 1, guard_cut `{GROQ}` 2 |" in (tmp_path / "summary.md").read_text()


def test_a_counter_that_fails_never_breaks_the_report(caplog):
    def broken(*_args, **_kwargs):
        raise RuntimeError("redis down")

    score = rs.score_read(narration(None, reason="rate_limited"), [(GROQ, "rate_limited")])
    rs.report(score, logger=logging.getLogger("t"), summary_path=None, count=broken)  # does not raise
    rs.count_chain([("fell_figures", "nobody:x", 1)], count=broken)  # an unknown provider is skipped


def test_the_real_counter_takes_a_count_and_refuses_a_bad_one():
    calls = []

    def post(url, **kwargs):
        calls.append(kwargs["json"])
        return type("R", (), {"status_code": 200, "json": lambda _self: None})()

    env = {"UPSTASH_REDIS_REST_URL": "https://redis.test", "UPSTASH_REDIS_REST_TOKEN": "t0ken"}
    target = parse_chain(GROQ)[0]
    usage.count("guard_cut", target, n=3, env=env, argv=["free_evening_briefing.py"], post=post)
    assert calls[0][0][2:] == ["guard_cut", 3]
    calls.clear()
    for bad in (0, -1, True, 1.5):
        usage.count("guard_cut", target, n=bad, env=env, argv=["free_evening_briefing.py"], post=post)
    assert calls == []


# --------------------------------------------------------------------------------------------
# At the call sites.


def test_the_hosted_read_pass_counts_what_groq_did_before_handing_over_and_no_figures(monkeypatch, tmp_path, counted):
    run = ReadRun(monkeypatch, tmp_path, env={"FREE_READ_PASS": "hosted"}, answer=narration(None, reason="guard_blocked"))
    assert run.outputs == {"local_needed": "true"}
    assert counted.calls == [("guard_cut", GROQ, 1)]


def test_the_local_read_pass_counts_lyras_model_as_falling_to_the_next(monkeypatch, tmp_path, counted):
    ReadRun(monkeypatch, tmp_path, env={"FREE_READ_PASS": "local"}, answer=narration(PROSE, provider="local", model="gemma-4-e4b-qat"))
    assert counted.calls == [("fell_next", LOCAL, 1)]


def test_a_local_only_chain_writing_the_read_is_not_a_fall(monkeypatch, tmp_path, counted):
    ReadRun(monkeypatch, tmp_path, env={"FREE_READ_PASS": "local", "OPEN_MODEL_CHAIN": LOCAL}, answer=narration(PROSE, provider="local", model="gemma-4-e4b-qat"))
    assert counted.calls == []


def test_the_briefing_carries_the_hosted_pages_through_the_file_and_counts_the_evening_once(monkeypatch, tmp_path, counted):
    BriefingRun(monkeypatch, tmp_path, env={"FREE_BRIEFING_PASS": "hosted"}, writer=Writer(groq_fails={"https://rss-b."}))
    assert counted.calls == [], "nothing is counted until the evening ends"
    raw = json.loads((tmp_path / "state.json").read_text())
    assert raw["set_aside"][0]["last"] == GROQ
    BriefingRun(monkeypatch, tmp_path, env={"FREE_BRIEFING_PASS": "local"}, writer=Writer())
    assert counted.calls == [("fell_next", LOCAL, 1)]


def test_a_page_left_for_want_of_time_counts_the_figures_on_the_hosted_writer_that_failed_it(monkeypatch, tmp_path, counted):
    BriefingRun(monkeypatch, tmp_path, env={"FREE_BRIEFING_PASS": "hosted"}, writer=Writer(groq_fails={"https://rss-b."}))
    state_file = tmp_path / "state.json"
    raw = json.loads(state_file.read_text())
    raw["started_at"] -= 100_000
    state_file.write_text(json.dumps(raw))
    BriefingRun(monkeypatch, tmp_path, env={"FREE_BRIEFING_PASS": "local"}, writer=Writer())
    assert counted.calls == [("fell_figures", GROQ, 1)]


def test_with_no_local_model_a_page_groq_failed_counts_the_figures_in_the_hosted_pass(monkeypatch, tmp_path, counted):
    BriefingRun(monkeypatch, tmp_path, env={"FREE_BRIEFING_PASS": "hosted", "OPEN_MODEL_CHAIN": GROQ}, writer=Writer(groq_fails={"https://rss-b."}))
    assert counted.calls == [("fell_figures", GROQ, 1)]
