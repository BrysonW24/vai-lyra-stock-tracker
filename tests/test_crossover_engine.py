"""Crossover engine: families not rows, k >= 2, themes need 3 names, weights only reorder, no direction."""
from workers.crossover.engine import (
    Crossover, Reading, Source, Weight, WINDOW_TRADING_DAYS, combined_weight, describe, find_crossovers, zscore,
)

SRC = (Source("SEC", "https://www.sec.gov/x", "2026-12-10T00:00:00Z"),)


def r(subject, family, z, theme=None, sources=SRC):
    return Reading(subject, family, z, f"{family} reading", sources, theme)


def test_one_family_many_rows_is_not_a_crossover():
    out = find_crossovers([r("AAA", "insider", 3.0), r("AAA", "insider", 5.0)], {}, "2026-12-10")
    assert out == []


def test_two_independent_families_make_a_crossover_listing_their_sources():
    out = find_crossovers([r("AAA", "insider", 2.5), r("AAA", "awards", 3.0), r("AAA", "tape", 1.0)], {}, "2026-12-10")
    assert len(out) == 1 and out[0].k == 2 and {x.family for x in out[0].families} == {"insider", "awards"}
    assert out[0].sources and all(s.url.startswith("https://") for s in out[0].sources)


def test_a_reading_with_no_source_link_does_not_count():
    assert find_crossovers([r("AAA", "insider", 3.0), r("AAA", "awards", 3.0, sources=())], {}, "d") == []


def test_theme_needs_three_active_names():
    two = [r("A", "insider", 3, "ai"), r("B", "awards", 3, "ai")]
    assert [c for c in find_crossovers(two, {}, "d") if c.kind == "theme"] == []
    three = two + [r("C", "tape", 3, "ai")]
    themes = [c for c in find_crossovers(three, {}, "d") if c.kind == "theme"]
    assert len(themes) == 1 and themes[0].k == 3 and themes[0].names == ["A", "B", "C"]


def test_weights_reorder_equal_k_but_never_create_a_crossover():
    gov = {"AAA": [Weight("government", "federal award", 1.25), Weight("government", "rule", 1.25), Weight("government", "third", 1.25)]}
    assert combined_weight(gov["AAA"]) == 1.5  # capped
    reads = [r("AAA", "insider", 2.5), r("AAA", "awards", 2.5), r("BBB", "insider", 3.0), r("BBB", "tape", 3.0)]
    out = find_crossovers(reads, gov, "d")
    assert [c.subject for c in out] == ["AAA", "BBB"] or [c.subject for c in out] == ["BBB", "AAA"]
    assert out[0].subject == "AAA"  # 5.0 * 1.5 beats 6.0 * 1.0
    # A weight on a name with a single family does not make a crossover.
    assert find_crossovers([r("CCC", "insider", 9)], {"CCC": [Weight("domestic", "x", 1.15)]}, "d") == []


def test_zscore_needs_a_baseline_and_is_none_when_flat():
    assert zscore(5, [1, 2, 3]) is None
    assert zscore(5, [2] * 10) is None
    assert zscore(9, [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]) is not None


def test_wording_names_counts_and_sources_with_no_direction():
    text = describe(find_crossovers([r("AAA", "insider", 2.5), r("AAA", "awards", 3.0)], {}, "d")[0])
    assert "2 independent sources are unusually active on AAA" in text and str(WINDOW_TRADING_DAYS) in text
    assert not any(w in text.lower() for w in ("buy", "sell", "will", "rise", "fall", "hype", "likely"))
