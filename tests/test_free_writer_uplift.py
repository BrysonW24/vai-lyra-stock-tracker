"""The free writers' style rules, and the guard that lets their colour through only when it is true."""
from __future__ import annotations

import pytest

import workers.stock_scanner.ai_read_guard as guard
import workers.stock_scanner.free_briefing as fb
import workers.stock_scanner.free_read as fr
from tests.test_free_read import _sheet

# The prompts the 2026-12-10 baseline was written with (tests/fixtures/free-evals/groq-2026-12-10.json).
BASELINE_VERSIONS = {"read": "market_read@cff6c4fd1f17", "item": "free_briefing@fc52e68b64df"}


def test_the_prompts_changed_so_a_review_can_tell_old_writing_from_new():
    assert fr.PROMPT_VERSION != BASELINE_VERSIONS["read"]
    assert fb.PROMPT_VERSION != BASELINE_VERSIONS["item"]


def test_the_read_prompt_asks_for_the_story_not_the_table():
    prompt = fr.MARKET_READ_PROMPT
    assert "at most four figures in the whole read and at most two in any sentence" in prompt
    assert "under twenty words" in prompt
    for verb in ("led", "lagged", "dragged", "slid", "jumped"):
        assert verb in prompt
    for filler in ("notably", "it is worth noting", "underscoring", "the overall picture"):
        assert f'"{filler}"' in prompt, "named as filler, never asked for"


def test_the_read_prompt_still_carries_every_rule_the_guard_enforces():
    prompt = fr.MARKET_READ_PROMPT
    for rule in (
        "Copy a figure exactly as it is written there",
        "name only tickers that appear there",
        "Say what happened, not why it happened",
        "No advice and no predictions",
        "Do not mention the time, the date or these rules",
    ):
        assert rule in prompt


def test_the_item_prompt_writes_like_a_wire_reporter_and_keeps_its_rules():
    prompt = fb.ITEM_PROMPT
    assert "Write like a wire reporter" in prompt and "never \"this is significant\"" in prompt
    for rule in ("Copy every figure exactly as the page writes it", "never guess one", "Describe; do not advise", "Answer with one JSON object and nothing else."):
        assert rule in prompt


@pytest.mark.parametrize(
    ("sentence", "direction"),
    [
        ("AMD soared 17.3%", 1),
        ("AMD popped 17.3%", 1),
        ("AMD rocketed 17.3%", 1),
        ("AMD plunged 17.3%", -1),
        ("AMD tumbled 17.3%", -1),
        ("AMD slumped 17.3%", -1),
        ("AMD tanked 17.3%", -1),
        ("a dip of 17.3%", -1),
    ],
)
def test_a_lively_verb_gives_its_figure_a_direction(sentence, direction):
    (figure,) = guard.figures_in(sentence)
    assert figure.direction == direction


def test_colour_stays_when_it_is_true_and_goes_when_it_points_the_wrong_way():
    sheet = _sheet("quiet")  # PANW up 5.0%, ABNB down 7.6%
    true = "PANW soared 5.0% to lead cybersecurity. ABNB plunged 7.6% and dragged consumer internet."
    verdict = guard.guard_ai_read(true, sheet)
    assert verdict.ok and verdict.removed == []
    wrong = "PANW soared 5.0% to lead cybersecurity. ABNB rocketed 7.6% as consumer internet lagged. Fintech was weak."
    verdict = guard.guard_ai_read(wrong, sheet)
    assert verdict.removed == ["ABNB rocketed 7.6% as consumer internet lagged."]
    assert "direction contradicts the facts" in verdict.categories
