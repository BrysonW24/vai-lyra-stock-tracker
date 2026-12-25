"""The content review on free models: the borrowed rubric, the chain, the reading, the agreement eval.

No network: every model answer is a fake `post`, every app answer a fake `get`.
"""
from __future__ import annotations

import json
from pathlib import Path


import pytest

import workers.stock_scanner.content_judge as paid
import workers.stock_scanner.open_content_judge as ocj
from workers.stock_scanner.app_client import AppError, Facts
from workers.stock_scanner.open_model import parse_chain

CONTRACTS = Path(__file__).resolve().parents[1] / "contracts" / "updates"
FIXTURE = json.loads((CONTRACTS / "facts-fixture.json").read_text(encoding="utf-8"))
FACTS = Facts(session=FIXTURE["session"], rows=FIXTURE["rows"], hash=FIXTURE["hash"], listed=FIXTURE["listed"], published=True)
ENV = {"GROQ_API_KEY": "test-key"}


def _verdict(scores=(4, 4, 4, 4, 4, 5), advice=False):
    return {
        "scores": dict(zip(paid.PILLARS, scores)),
        "reasons": {pillar: f"quotes the content for {pillar}" for pillar in paid.PILLARS},
        "advice_detected": advice,
        "advice_quote": "buy it" if advice else "",
        "summary": "Say what drove the session.",
    }


class Reply:
    def __init__(self, body, status=200):
        self.status_code = status
        self._body = body
        self.headers = {}
        self.text = json.dumps(body) if not isinstance(body, str) else body

    def json(self):
        if isinstance(self._body, str):
            raise ValueError("not json")
        return self._body


def _chat(content, *, prompt_tokens=900, completion_tokens=200):
    return Reply({"choices": [{"message": {"content": content}, "finish_reason": "stop"}], "usage": {"prompt_tokens": prompt_tokens, "completion_tokens": completion_tokens}, "model": "openai/gpt-oss-120b"})


def _poster(*answers):
    calls = []
    queue = list(answers)

    def post(url, **kwargs):
        calls.append({"url": url, **kwargs})
        answer = queue.pop(0)
        return answer if isinstance(answer, Reply) else _chat(answer)

    post.calls = calls
    return post


CONTENT = ocj.Content("market_read", "2026-12-11", "Chip makers carried a broad rally, led by QXRT.", "<facts>QXRT up 9.2%</facts>")


# --------------------------------------------------------------------------------------------
# Same rubric as the paid review, free models only.


def test_the_free_review_borrows_the_paid_rubric_schema_and_parser_unchanged():
    assert ocj.SYSTEM_PROMPT is paid.SYSTEM_PROMPT
    assert ocj.SCHEMA is paid.SCHEMA
    assert ocj.PILLARS == paid.PILLARS
    assert ocj.RUBRIC_VERSION == paid.RUBRIC_VERSION
    assert ocj.PROMPT_VERSION.startswith("open_content_judge@")


def test_only_free_providers_are_ever_asked(monkeypatch):
    monkeypatch.setenv("OPEN_MODEL_CHAIN", "openrouter:some/paid-model,groq:openai/gpt-oss-120b")
    assert [target.spec for target in ocj.free_chain()] == ["groq:openai/gpt-oss-120b"]
    monkeypatch.setenv("OPEN_MODEL_CHAIN", "openrouter:some/paid-model")
    assert [target.provider.name for target in ocj.free_chain()] == ["local"]  # the floor, never the paid one


def test_the_prompt_carries_reader_measures_evidence_and_content_but_no_book():
    prompt = ocj.build_prompt(CONTENT)
    assert "<reader>" in prompt and "shared" in prompt and "about no one's holdings" in prompt
    assert '"words": 9' in prompt
    assert "<facts>QXRT up 9.2%</facts>" in prompt
    assert '<content kind="market_read">' in prompt
    assert prompt.rstrip().endswith("Answer with the JSON object only.")


# --------------------------------------------------------------------------------------------
# One judgement down the chain.


def test_a_full_verdict_from_the_first_model_decides():
    post = _poster(json.dumps(_verdict()))
    verdict = ocj.judge(CONTENT, parse_chain("groq:openai/gpt-oss-120b"), env=ENV, post=post)
    assert verdict.scores == dict(zip(paid.PILLARS, (4, 4, 4, 4, 4, 5)))
    assert verdict.mean == 4.17
    assert verdict.target == "groq:openai/gpt-oss-120b"
    assert (verdict.input_tokens, verdict.output_tokens) == (900, 200)
    assert verdict.tried == (("groq:openai/gpt-oss-120b", "ok"),)
    body = post.calls[0]["json"]
    assert body["temperature"] == 0.0
    assert body["messages"][0]["content"] == paid.SYSTEM_PROMPT


def test_a_fenced_answer_still_parses():
    post = _poster("Here you go:\n```json\n" + json.dumps(_verdict(advice=True)) + "\n```")
    verdict = ocj.judge(CONTENT, parse_chain("groq:openai/gpt-oss-120b"), env=ENV, post=post)
    assert verdict.advice_detected is True and verdict.advice_quote == "buy it"


@pytest.mark.parametrize(
    "bad",
    [
        "not json at all",
        json.dumps({**_verdict(), "scores": {**_verdict()["scores"], "insight": 7}}),  # out of range
        json.dumps({**_verdict(), "scores": {pillar: 3 for pillar in paid.PILLARS[:5]}}),  # a pillar missing
        json.dumps({**_verdict(), "scores": {**_verdict()["scores"], "clarity": True}}),  # a bool is not a score
    ],
)
def test_an_answer_that_is_not_a_full_verdict_hands_over_to_the_next_model(bad):
    post = _poster(bad, json.dumps(_verdict((3, 3, 3, 3, 3, 3))))
    verdict = ocj.judge(CONTENT, parse_chain("groq:openai/gpt-oss-120b,groq:openai/gpt-oss-20b"), env=ENV, post=post)
    assert verdict.target == "groq:openai/gpt-oss-20b"
    assert verdict.mean == 3.0
    assert verdict.tried == (("groq:openai/gpt-oss-120b", "unparsable"), ("groq:openai/gpt-oss-20b", "ok"))


def test_no_model_left_is_a_verdict_with_no_scores_and_the_last_reason():
    post = _poster(Reply({"error": "down"}, status=503), "still not json")
    verdict = ocj.judge(CONTENT, parse_chain("groq:openai/gpt-oss-120b,groq:openai/gpt-oss-20b"), env=ENV, post=post, sleep=lambda _s: None)
    assert verdict.scores is None and verdict.mean == 0.0
    assert verdict.reason == "unparsable"
    assert [reason for _spec, reason in verdict.tried][1] == "unparsable"


def test_a_missing_key_is_a_failure_not_a_crash():
    verdict = ocj.judge(CONTENT, parse_chain("groq:openai/gpt-oss-120b"), env={}, post=_poster())
    assert verdict.scores is None and verdict.reason == "no_key"


def test_a_local_model_gets_room_to_think():
    assert ocj.output_budget(parse_chain("local:gemma-4-e4b-qat")[0]) > ocj.output_budget(parse_chain("groq:openai/gpt-oss-120b")[0])


# --------------------------------------------------------------------------------------------
# What the free writers published.


def _get(read, status=200):
    def get(url, **_kwargs):
        assert url.endswith("/api/updates/latest")
        return Reply({"ok": True, "read": read}, status=status)

    return get


READ = {
    "session": FIXTURE["session"],
    "prose": "Chip makers carried the session.",
    "figures": [{"title": "On the session", "lines": ["46 up, 14 down", "Median up 1.8%"]}],
}


def test_the_newest_read_is_judged_against_the_sheet_its_writer_was_given():
    found = ocj.published_content("https://app.test", get=_get(READ), fetch=lambda _url: FACTS)
    assert [(content.kind, content.label) for content in found] == [("market_read", FIXTURE["session"])]
    assert "<facts>" in found[0].evidence and "fact sheet below" in found[0].evidence
    assert found[0].text == "Chip makers carried the session."


def test_when_the_app_has_moved_on_the_read_is_judged_against_its_printed_figures():
    later = Facts(session="2099-01-02", rows=FACTS.rows, hash="x", listed=FACTS.listed, published=False)
    found = ocj.published_content("https://app.test", get=_get(READ), fetch=lambda _url: later)
    assert "<figures>" in found[0].evidence and "46 up, 14 down" in found[0].evidence


def test_facts_the_app_will_not_serve_fall_back_to_the_printed_figures():
    def refuse(_url):
        raise AppError("refused", 503)

    found = ocj.published_content("https://app.test", get=_get(READ), fetch=refuse)
    assert "Median up 1.8%" in found[0].evidence


def test_a_saved_copy_is_not_reviewed_as_the_newest_read():
    def saved(url, **_kwargs):
        return Reply({"ok": True, "read": READ, "saved": True}, status=200)

    with pytest.raises(AppError) as caught:
        ocj.fetch_latest_read("https://app.test", get=saved)
    assert caught.value.reason == "saved_copy"


def test_no_published_read_is_nothing_to_review():
    assert ocj.published_content("https://app.test", get=_get(None), fetch=lambda _url: FACTS) == []
    assert ocj.published_content("https://app.test", get=_get({"session": "x", "prose": ""}), fetch=lambda _url: FACTS) == []


def test_an_app_that_does_not_answer_raises_a_safe_reason():
    with pytest.raises(AppError) as caught:
        ocj.fetch_latest_read("https://app.test", get=_get(READ, status=500))
    assert caught.value.reason == "refused"


def test_review_scores_what_was_published_and_writes_numbers_only_to_the_summary(tmp_path, monkeypatch):
    summary, results = tmp_path / "summary.md", tmp_path / "review.json"
    monkeypatch.setenv("GITHUB_STEP_SUMMARY", str(summary))
    monkeypatch.setenv("FREE_REVIEW_RESULTS", str(results))
    monkeypatch.setenv("OPEN_MODEL_CHAIN", "groq:openai/gpt-oss-120b")
    seen = {}

    def fake_judge(content, chain, **_call):
        seen["chain"] = [target.spec for target in chain]
        return ocj.OpenVerdict(dict(zip(paid.PILLARS, (4, 3, 4, 3, 5, 5))), {"insight": "SECRET REASON"}, target="groq:openai/gpt-oss-120b", seconds=1.4, input_tokens=2100, output_tokens=260)

    monkeypatch.setattr(ocj, "judge", fake_judge)
    assert ocj.review(get=_get(READ), fetch=lambda _url: FACTS) == 0
    assert seen["chain"] == ["groq:openai/gpt-oss-120b"]
    text = summary.read_text()
    assert "| 4 | 3 | 4 | 3 | 5 | 5 | 4.00 | no |" in text and "2100 / 260" in text
    assert "SECRET REASON" not in text and "Chip makers" not in text  # public logs: no content, no reasons
    saved = json.loads(results.read_text())
    assert saved["reviews"][0]["verdict"]["reasons"]["insight"] == "SECRET REASON"  # the artifact keeps them


def test_published_content_no_model_could_review_turns_the_run_red(tmp_path, monkeypatch):
    monkeypatch.setenv("GITHUB_STEP_SUMMARY", str(tmp_path / "s.md"))
    monkeypatch.setenv("FREE_REVIEW_RESULTS", str(tmp_path / "r.json"))
    monkeypatch.setattr(ocj, "judge", lambda content, chain, **_call: ocj.OpenVerdict(None, reason="rate_limited"))
    assert ocj.review(get=_get(READ), fetch=lambda _url: FACTS) == 1
    assert "no verdict (rate_limited)" in (tmp_path / "s.md").read_text()


def test_an_app_that_is_down_turns_the_run_red_and_nothing_is_published_is_quiet(tmp_path, monkeypatch):
    monkeypatch.setenv("GITHUB_STEP_SUMMARY", str(tmp_path / "s.md"))
    assert ocj.review(get=_get(READ, status=502), fetch=lambda _url: FACTS) == 1
    assert ocj.review(get=_get(None), fetch=lambda _url: FACTS) == 0


# --------------------------------------------------------------------------------------------
# Agreement with the reference verdicts.


def test_the_reference_cases_are_synthetic_complete_and_span_the_scale():
    cases = ocj.load_cases()
    assert len(cases) >= 8
    means = []
    for case in cases:
        assert case["synthetic"] is True
        assert set(case["reference"]["scores"]) == set(paid.PILLARS)
        assert all(0 <= score <= 5 for score in case["reference"]["scores"].values())
        assert "—" not in json.dumps(case, ensure_ascii=False)  # plain hyphens only
        means.append(sum(case["reference"]["scores"].values()) / 6)
    assert min(means) < 2.5 and max(means) > 4.0
    assert sum(case["reference"]["advice_detected"] for case in cases) >= 2
    assert {case["kind"] for case in cases} == {"market_read", "briefing"}


def _as_reference(case, shift=0, advice=None):
    scores = {pillar: max(0, min(5, score + shift)) for pillar, score in case["reference"]["scores"].items()}
    flag = case["reference"]["advice_detected"] if advice is None else advice
    return ocj.OpenVerdict(scores, advice_detected=flag, seconds=2.0, input_tokens=1000, output_tokens=300)


def test_a_judge_that_matches_the_references_agrees_on_everything():
    cases = ocj.load_cases()
    row = ocj.agreement([(case, _as_reference(case)) for case in cases])
    assert (row["exact"], row["within_one"], row["mean_distance"]) == (1.0, 1.0, 0.0)
    assert row["advice_agreed"] == row["judged"] == len(cases)
    assert row["order_agreed"] == row["order_pairs"] > 0
    assert (row["seconds_mean"], row["tokens_in_mean"], row["tokens_out_mean"]) == (2.0, 1000, 300)


def test_a_judge_one_point_generous_everywhere_is_within_one_but_never_exact():
    cases = ocj.load_cases()
    row = ocj.agreement([(case, _as_reference(case, shift=1)) for case in cases])
    assert row["exact"] < 0.3 and row["within_one"] == 1.0
    assert row["order_agreed"] >= row["order_pairs"] - 2  # clipping at 5 can tie a pair, nothing more


def test_a_judge_that_scores_everything_the_same_gets_the_order_wrong():
    cases = ocj.load_cases()
    flat = {pillar: 4 for pillar in paid.PILLARS}
    row = ocj.agreement([(case, ocj.OpenVerdict(flat)) for case in cases])
    assert row["order_agreed"] == 0 and row["order_pairs"] > 0
    assert row["advice_agreed"] == len(cases) - sum(case["reference"]["advice_detected"] for case in cases)


def test_failures_are_counted_and_named_not_scored():
    cases = ocj.load_cases()
    results = [(case, _as_reference(case)) for case in cases[:-1]] + [(cases[-1], ocj.OpenVerdict(None, reason="no_key"))]
    row = ocj.agreement(results)
    assert (row["cases"], row["judged"], row["failures"]) == (len(cases), len(cases) - 1, ["no_key"])


def test_the_agreement_table_is_numbers_only():
    cases = ocj.load_cases()
    row = {"target": "groq:openai/gpt-oss-120b", **ocj.agreement([(case, _as_reference(case)) for case in cases])}
    table = ocj.render_agreement([row])
    assert f"| `groq:openai/gpt-oss-120b` | {len(cases)}/{len(cases)} | 100% | 100% | 0.00 |" in table
    assert all(case["content"][:20] not in table for case in cases)


def test_eval_scores_each_free_model_on_its_own_and_paces_a_hosted_one(tmp_path, monkeypatch):
    monkeypatch.setenv("FREE_EVAL_TARGETS", "groq:openai/gpt-oss-120b,openrouter:some/paid-model")
    monkeypatch.setenv("FREE_REVIEW_RESULTS", str(tmp_path / "eval.json"))
    monkeypatch.setenv("GITHUB_STEP_SUMMARY", str(tmp_path / "s.md"))
    asked, slept = [], []

    def fake_judge(content, chain, **_call):
        asked.append([target.spec for target in chain])
        case = next(case for case in ocj.load_cases() if case["content"] == content.text)
        return _as_reference(case)

    monkeypatch.setattr(ocj, "judge", fake_judge)
    assert ocj.evaluate(sleep=slept.append) == 0
    cases = ocj.load_cases()
    assert asked == [["groq:openai/gpt-oss-120b"]] * len(cases)  # one model per verdict, the paid one never asked
    assert slept == [ocj.HOSTED_PAUSE] * len(cases)
    saved = json.loads((tmp_path / "eval.json").read_text())
    assert saved["agreement"][0]["exact"] == 1.0 and len(saved["cases"]) == len(cases)


def test_eval_with_no_free_model_exits_two(monkeypatch):
    monkeypatch.setenv("FREE_EVAL_TARGETS", "openrouter:some/paid-model")
    assert ocj.evaluate(sleep=lambda _s: None) == 2


def test_check_says_whether_anything_is_published_without_a_model(tmp_path, monkeypatch):
    out = tmp_path / "out"
    monkeypatch.setenv("GITHUB_OUTPUT", str(out))
    assert ocj.check(get=_get(READ)) == 0
    assert ocj.check(get=_get(None)) == 0
    assert out.read_text() == "needed=true\nneeded=false\n"
    assert ocj.check(get=_get(READ, status=503)) == 1


def test_main_routes_review_eval_check_and_rejects_anything_else(monkeypatch):
    monkeypatch.setattr(ocj, "review", lambda: 11)
    monkeypatch.setattr(ocj, "evaluate", lambda: 12)
    monkeypatch.setattr(ocj, "check", lambda: 13)
    assert ocj.main([]) == 11 and ocj.main(["review"]) == 11 and ocj.main(["eval"]) == 12 and ocj.main(["check"]) == 13
    assert ocj.main(["publish"]) == 2


def test_nothing_here_reaches_a_paid_key():
    source = Path(ocj.__file__).read_text(encoding="utf-8")
    for name in ("ANTHROPIC_API_KEY", "OPENAI_API_KEY", "import anthropic", "import openai"):
        assert name not in source


