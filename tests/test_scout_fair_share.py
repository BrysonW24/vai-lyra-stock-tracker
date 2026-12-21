"""The per-run limit is shared between feeds, so a feed late in the list still gets in."""
from workers.scout.main import fair_share
from workers.scout.providers import ScoutItem


def feed(name: str, count: int) -> list[ScoutItem]:
    return [ScoutItem(f"{name}-{n}", name, "rss", None, f"{name} {n}", "", None) for n in range(count)]


def test_a_late_feed_gets_in_when_the_early_ones_fill_the_limit():
    items = feed("busy-a", 300) + feed("busy-b", 300) + feed("late", 3)
    kept = fair_share(items, 400)
    assert len(kept) == 400
    assert [i.id for i in kept if i.source_id == "late"] == ["late-0", "late-1", "late-2"]
    assert sum(i.source_id == "busy-a" for i in kept) == 199 and sum(i.source_id == "busy-b" for i in kept) == 198


def test_under_the_limit_nothing_is_dropped():
    items = feed("a", 2) + feed("b", 1)
    assert sorted(i.id for i in fair_share(items, 400)) == ["a-0", "a-1", "b-0"]
