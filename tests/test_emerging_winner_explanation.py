"""
The explanation of a likeness score: every term the model uses is in the sum, one non-negative scale is applied, so no
area's sign can flip and the parts add up to the score's distance from the model's starting point.

It also proves the change touched the explanation only: the golden run in fixtures/emerging_winner_golden_run.json was
captured from the code before the fix (with a pinned copy of the model), and likeness, priority, gates and ranking must
still match it to the last digit.
"""
from __future__ import annotations

import json
import math
from pathlib import Path

import pytest

from workers.emerging_winner import classifier as m2
from workers.emerging_winner.dataset import FEATURE_ORDER
from workers.emerging_winner.domains import DomainResult
from workers.emerging_winner.engine import rank_universe, run_engine

FIXTURES = Path(__file__).parent / "fixtures"
GOLDEN = json.loads((FIXTURES / "emerging_winner_golden_run.json").read_text())
MODEL = str(FIXTURES / "emerging_winner_golden_model.json")
KEEP = ("winner_similarity", "probability", "priority_score", "ordinal_stage", "stage_label", "action", "surfaced",
        "confidence", "completeness", "archetype")


@pytest.fixture
def use_model(monkeypatch):
    def load(path: str):
        monkeypatch.setenv("EMERGING_WINNER_MODEL_PATH", path)
        m2.reset_model_cache()

    yield load
    m2.reset_model_cache()


@pytest.mark.parametrize("path, name", [(MODEL, "trained"), (str(FIXTURES / "no-such-model.json"), "reference")])
def test_scores_gates_and_ranking_are_unchanged_by_the_explanation_fix(use_model, path, name):
    use_model(path)
    results = rank_universe([(s, f) for s, f in GOLDEN["candidates"]], generated_at="2026-08-01T00:00:00+00:00")
    got = [{"symbol": r.symbol, **{k: getattr(r, k) for k in KEEP}, "risk_verdict": r.risk["verdict"],
            "risk_penalty": r.risk["penalty"]} for r in results]
    assert got == GOLDEN[name]  # same order (the ranking), same numbers


def _domains(scores: dict[str, float | None]) -> list[DomainResult]:
    return [DomainResult(k, k.title(), scores.get(k), "full" if scores.get(k) is not None else "unavailable", "", [])
            for k in FEATURE_ORDER]


def _model(weights: dict[str, float], completeness_weight: float, bias: float = -1.0, calibration=None) -> m2.TrainedModel:
    order = [*FEATURE_ORDER, "completeness"]
    return m2.TrainedModel(
        feature_order=order, model_version="t", dataset_source="t", provenance="", estimator="logistic",
        mean=[0.0] * len(order), std=[1.0] * len(order),
        weights=[weights.get(k, 0.0) for k in FEATURE_ORDER] + [completeness_weight], bias=bias, calibration=calibration,
    )


def _check(result, model: m2.TrainedModel, weights: dict[str, float], scores: dict[str, float]):
    by_domain = {c.domain: c.contribution for c in result.contributions}
    baseline = m2._apply_calibration(model, m2._sigmoid(model.bias)) * 100.0
    assert sum(by_domain.values()) == pytest.approx(result.winner_similarity - baseline, abs=1e-9)
    for key, score in scores.items():
        own = weights.get(key, 0.0) * (score - 50.0) / 50.0  # mean 0, std 1
        assert math.copysign(1, by_domain[key]) == math.copysign(1, own) or by_domain[key] == pytest.approx(0.0, abs=1e-12)


def test_the_case_that_flipped_every_sign_the_areas_sum_the_other_way_from_the_score():
    """The areas add up to less than nothing, how much data is in carries the score above its start."""
    weights = {"technical": -1.0, "liquidity": 0.2}
    scores = {"technical": 90.0, "liquidity": 80.0}  # terms -0.8 and +0.12: areas net -0.68
    model = _model(weights, completeness_weight=-4.0)  # completeness 0.2 -> x = -0.3 -> term +1.2
    result = m2._classify_trained(_domains(scores), model)
    assert result.winner_similarity > m2._sigmoid(model.bias) * 100.0
    by_domain = {c.domain: c.contribution for c in result.contributions}
    assert by_domain["technical"] < 0 < by_domain["liquidity"]
    assert by_domain["data_coverage"] > 0
    assert next(c.label for c in result.contributions if c.domain == "data_coverage") == "How much data is in"
    _check(result, model, weights, scores)


@pytest.mark.parametrize("calibration", [None, {"slope": 0.7, "intercept": -0.2}])
def test_signs_and_sum_hold_with_and_without_calibration(calibration):
    weights = {"technical": -0.3, "accumulation": 0.5, "liquidity": -0.2, "business_quality": 0.1}
    scores = {"technical": 75.0, "accumulation": 20.0, "liquidity": 10.0, "business_quality": 55.0}
    model = _model(weights, completeness_weight=0.4, calibration=calibration)
    _check(m2._classify_trained(_domains(scores), model), model, weights, scores)


def test_no_distance_from_the_start_scales_by_the_curve_and_flips_nothing():
    """The terms cancel: the score sits on the starting point, so the parts sum to nothing, each with its own sign."""
    weights = {"technical": 1.0, "liquidity": -1.0}
    scores = {"technical": 80.0, "liquidity": 80.0}
    model = _model(weights, completeness_weight=0.0)
    result = m2._classify_trained(_domains(scores), model)
    by_domain = {c.domain: c.contribution for c in result.contributions}
    assert by_domain["technical"] > 0 > by_domain["liquidity"]
    _check(result, model, weights, scores)


def test_an_area_with_no_data_is_counted_under_how_much_data_is_in():
    """The model still adds a term for a missing area (its mean is not zero): it is not left out of the sum."""
    model = _model({"accumulation": 0.5}, completeness_weight=0.0)
    model.mean[FEATURE_ORDER.index("accumulation")] = -0.5
    result = m2._classify_trained(_domains({"technical": 60.0}), model)
    by_domain = {c.domain: c.contribution for c in result.contributions}
    assert "accumulation" not in by_domain
    assert by_domain["data_coverage"] > 0
    baseline = m2._sigmoid(model.bias) * 100.0
    assert sum(by_domain.values()) == pytest.approx(result.winner_similarity - baseline, abs=1e-9)


def test_every_prediction_is_stamped_and_reads_in_plain_words():
    d = run_engine("NONE", {}, generated_at="2026-12-21T00:00:00+00:00").to_dict()
    assert d["explanation_version"] == 2 == m2.EXPLANATION_VERSION
    text = json.dumps([d["domains"], d["risk"], d["risks"], d["analogues"], d["outcome_distribution"], d["timing"]])
    for internal in ("EDGAR", "13F", "pipeline", "reference-v1", "shadow", "cosine", "USAspending",
                     "theme-graph membership"):
        assert internal not in text, internal
