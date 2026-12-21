"""The per-run limit is shared between feeds, so a feed late in the list still gets in."""
from datetime import datetime, timedelta, timezone

from workers.scout.cluster import _entities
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


NOW = datetime(2026, 12, 21, 3, 0, tzinfo=timezone.utc)


def dated(name: str, ages_in_hours: list[int]) -> list[ScoutItem]:
    return [ScoutItem(f"{name}-{n}", name, "rss", None, f"{name} {n}", "", NOW - timedelta(hours=age)) for n, age in enumerate(ages_in_hours)]


def test_a_feeds_newest_story_gets_in_from_far_down_its_list():
    items = dated("oldest-first", [900] * 27 + [1] + [900] * 12) + dated("other", [2] * 5)
    kept = fair_share(items, 8, now=NOW)
    assert "oldest-first-27" in [i.id for i in kept]


def test_new_stories_from_one_busy_feed_come_before_old_ones_from_others():
    items = dated("busy", [1] * 30) + dated("quiet", [500] * 30)
    kept = fair_share(items, 30, now=NOW)
    assert {i.source_id for i in kept} == {"busy"}


def test_undated_stories_share_the_second_round_and_are_not_dropped():
    undated = feed("iaea", 15)
    old = dated("older", [500] * 15)
    new = dated("fresh", [1] * 15)
    assert [i.source_id for i in fair_share(undated + old + new, 45, now=NOW)][:15] == ["fresh"] * 15
    assert {i.id for i in fair_share(undated + old + new, 45, now=NOW)} == {i.id for i in undated + old + new}


def test_a_feeds_own_name_is_not_an_idea():
    assert _entities("Semiconductor Engineering reports on Silicon Photonics") == {"Silicon Photonics"}
