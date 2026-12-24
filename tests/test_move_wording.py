"""A move reads properly in a sentence a model wrote. The same cases are asserted of the app's copy in
src/lib/ai/guardrails/__tests__/move-wording.test.ts."""
from __future__ import annotations

import json
import re
from pathlib import Path

import pytest

import workers.stock_scanner.daily_read as dr
from workers.stock_scanner.ai_read_guard import FactSheet, figures_in, guard_ai_read
from workers.stock_scanner.move_wording import move_wording

CONTRACT = json.loads((Path(__file__).resolve().parents[1] / "contracts" / "guardrails" / "move-wording.json").read_text(encoding="utf-8"))


@pytest.mark.parametrize("case", CONTRACT["cases"], ids=lambda case: case["wrote"])
def test_a_rise_a_fall_and_a_flat_day_read_properly(case: dict[str, str]) -> None:
    said = move_wording(case["wrote"])
    assert said == case["reads"]
    assert move_wording(said) == said, "a second pass changes nothing"


@pytest.mark.parametrize("sentence", CONTRACT["same"])
def test_a_sentence_that_reads_properly_is_left_alone(sentence: str) -> None:
    assert move_wording(sentence) == sentence


def test_no_figure_and_no_direction_ever_changes() -> None:
    for case in CONTRACT["cases"]:
        wrote, reads = figures_in(case["wrote"]), figures_in(case["reads"])
        assert [(f.token, f.direction) for f in reads] == [(f.token, f.direction) for f in wrote], case["wrote"]


def _sheet(semis: float, amd: float) -> FactSheet:
    sheet = FactSheet()
    sheet.say(sheet.about_subject("semiconductors", f"semiconductors {dr.move_words(semis)} on average") + ", led by " + sheet.about("AMD", f"AMD {dr.move_words(amd)}") + ".")
    return sheet


@pytest.mark.parametrize(
    ("semis", "amd", "reads"),
    [
        (3.2, 6.6, "Semiconductors carried the session, up 3.2% on average. AMD led that group, up 6.6%."),
        (-3.2, -6.6, "Semiconductors carried the session, down 3.2% on average. AMD led that group, down 6.6%."),
        (0.0, 0.0, "Semiconductors carried the session, flat on average. AMD led that group, flat."),
    ],
)
def test_the_read_seen_live_now_reads_properly(semis: float, amd: float, reads: str) -> None:
    wrote = f"Semiconductors carried the session, posting {dr.move_words(semis)} on average. AMD led that group with {dr.move_words(amd)}."
    # Both the Updates read and the read sent to Telegram take their text from here.
    read = dr.guarded_narration(dr.Narration(None, "model", ""), wrote, _sheet(semis, amd))
    assert (read.text, read.guard_removed) == (reads, 0)
    # The guard still accepts what is sent.
    assert guard_ai_read(reads, _sheet(semis, amd)).removed == []


def test_reads_real_models_wrote_come_out_with_no_pasted_move() -> None:
    fixtures = Path(__file__).resolve().parent / "fixtures"
    texts = [path.read_text(encoding="utf-8") for folder in ("bakeoff", "free-evals") for path in sorted((fixtures / folder).glob("*.json"))]
    pasted = re.compile(r"\b(?:posting|posted|averaged|averaging|with|of|at|to|by) (?:up|down) [0-9.]+%")
    assert sum(len(pasted.findall(text)) for text in texts) > 3, "the saved reads hold the fault"
    assert [found for text in texts for found in pasted.findall(move_wording(text))] == []
