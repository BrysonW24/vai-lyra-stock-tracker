"""A move reads properly in a sentence a model wrote, on a rise, a fall and a flat day."""
from __future__ import annotations

import re
from pathlib import Path

import pytest

import workers.stock_scanner.daily_read as dr
from workers.stock_scanner.ai_read_guard import FactSheet, figures_in, guard_ai_read
from workers.stock_scanner.move_wording import move_wording

# What a model wrote, and what a reader sees.
CASES = [
    ("Semiconductors carried the session, posting up 3.2% on average.", "Semiconductors carried the session, up 3.2% on average."),
    ("Software lagged, posting down 0.8% on average.", "Software lagged, down 0.8% on average."),
    ("Software held its ground, posting flat on average.", "Software held its ground, flat on average."),
    ("AMD led that group with up 6.6%.", "AMD led that group, up 6.6%."),
    ("NOW weighed on that group with down 6.6%, while CRM held firm.", "NOW weighed on that group, down 6.6%, while CRM held firm."),
    ("AMD led that group with flat.", "AMD led that group, flat."),
    ("AMD led that group with unchanged, while CRM fell.", "AMD led that group, unchanged, while CRM fell."),
    ("AMD led, with up 6.6%.", "AMD led, up 6.6%."),
    ("With up 6.6%, AMD led that group.", "Up 6.6%, AMD led that group."),
    ("Posting down 2.0%, software lagged.", "Down 2.0%, software lagged."),
    ("Semiconductors posted up 3.2% on average.", "Semiconductors rose 3.2% on average."),
    ("Semiconductors posted down 3.2% on average.", "Semiconductors fell 3.2% on average."),
    ("Semiconductors posted flat on average.", "Semiconductors finished flat on average."),
    ("The semiconductor group averaged up 0.6%, led by AMD.", "The semiconductor group rose 0.6% on average, led by AMD."),
    ("The semiconductor group averaged down 0.6%, led by SWKS down 5.4%.", "The semiconductor group fell 0.6% on average, led by SWKS down 5.4%."),
    ("The semiconductor group averaged flat.", "The semiconductor group finished flat on average."),
    ("Software slid, averaging down 2.1% on average.", "Software slid, down 2.1% on average."),
    ("A broad sell-off with a median move of down 7.7%.", "A broad sell-off with a median move of -7.7%."),
    ("A quiet day with a median move of flat.", "A quiet day with a median move that was flat."),
    ("That left the median move barely positive at up 0.1%.", "That left the median move barely positive at +0.1%."),
    ("That pulled the median move to down 7.7%.", "That pulled the median move to -7.7%."),
    ("AMD rose by up 6.6%.", "AMD rose by 6.6%."),
    ("NOW fell by down 6.6%.", "NOW fell by 6.6%."),
    ("AMD posted a gain of up 6.6%.", "AMD posted a gain of 6.6%."),
    ("AMD gained up 6.6%.", "AMD gained 6.6%."),
    ("NOW lost down 6.6%.", "NOW lost 6.6%."),
    ("NVDA led at up 2.1% while SNOW lagged at down 1.9%.", "NVDA led, up 2.1% while SNOW lagged, down 1.9%."),
    ("NVDA led at flat.", "NVDA led, flat."),
    ("Software firmed, averaging up 2.1%.", "Software firmed, up 2.1% on average."),
    ("Software went nowhere, averaging flat.", "Software went nowhere, flat on average."),
    ("With down 6.6%, NOW weighed on that group.", "Down 6.6%, NOW weighed on that group."),
    ("With flat on average, software held its ground.", "Flat on average, software held its ground."),
    ("SNOW lagged at up 0.2%.", "SNOW lagged, up 0.2%."),
    ("SNOW lagged at flat.", "SNOW lagged, flat."),
    ("In a weak group, NVDA led at down 0.3%.", "In a weak group, NVDA led, down 0.3%."),
    ("That left the median move at flat.", "That left the median move flat."),
    ("It was a day with an average move of unchanged.", "It was a day with an average move that was unchanged."),
    ("That left the average move at flat.", "That left the average move flat."),
    ("AMD led that group - with up 6.6%.", "AMD led that group - up 6.6%."),
    ("NOW weighed on that group - with down 6.6%.", "NOW weighed on that group - down 6.6%."),
    ("AMD led that group - with flat.", "AMD led that group - flat."),
]
# Sentences that already read properly, or where "flat" and "unchanged" are not a move.
SAME = [
    "AMD led that group, up 6.6%.",
    "Software was down 0.8% on average, with AMD up 6.6%.",
    "The group was led by AMD up 6.6%.",
    "The median move was flat.",
    "AMD gained up to 6.6% during the session.",
    "The session ended with flat volume.",
    "Eight names finished up, and prices rose with 6.6% more names above their average.",
    "Mega-cap platforms were weighed down by MSFT down 3.6%.",
    "Setups went from flat to forming.",
    "The group finished close to flat.",
    "A late rally took the average move to flat.",
    "Setups went from forming to flat.",
    "The number of setups went from six to unchanged.",
    "The Fed left rates at unchanged.",
    "It was a session with up 60% of names rising.",
]


@pytest.mark.parametrize(("wrote", "reads"), CASES)
def test_a_rise_a_fall_and_a_flat_day_read_properly(wrote: str, reads: str) -> None:
    said = move_wording(wrote)
    assert said == reads
    assert move_wording(said) == said, "a second pass changes nothing"


@pytest.mark.parametrize("sentence", SAME)
def test_a_sentence_that_reads_properly_is_left_alone(sentence: str) -> None:
    assert move_wording(sentence) == sentence


def test_no_figure_and_no_direction_ever_changes() -> None:
    for wrote, reads in CASES:
        assert [(f.token, f.direction) for f in figures_in(reads)] == [(f.token, f.direction) for f in figures_in(wrote)], wrote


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
    # The guard judged the words that are sent.
    assert guard_ai_read(reads, _sheet(semis, amd)).text == reads


@pytest.mark.parametrize(
    "wrong",
    ["AMD led that group with up 9.9%.", "AMD led that group with down 6.6%.", "NVDA led that group with up 6.6%."],
    ids=["a figure the facts never gave", "the wrong way", "another company's move"],
)
def test_tidying_the_words_never_gets_a_wrong_move_past_the_guard(wrong: str) -> None:
    right = "Semiconductors rose 3.2% on average. AMD rose 6.6%."
    read = dr.guarded_narration(dr.Narration(None, "model", ""), f"{right} {wrong}", _sheet(3.2, 6.6))
    assert (read.text, read.guard_removed) == (right, 1)


def test_reads_real_models_wrote_come_out_with_no_pasted_move() -> None:
    fixtures = Path(__file__).resolve().parent / "fixtures"
    texts = [path.read_text(encoding="utf-8") for folder in ("bakeoff", "free-evals") for path in sorted((fixtures / folder).glob("*.json"))]
    pasted = re.compile(r"\b(?:posting|posted|averaged|averaging|with|of|at|to|by) (?:up|down) [0-9.]+%")
    assert sum(len(pasted.findall(text)) for text in texts) > 3, "the saved reads hold the fault"
    assert [found for text in texts for found in pasted.findall(move_wording(text))] == []
