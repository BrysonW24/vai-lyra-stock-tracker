"""Python half of the Langfuse trace-shape contract.

The SAME fixture (contracts/langfuse/trace-shape.json) is asserted by the app's TypeScript tracer
under src/lib/ai/langfuse. Together they keep one trace shape: a trace from a nightly job and a
trace from the app carry the same attributes, scores, units and failure flag, and the same scrub.
If either side drifts from the fixture, its suite goes red.
"""

from __future__ import annotations

import json
from pathlib import Path

import pytest

from workers.stock_scanner.langfuse_trace import (
    GENERATION_UNITS,
    is_failure,
    normalize_outcome,
    normalize_trace_id,
    score_bodies,
    scrub_text,
    span_attributes,
)

CONTRACT = json.loads((Path(__file__).resolve().parents[1] / "contracts" / "langfuse" / "trace-shape.json").read_text())


def test_the_contract_has_cases():
    assert len(CONTRACT["generations"]) >= 4
    assert len(CONTRACT["scrub"]) >= 8


def test_no_expected_trace_carries_a_prompt_or_an_answer():
    handed_text = [c for c in CONTRACT["generations"] if c["input"].get("input_text") or c["input"].get("output_text")]
    assert handed_text, "the contract should hand the tracer some text to prove it is dropped"
    for case in CONTRACT["generations"]:
        keys = set(case["expected"]["attributes"])
        assert not keys & {"langfuse.observation.input", "langfuse.observation.output", "input.value", "output.value"}


@pytest.mark.parametrize("case", CONTRACT["generations"], ids=lambda c: c["case"])
def test_builds_the_agreed_span_scores_units_and_failure(case):
    ctx = case["context"]
    attrs = span_attributes(case["input"], environment=ctx["environment"], release=ctx["release"])
    assert attrs == case["expected"]["attributes"]
    bodies = score_bodies(case["input"].get("scores"))
    assert bodies == case["expected"]["scores"]
    assert GENERATION_UNITS + len(bodies) == case["expected"]["units"]
    assert is_failure(normalize_outcome(case["input"].get("outcome")), bodies) is case["expected"]["failure"]


@pytest.mark.parametrize("case", CONTRACT["scrub"], ids=lambda c: c["in"])
def test_scrubs_like_the_app(case):
    if "max" in case:
        assert scrub_text(case["in"], case["max"]) == case["out"]
    else:
        assert scrub_text(case["in"]) == case["out"]


@pytest.mark.parametrize("case", CONTRACT["trace_ids"], ids=lambda c: c["in"] or "blank")
def test_makes_the_same_trace_id(case):
    assert normalize_trace_id(case["in"]) == case["out"]
