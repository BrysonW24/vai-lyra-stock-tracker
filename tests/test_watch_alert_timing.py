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


class Table:
    """A stored table answering the filters the repository uses."""

    def __init__(self, rows): self.rows, self.filters, self.key, self.desc, self.count = rows, [], None, False, None
    def select(self, *_a): return self
    def eq(self, key, value): self.filters.append(lambda r: r.get(key) == value); return self
    def neq(self, key, value): self.filters.append(lambda r: r.get(key) != value); return self
    def in_(self, key, values): self.filters.append(lambda r: r.get(key) in values); return self
    def lt(self, key, value): self.filters.append(lambda r: r[key] < value); return self
    def gt(self, key, value): self.filters.append(lambda r: r[key] > value); return self
    def gte(self, key, value): self.filters.append(lambda r: r[key] >= value); return self
    def order(self, key, desc=False): self.key, self.desc = key, desc; return self
    def limit(self, count): self.count = count; return self
    def execute(self):
        found = [r for r in self.rows if all(f(r) for f in self.filters)]
        if self.key:
            found.sort(key=lambda r: r[self.key], reverse=self.desc)
        return SimpleNamespace(data=found[: self.count])


class Scanner:
    """The scanner's own steps for one watch rule, against made-up stored rows: save the bar's
    overlay, read which met rules are untold, decide, stand the cooldown in front, log the send."""

    def __init__(self, sending: str = "sent") -> None:
        self.overlays: list[dict] = []
        self.alerts: list[dict] = []
        self.sending = sending
        self.repository = SupabaseRepository.__new__(SupabaseRepository)
        self.repository.client = SimpleNamespace(table=lambda name: Table(self.overlays if name == "watchlist_signal_overlay" else self.alerts))

    def scan(self, state: str, bar: datetime, minutes_after_close: int = 10, item: str = "w1") -> int:
        now = bar + timedelta(hours=1, minutes=minutes_after_close)
        self.overlays[:] = [r for r in self.overlays if not (r["watchlist_item_id"] == item and r["candle_time"] == bar.isoformat())]
        self.overlays.append({"watchlist_item_id": item, "candle_time": bar.isoformat(), "watchlist_trigger_state": state, "explanation": {"scanned_at": now.isoformat()}})
        found = [watched(110.0, state=state, bar=bar, item=item)]
        met = [o for o in found if o.watchlist_trigger_state == "triggered"]
        untold = self.repository.load_untold_rules(met) if met else set()
        sent = 0
        for decision in watchlist_alert_decisions(found, SETTINGS, untold):
            if decision.alert_type != "watchlist_upgrade":
                continue
            cooldown_from = (now - timedelta(hours=decision.cooldown_hours)).isoformat()
            if any(a["sent_status"] in ("sent", "suppressed") and a["created_at"] >= cooldown_from for a in self.alerts):
                continue
            self.alerts.append({"symbol": "NVDA", "alert_type": "watchlist_upgrade", "user_id": "u1", "sent_status": self.sending, "created_at": now.isoformat(), "key": decision.payload["dedupe_key"]})
            sent += self.sending == "sent"
        return sent

    def run(self, states: str, start: datetime = None) -> list[int]:
        """One scan per hourly bar. `m` is met, `.` is not met."""
        start = start or BAR
        return [self.scan("triggered" if s == "m" else "not_ready", start + timedelta(hours=i)) for i, s in enumerate(states)]


@pytest.mark.parametrize("before", ["not_ready", "approaching", "missed", "invalidated"])
def test_the_change_into_met_is_sent(before) -> None:
    scanner = Scanner()
    assert scanner.scan(before, BAR) == 0
    assert scanner.scan("triggered", BAR + timedelta(hours=1)) == 1


def test_a_rule_that_stays_met_sends_nothing_more_however_long_it_stays_met() -> None:
    # Main sent this again about every twelve hours. Sixty hours met: one alert.
    assert sum(Scanner().run("." + "m" * 60)) == 1


def test_a_rule_that_stops_being_met_and_is_met_again_sends_again() -> None:
    sent = Scanner().run(".m" + "." * 14 + "m")
    assert sent[1] == 1 and sent[16] == 1 and sum(sent) == 2


def test_a_change_inside_the_cooldown_is_held_and_sent_once_when_the_cooldown_ends() -> None:
    # Met at hour 1 (told), not met at hour 3, met again from hour 4 and staying met.
    sent = Scanner().run(".mm." + "m" * 20)
    assert sent[1] == 1
    assert sum(sent[2:14]) == 0, "up to and at twelve hours from the first alert: held"
    assert sent[14] == 1, "the first scan past twelve hours, and the rule is still met"
    assert sum(sent[15:]) == 0, "that run has now been told"


def test_a_held_change_is_dropped_if_the_rule_is_no_longer_met_when_the_cooldown_ends() -> None:
    sent = Scanner().run(".mm.mm" + "." * 20)
    assert sum(sent) == 1


def test_a_rule_that_flips_each_hour_sends_at_most_once_in_twelve_hours() -> None:
    sent = Scanner().run(".m" * 18)
    times = [index for index, count in enumerate(sent) if count]
    assert times[0] == 1 and all(later - earlier >= 12 for earlier, later in zip(times, times[1:]))
    assert len(times) <= 3


def test_it_never_sends_more_than_main_did() -> None:
    # Main: every scan a met rule was put forward, with only the twelve hour cooldown in front.
    def main_did(states: str) -> int:
        last, count = None, 0
        for hour, state in enumerate(states):
            if state == "m" and (last is None or hour - last > 12):
                last, count = hour, count + 1
        return count

    for states in ("." + "m" * 60, ".m" * 30, ".mm." + "m" * 40, ".mmm...." * 8, "." * 5 + "m" * 3 + "." * 30 + "m" * 30):
        assert sum(Scanner().run(states)) <= main_did(states), states


def test_a_rule_with_no_change_on_record_sends_nothing() -> None:
    # New and already met, or met for the whole of the last week: nothing changed that Lyra saw.
    assert sum(Scanner().run("m" * 30)) == 0


def test_a_change_from_more_than_a_week_ago_is_not_news_now() -> None:
    scanner = Scanner()
    scanner.overlays.append({"watchlist_item_id": "w1", "candle_time": (datetime.now(timezone.utc) - timedelta(days=9)).isoformat(), "watchlist_trigger_state": "not_ready", "explanation": {}})
    now_bar = datetime.now(timezone.utc).replace(minute=30, second=0, microsecond=0) - timedelta(hours=2)
    assert scanner.scan("triggered", now_bar) == 0


def test_the_same_bar_read_all_weekend_tells_a_rule_once() -> None:
    # Friday's last bar (3:30pm New York) stays the newest bar until Monday's open: 65 hourly scans of it.
    friday = at("2026-12-18T20:30Z")
    scanner = Scanner()
    scanner.scan("not_ready", friday - timedelta(hours=1))
    scans = [scanner.scan("triggered", friday, minutes_after_close=10 + 60 * hour) for hour in range(65)]
    assert scans[0] == 1 and sum(scans) == 1


def test_a_send_that_failed_is_tried_again_and_a_muted_one_is_not() -> None:
    failing = Scanner(sending="failed")
    failing.run(".mmm")
    assert len(failing.alerts) == 3, "a failed send does not count as told: each scan tries again"
    muted = Scanner(sending="suppressed")
    muted.run(".mmm")
    assert len(muted.alerts) == 1, "accepted and held back by the person's own settings counts as told"


def test_one_rules_alert_does_not_tell_another_persons_rule() -> None:
    scanner = Scanner()
    scanner.run(".m")
    scanner.alerts[0]["user_id"] = "someone-else"
    assert scanner.scan("triggered", BAR + timedelta(hours=2)) == 0, "still inside this symbol's cooldown in the made-up log"
    scanner.alerts.clear()
    assert scanner.scan("triggered", BAR + timedelta(hours=3)) == 1


def test_one_key_per_rule_alert_type_and_bar() -> None:
    def key(item: str, bar: datetime) -> str:
        [decision] = [d for d in watchlist_alert_decisions([watched(110.0, state="triggered", bar=bar, item=item)], SETTINGS, {item}) if d.alert_type == "watchlist_upgrade"]
        return decision.payload["dedupe_key"]

    assert key("w1", BAR) == f"watchlist_upgrade:NVDA:w1:{int(BAR.timestamp())}"
    assert key("w1", BAR) != key("w1", BAR + timedelta(hours=1))
    assert key("w1", BAR) != key("w2", BAR)


def test_a_rule_that_is_not_met_sends_nothing_whatever_the_record_says() -> None:
    for state in ("not_ready", "approaching", "missed", "invalidated"):
        found = [watched(110.0, state=state)]
        assert [d for d in watchlist_alert_decisions(found, SETTINGS, {"w1"}) if d.alert_type == "watchlist_upgrade"] == []


def test_added_names_still_put_every_met_rule_to_their_own_baseline() -> None:
    found = [watched(110.0, state="triggered")]
    assert len([d for d in watchlist_alert_decisions(found, SETTINGS) if d.alert_type == "watchlist_upgrade"]) == 1
