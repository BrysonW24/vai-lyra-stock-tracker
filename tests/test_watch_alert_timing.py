"""When a watch alert goes: a level crossing only between two hours that follow one another, and
"now meets your rule" only on the change into it, once per bar. Made-up bars; instants are absolute UTC."""
from __future__ import annotations

import json
from datetime import datetime, timedelta, timezone
from pathlib import Path
from types import SimpleNamespace

import pytest

from workers.stock_scanner.alert_engine import reader_level_decisions, watchlist_alert_decisions
from workers.stock_scanner.market_hours import follows
from workers.stock_scanner.supabase_repo import SupabaseRepository

FIXTURES = json.loads((Path(__file__).parents[1] / "contracts" / "us-hour-fixtures.json").read_text())


def at(text: str) -> datetime:
    return datetime.fromisoformat(text.replace("Z", "+00:00")).replace(tzinfo=timezone.utc) if "+" not in text and "Z" not in text else datetime.fromisoformat(text.replace("Z", "+00:00"))


# --- which hour comes just before another ---


def test_the_repositorys_own_hour_fixtures_agree_on_which_hour_follows_which() -> None:
    # Each fixture is [a moment, the start of the latest completed hour at that moment]. A moment one
    # second before a session's second hour, then that second hour, give its prior session's last hour
    # and its own first hour: two bars that must follow one another.
    for index in (0, 2, 6, 8):
        older, newer = at(FIXTURES[index][1]), at(FIXTURES[index + 1][1])
        assert follows("NVDA", older, newer), FIXTURES[index]
        # And no bar further back does: not the hour before that one, nor the same hour a day earlier.
        assert not follows("NVDA", older - timedelta(hours=1), newer)
        assert not follows("NVDA", older - timedelta(days=1), newer)


@pytest.mark.parametrize(
    ("older", "newer", "expected", "why"),
    [
        ("2026-12-22T14:30Z", "2026-12-22T15:30Z", True, "two hours of one session"),
        ("2026-12-22T14:30Z", "2026-12-22T16:30Z", False, "an hour is missing between them"),
        ("2026-12-21T20:30Z", "2026-12-22T14:30Z", True, "the first hour follows the prior session's last"),
        ("2026-12-21T19:30Z", "2026-12-22T14:30Z", False, "the prior session's last hour is missing"),
        ("2026-12-22T14:30Z", "2026-12-22T14:30Z", False, "the same bar"),
        ("2026-12-22T15:30Z", "2026-12-22T14:30Z", False, "the wrong way round"),
        ("2026-12-18T20:30Z", "2026-12-21T14:30Z", True, "Monday's first hour follows Friday's last"),
        ("2026-12-24T16:30Z", "2026-12-24T17:30Z", True, "the last hour of a short session"),
        ("2026-12-24T17:30Z", "2026-12-28T14:30Z", True, "over Christmas and the weekend, from the short session's last hour"),
        ("2026-12-24T20:30Z", "2026-12-28T14:30Z", False, "a short session has no 3:30pm hour"),
        ("2026-12-24T17:30Z", "2026-12-25T14:30Z", False, "Christmas Day has no session"),
        ("2026-03-06T20:30Z", "2026-03-09T13:30Z", True, "across the US clock change"),
        ("2026-03-06T20:30Z", "2026-03-09T14:30Z", False, "the second hour of that Monday"),
        ("2026-12-22T14:00Z", "2026-12-22T15:00Z", True, "exactly an hour apart, whatever grid the source uses"),
        ("2026-12-21T21:00Z", "2026-12-22T14:00Z", False, "overnight on another grid cannot be checked, so it is not called"),
        ("2026-12-22T14:30Z", "2026-12-22T15:30:01Z", False, "an hour and a second"),
        ("2029-06-01T19:30Z", "2029-06-04T13:30Z", True, "past the calendar's end a weekday is a session"),
    ],
)
def test_a_us_bar_follows_only_the_completed_hour_just_before_it(older, newer, expected, why) -> None:
    assert follows("NVDA", at(older), at(newer)) is expected, why


def test_a_missing_or_zoneless_time_follows_nothing() -> None:
    newer = at("2026-12-22T15:30Z")
    assert not follows("NVDA", None, newer)
    assert not follows("NVDA", at("2026-12-22T14:30Z"), None)
    assert not follows("NVDA", datetime(2026, 12, 22, 14, 30), newer)


@pytest.mark.parametrize(
    ("older", "newer", "expected", "why"),
    [
        ("2026-12-21T23:00Z", "2026-12-22T00:00Z", True, "10am then 11am Sydney, one day"),
        ("2026-12-21T23:00Z", "2026-12-22T01:00Z", False, "an hour is missing"),
        ("2026-12-21T05:00Z", "2026-12-21T23:00Z", True, "Tuesday's open follows Monday's 4pm bar"),
        ("2026-12-21T04:00Z", "2026-12-21T23:00Z", True, "or Monday's 3pm bar"),
        ("2026-12-21T03:00Z", "2026-12-21T23:00Z", False, "Monday's 2pm bar is not its last"),
        ("2026-12-21T05:00Z", "2026-12-22T00:00Z", False, "Tuesday's second hour does not follow Monday"),
        ("2026-12-18T05:00Z", "2026-12-20T23:00Z", True, "Monday's open follows Friday"),
        ("2026-12-17T05:00Z", "2026-12-20T23:00Z", False, "Thursday is not the weekday before Monday"),
    ],
)
def test_an_asx_bar_follows_by_the_narrower_rule(older, newer, expected, why) -> None:
    assert follows("BHP.AX", at(older), at(newer)) is expected, why


# --- a level crossing ---

BAR = at("2026-12-22T15:30Z")


def watched(price: float, *, state: str = "not_ready", bar: datetime = BAR, item: str = "w1", symbol: str = "NVDA", level: float | None = 120.0):
    return SimpleNamespace(
        watchlist_item_id=item, symbol=symbol, candle_time=bar, current_price=price, watchlist_trigger_state=state,
        explanation={"target_price": level}, user_id="u1",
    )


def test_a_crossing_between_two_hours_that_follow_one_another_is_sent() -> None:
    [decision] = reader_level_decisions([watched(118.4)], {"NVDA": 121.0}, {"NVDA": at("2026-12-22T14:30Z")})
    assert decision.alert_type == "reader_level_below"


def test_a_missing_hour_sends_no_crossing_and_the_next_clean_pair_decides() -> None:
    # 14:30 closed at 121, the 15:30 bar never came, 16:30 closed at 118.4: a two-hour move.
    late = watched(118.4, bar=at("2026-12-22T16:30Z"))
    assert reader_level_decisions([late], {"NVDA": 121.0}, {"NVDA": at("2026-12-22T14:30Z")}) == []
    # The next hour follows cleanly. It stayed below, so there is no crossing to report from that pair.
    after = watched(118.0, bar=at("2026-12-22T17:30Z"))
    assert reader_level_decisions([after], {"NVDA": 118.4}, {"NVDA": at("2026-12-22T16:30Z")}) == []
    # And a clean pair that does cross is sent.
    back = watched(121.5, bar=at("2026-12-22T18:30Z"))
    assert [d.alert_type for d in reader_level_decisions([back], {"NVDA": 118.0}, {"NVDA": at("2026-12-22T17:30Z")})] == ["reader_level_above"]


def test_the_first_hour_of_a_day_is_compared_with_the_prior_sessions_last_hour() -> None:
    first = watched(118.4, bar=at("2026-12-22T14:30Z"))
    assert len(reader_level_decisions([first], {"NVDA": 121.0}, {"NVDA": at("2026-12-21T20:30Z")})) == 1
    assert reader_level_decisions([first], {"NVDA": 121.0}, {"NVDA": at("2026-12-21T19:30Z")}) == []


def test_a_previous_close_with_no_time_on_record_sends_no_crossing() -> None:
    assert reader_level_decisions([watched(118.4)], {"NVDA": 121.0}, {}) == []
    assert reader_level_decisions([watched(118.4)], {"NVDA": 121.0}, {"NVDA": None}) == []


# --- "now meets your rule" ---

SETTINGS = SimpleNamespace(enable_watchlist_alerts=True)
SOON = BAR + timedelta(minutes=70)


def met(previous: dict[str, str] | None, *, state: str = "triggered", bar: datetime = BAR, now: datetime = SOON, item: str = "w1"):
    found = [d for d in watchlist_alert_decisions([watched(110.0, state=state, bar=bar, item=item)], SETTINGS, previous, now) if d.alert_type == "watchlist_upgrade"]
    return found


@pytest.mark.parametrize("before", ["not_ready", "approaching", "missed", "invalidated"])
def test_the_change_into_met_is_sent(before) -> None:
    assert len(met({"w1": before})) == 1


def test_a_rule_that_stays_met_sends_nothing_more() -> None:
    assert met({"w1": "triggered"}) == []
    assert met({"w1": "triggered"}, bar=BAR + timedelta(hours=1), now=SOON + timedelta(hours=13)) == []


def test_a_rule_that_stops_being_met_and_is_met_again_sends_again() -> None:
    history = ["not_ready", "triggered", "triggered", "approaching", "triggered"]
    sent = []
    for index in range(1, len(history)):
        bar = BAR + timedelta(hours=index)
        sent.append(len(met({"w1": history[index - 1]}, state=history[index], bar=bar, now=bar + timedelta(minutes=70))))
    assert sent == [1, 0, 0, 1]


def test_a_rule_with_no_earlier_state_on_record_has_not_changed_into_anything() -> None:
    assert met({}) == []
    assert met({"other": "not_ready"}) == []


def test_a_rule_that_is_not_met_sends_nothing_whatever_it_was_before() -> None:
    for state in ("not_ready", "approaching", "missed", "invalidated"):
        assert met({"w1": "triggered"}, state=state) == [] and met({"w1": "not_ready"}, state=state) == []


def test_one_bar_gives_one_key_per_rule_and_a_new_bar_or_another_rule_a_new_one() -> None:
    key = lambda **kw: met({"w1": "not_ready", "w2": "not_ready"}, **kw)[0].payload["dedupe_key"]  # noqa: E731
    first = key()
    assert first == key(now=SOON + timedelta(hours=40)), "every scan of the same bar asks under the same key"
    assert first != key(bar=BAR + timedelta(hours=1), now=SOON + timedelta(hours=1))
    assert first != key(item="w2")
    assert first == f"watchlist_upgrade:NVDA:w1:{int(BAR.timestamp())}"


class Alerts:
    """The alert log as recently_alerted reads it: was one sent inside the cooldown?"""

    def __init__(self) -> None:
        self.sent: list[datetime] = []

    def scan(self, previous: dict[str, str], bar: datetime, now: datetime) -> int:
        count = 0
        for decision in met(previous, bar=bar, now=now):
            if any(now - timedelta(hours=decision.cooldown_hours) <= when for when in self.sent):
                continue
            self.sent.append(now)
            count += 1
        return count


def test_the_same_bar_read_all_weekend_tells_a_rule_once_even_with_no_router() -> None:
    # Friday's last bar (3:30pm New York) is the newest bar until Monday's open: 65 hourly scans of it.
    friday = at("2026-12-18T20:30Z")
    log = Alerts()
    scans = [log.scan({"w1": "not_ready"}, friday, friday + timedelta(minutes=70) + timedelta(hours=hour)) for hour in range(65)]
    assert scans[0] == 1 and sum(scans) == 1


def test_the_usual_twelve_hours_still_hold_between_two_changes_close_together() -> None:
    log = Alerts()
    assert log.scan({"w1": "not_ready"}, BAR, SOON) == 1
    later = BAR + timedelta(hours=2)
    assert log.scan({"w1": "approaching"}, later, later + timedelta(minutes=70)) == 0, "met again two hours on: inside twelve hours"


def test_added_names_still_put_every_met_rule_to_their_own_baseline() -> None:
    assert len(met(None)) == 1


# --- the state on the bar before, as the scanner reads it ---


class Table:
    def __init__(self, rows): self.rows, self.filters = rows, []
    def select(self, *_a): return self
    def eq(self, key, value): self.filters.append(lambda r: r[key] == value); return self
    def lt(self, key, value): self.filters.append(lambda r: r[key] < value); return self
    def gte(self, key, value): self.filters.append(lambda r: r[key] >= value); return self
    def order(self, key, desc=False): self.key, self.desc = key, desc; return self
    def limit(self, count): self.count = count; return self
    def execute(self):
        found = sorted((r for r in self.rows if all(f(r) for f in self.filters)), key=lambda r: r[self.key], reverse=self.desc)
        return SimpleNamespace(data=found[: self.count])


def test_the_state_before_is_the_latest_bar_before_this_one_never_this_bars_own_row() -> None:
    now = datetime.now(timezone.utc).replace(minute=30, second=0, microsecond=0)
    bar = now - timedelta(hours=2)
    row = lambda item, hours, state: {"watchlist_item_id": item, "candle_time": (bar - timedelta(hours=hours)).isoformat(), "watchlist_trigger_state": state}  # noqa: E731
    rows = [row("w1", 0, "triggered"), row("w1", 1, "approaching"), row("w1", 2, "triggered"), row("w2", 0, "triggered"), row("w3", 24 * 9, "not_ready")]
    repository = SupabaseRepository.__new__(SupabaseRepository)
    repository.client = SimpleNamespace(table=lambda _name: Table(rows))
    assert repository.load_states_before({"w1": bar, "w2": bar, "w3": bar}) == {"w1": "approaching"}
