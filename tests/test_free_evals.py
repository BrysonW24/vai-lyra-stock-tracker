"""The free writers' scorecard: zest, figures right, sentences cut, latency and tokens per model."""
from __future__ import annotations

import json
from pathlib import Path

import pytest

import workers.stock_scanner.free_evals as fe
import workers.stock_scanner.model_bakeoff as mb
import workers.stock_scanner.open_model as om
from tests.test_free_briefing import _answer
from tests.test_free_read import GOOD, INVENTED
from tests.test_open_model import FakeResponse, Recorder, chat

SESSIONS, ARTICLES = mb.load_fixtures()
QUIET = next(session for session in SESSIONS if session["label"] == "quiet")
FUNDING = next(article for article in ARTICLES if article["label"] == "private-funding-round")
ROUNDUP = next(article for article in ARTICLES if article["label"] == "weekly-roundup")
RECORDED = json.loads((Path(__file__).parent / "fixtures" / "free-evals" / "groq-2026-12-10.json").read_text(encoding="utf-8"))

# Invented tickers: zest reads the writing, not the facts, so the samples need no real company.
LIVELY = (
    "Chip makers carried the session, led by QRTZ up 6.1% as the group shrugged off early selling. "
    "Software lagged, dragged by NWND sliding 4.2%.\n\n"
    "QRTZ is now a strong setup, its turn from the lows firming. NWND dropped off the watchlist."
)
RECITED = (
    "The session saw 31 names up and 30 names down, a median of 0.1%, with QRTZ up 6.1%, NWND down 4.2%, "
    "PLMB up 3.3%, KDOR down 2.9% and VNTA up 2.2%, while the group averages were 2.4%, 1.1%, 0.8% and 0.3%. "
    "It is worth noting that the overall picture may possibly suggest that the session could potentially be "
    "seen as somewhat mixed, underscoring the broad landscape of moves across the scanned universe today."
)


def test_a_lively_read_outscores_a_recited_one_and_each_part_says_why():
    lively, recited = fe.read_zest(LIVELY), fe.read_zest(RECITED)
    assert lively.score > recited.score + 30
    assert set(lively.parts) == set(fe.ZEST_PARTS)
    assert lively.parts == {"names": 1.0, "numbers": 1.0, "why": 1.0, "watch": 1.0, "plain": 1.0, "lively": 1.0, "clean": 1.0}
    assert recited.parts["numbers"] < 0.5, "a string of figures is a table read aloud"
    assert recited.parts["plain"] == 0.0, "two sentences of forty words are not plain"
    assert recited.parts["clean"] == 0.0, "filler and stacked hedges"
    assert recited.parts["why"] == 0.0 and recited.parts["watch"] == 0.0 and recited.parts["lively"] == 0.0


def test_watch_needs_a_named_ticker_beside_a_setup_word_and_why_needs_a_driver():
    assert fe.read_zest("Strong setups thinned out across the board. The session was quiet.").parts["watch"] == 0.0
    assert fe.read_zest("QRTZ became a strong setup. The session was quiet.").parts["watch"] == 1.0
    assert fe.read_zest("Prices moved today. The session was quiet.").parts["why"] == 0.0
    assert fe.read_zest("Chips were dragged lower by QRTZ. The rally was led by software.").parts["why"] == 1.0


def test_the_plain_rise_and_fall_verbs_are_correct_but_not_lively():
    flat = fe.read_zest("QRTZ rose 2.0%. NWND fell 1.0%. PLMB gained 3.0%. KDOR lost 4.0%.")
    assert flat.parts["lively"] == 0.0
    assert fe.read_zest("QRTZ jumped 2.0%. NWND slid 1.0%.").parts["lively"] == 1.0


def test_nothing_written_has_no_zest():
    assert fe.read_zest("").score == 0 and fe.item_zest({}).score == 0


def test_an_item_with_a_real_why_and_risks_beats_one_with_generic_lines():
    good = fe.item_zest(_answer())
    generic = fe.item_zest(_answer(why_it_matters="This is significant.", risks="Risks remain."))
    assert good.parts["why"] == 1.0 and good.parts["watch"] == 1.0 and good.parts["names"] == 1.0
    assert generic.parts["why"] == 0.0 and generic.parts["watch"] == 0.0
    assert good.score > generic.score
    no_figure = fe.item_zest(_answer(lead="Lumen Foundry raises a large round for photonic AI chips.", what_happened="It raised new money.", why_it_matters="The money funds its second chip and reserves packaging capacity.", risks="Its chips depend on a single packaging supplier for now."))
    assert no_figure.parts["numbers"] == 0.5, "a page may print no figure: neither rewarded nor punished"


def test_a_read_is_scored_with_the_guard_that_ships():
    right = fe.score_read(GOOD, QUIET)
    assert right.passed and right.figures_wrong == 0 and right.figures_written >= 4 and right.sentences_cut == 0
    assert right.zest is not None and right.zest.score > 0
    wrong = fe.score_read(INVENTED, QUIET)
    assert not wrong.passed and wrong.zest is None, "a blocked read reached no reader, so it has no zest"
    assert wrong.figures_wrong >= 2 and wrong.figures_written >= wrong.figures_wrong
    assert wrong.sentences_cut == wrong.sentences_written == 2


def test_an_item_is_scored_with_the_briefings_own_check():
    kept = fe.score_item(json.dumps(_answer()), FUNDING, set())
    assert kept.answered and kept.kept and kept.figures_wrong == 0 and kept.figures_written >= 3 and kept.zest is not None
    invented = fe.score_item(json.dumps(_answer(lead="Lumen raises $3 billion.")), FUNDING, set())
    assert invented.answered and not invented.kept and invented.figures_wrong == 1 and invented.zest is None
    skipped = fe.score_item('{"skip": true}', ROUNDUP, set())
    assert not skipped.answered and skipped.figures_written == 0
    assert not fe.score_item("not json", FUNDING, set()).answered


def _row(rows, job, target):
    return next(row for row in rows if row["job"] == job and row["target"] == target)


def test_the_recorded_groq_writing_scores_as_the_baseline_says():
    """The baseline the free writers are measured against: what gpt-oss-120b and gpt-oss-20b wrote
    in the 2026-12-10 bake-off, scored offline. A change to the scorer that moves these numbers is a
    change to the yardstick, and must say so."""
    rows = fe.scorecard(RECORDED["cases"], SESSIONS, ARTICLES)
    big = _row(rows, "read", "groq:openai/gpt-oss-120b")
    assert (big["passed"], big["calls"]) == (3, 3)
    assert (big["figures_right"], big["figures_written"]) == (47, 48)
    assert (big["sentences_cut"], big["sentences_written"]) == (1, 17)
    assert big["zest"] == 75 and big["zest_parts"]["numbers"] < 0.5, "120b recites: its weak spot is too many figures"
    assert big["seconds_mean"] == 0.9 and big["tokens_in_mean"] == 1480 and big["tokens_out_mean"] == 281
    small = _row(rows, "read", "groq:openai/gpt-oss-20b")
    assert (small["figures_right"], small["figures_written"]) == (40, 43)
    assert (small["sentences_cut"], small["sentences_written"]) == (4, 19)
    items = _row(rows, "briefing", "groq:openai/gpt-oss-120b")
    assert (items["passed"], items["calls"], items["figures_right"], items["figures_written"]) == (3, 4, 21, 21)
    assert items["failures"] == ["api_400"]


def test_the_scorecard_markdown_holds_numbers_and_labels_never_the_writing():
    rows = fe.scorecard(RECORDED["cases"], SESSIONS, ARTICLES)
    markdown = fe.render(rows)
    assert "| read | `groq:openai/gpt-oss-120b` | 3/3 (100%) | 47/48 (98%) | 1/17 (6%) | 75 (of 3) |" in markdown
    assert "Zest, part by part" in markdown
    for case in RECORDED["cases"]:
        for sentence in (case.get("text") or "").split(". "):
            if len(sentence) > 25:
                assert sentence not in markdown


def test_only_free_providers_are_ever_asked():
    targets = om.parse_chain("openrouter:some/model,groq:openai/gpt-oss-120b,local:gemma-4-e4b-qat")
    assert [target.spec for target in fe.free_targets(targets)] == ["groq:openai/gpt-oss-120b", "local:gemma-4-e4b-qat"]
    assert [target.spec for target in om.parse_chain(fe.DEFAULT_TARGETS)] == ["groq:openai/gpt-oss-120b", "local:gemma-4-e4b-qat"]


def _clear(monkeypatch, tmp_path):
    for name in (fe.TARGETS_ENV, fe.RESULTS_ENV, fe.REPEATS_ENV, fe.TASKS_ENV):
        monkeypatch.delenv(name, raising=False)
    summary = tmp_path / "summary.md"
    monkeypatch.setenv("GITHUB_STEP_SUMMARY", str(summary))
    return summary


def test_run_measures_each_free_model_and_writes_the_scorecard_to_the_summary(monkeypatch, tmp_path, capsys):
    summary = _clear(monkeypatch, tmp_path)
    out = tmp_path / "evals.json"
    monkeypatch.setenv(fe.TARGETS_ENV, "local:gemma-4-e4b-qat,openrouter:some/model")
    monkeypatch.setenv(fe.RESULTS_ENV, str(out))
    reads = [FakeResponse(payload=chat(GOOD, usage=(1400, 300))) for _ in SESSIONS]
    items = [FakeResponse(payload=chat(json.dumps(_answer()), usage=(1300, 250))) for _ in ARTICLES]
    post = Recorder(*reads, *items)
    monkeypatch.setattr(om.requests, "post", post)
    assert fe.main(["run"]) == 0
    assert all("openrouter" not in call["url"] for call in post.calls), "a provider that is not free is never asked"
    assert len(post.calls) == len(SESSIONS) + len(ARTICLES)
    stored = json.loads(out.read_text(encoding="utf-8"))
    read = _row(stored["scorecard"], "read", "local:gemma-4-e4b-qat")
    assert read["calls"] == 3 and read["passed"] >= 1 and read["tokens_in_mean"] == 1400 and read["tokens_out_mean"] == 300
    briefing = _row(stored["scorecard"], "briefing", "local:gemma-4-e4b-qat")
    assert briefing["calls"] == len(ARTICLES) and briefing["tokens_out_mean"] == 250
    written = summary.read_text(encoding="utf-8")
    assert "Free writers: scorecard" in written and "`local:gemma-4-e4b-qat`" in written
    assert GOOD.split(".")[0] not in written and GOOD.split(".")[0] not in capsys.readouterr().out


def test_a_run_in_which_no_model_answered_says_so_with_its_exit_code(monkeypatch, tmp_path):
    _clear(monkeypatch, tmp_path)
    monkeypatch.setenv(fe.TARGETS_ENV, "local:gemma-4-e4b-qat")
    monkeypatch.setenv(fe.RESULTS_ENV, str(tmp_path / "evals.json"))
    monkeypatch.setattr(om.requests, "post", Recorder(FakeResponse(status=503)))
    assert fe.main(["run"]) == 1
    monkeypatch.setenv(fe.TARGETS_ENV, "openrouter:some/model")
    assert fe.main(["run"]) == 2, "no free target: nothing to measure"


def test_score_reads_saved_bakeoff_files(monkeypatch, tmp_path, capsys):
    summary = _clear(monkeypatch, tmp_path)
    saved = tmp_path / "bakeoff-hosted.json"
    saved.write_text(json.dumps({"cases": RECORDED["cases"]}), encoding="utf-8")
    assert fe.main(["score", str(saved), str(tmp_path / "missing.json")]) == 0
    assert "47/48 (98%)" in capsys.readouterr().out and "47/48 (98%)" in summary.read_text(encoding="utf-8")
    assert fe.main(["score", str(tmp_path / "missing.json")]) == 1
    assert fe.main(["nonsense"]) == 2


@pytest.mark.parametrize("job", ["read", "briefing"])
def test_a_model_that_never_answered_has_a_row_with_its_failure_and_no_scores(job):
    task = "read" if job == "read" else "item"
    label = QUIET["label"] if job == "read" else FUNDING["label"]
    rows = fe.scorecard([{"task": task, "case": label, "target": "groq:openai/gpt-oss-120b", "reason": "rate_limit", "passed": False}], SESSIONS, ARTICLES)
    (row,) = rows
    assert row["failures"] == ["rate_limit"] and row["zest"] is None and row["seconds_mean"] is None and row["figures_written"] == 0
    assert "rate_limit" in fe.render(rows)
