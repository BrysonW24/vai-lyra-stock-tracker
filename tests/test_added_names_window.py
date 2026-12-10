"""Added names past the cap are rotated through, not cut alphabetically."""
from workers.stock_scanner.added_names import MAX_ADDED_NAMES, window
from workers.stock_scanner.models import Ticker


def _names(n):
    return [Ticker(symbol=f"S{i:04d}", provider_symbol=f"S{i:04d}", company_name="x") for i in range(n)]


def test_under_the_cap_every_name_is_scored_every_run():
    chosen, deferred = window(_names(50), 7)
    assert len(chosen) == 50 and deferred == 0


def test_over_the_cap_every_name_is_reached_within_a_few_runs():
    names = _names(MAX_ADDED_NAMES * 2 + 30)
    seen = set()
    runs = -(-len(names) // MAX_ADDED_NAMES)
    for run in range(runs):
        chosen, deferred = window(names, run)
        assert len(chosen) == MAX_ADDED_NAMES and deferred == len(names) - MAX_ADDED_NAMES
        seen |= {t.symbol for t in chosen}
    assert seen == {t.symbol for t in names}
