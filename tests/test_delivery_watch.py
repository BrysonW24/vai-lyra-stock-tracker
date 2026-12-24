"""The delivery watch: which messages never reached anyone, what kind of failure each was, and what
the recovery rule does with it. Behaviour only: rows in, counts and decisions out."""

from __future__ import annotations

from datetime import datetime, timedelta, timezone

import pytest
import requests

from workers.stock_scanner import delivery_watch as watch
from workers.stock_scanner import telegram
from workers.stock_scanner.config import load_settings
from workers.stock_scanner.delivery_kind import kind_of, recovery_on, tag_reason, tagged_kind
from workers.stock_scanner.schedule_watch import undelivered_briefings

NOW = datetime(2026, 12, 24, 3, 20, tzinfo=timezone.utc)  # 2:20pm Sydney


def row(event: str, status: str, reason: str | None = None, minutes_ago: int = 40, key: str | None = None, channel: str = "telegram", user: str = "u1") -> dict:
    return {
        "event_id": event,
        "user_id": user,
        "channel": channel,
        "status": status,
        "error_message": reason,
        "idempotency_key": key or f"{event}:{channel}",
        "created_at": (NOW - timedelta(minutes=minutes_ago)).isoformat(),
    }


def test_the_switch_is_off_unless_set_to_on() -> None:
    assert recovery_on({}) is False
    assert recovery_on({"DELIVERY_RECOVERY": "true"}) is False
    assert recovery_on({"DELIVERY_RECOVERY": " On "}) is True


@pytest.mark.parametrize(
    ("reason", "kind"),
    [
        ("[refused_retry] telegram sendMessage 429: Too Many Requests", "refused_retry"),
        ("telegram sendMessage 429: Too Many Requests", "refused_retry"),
        ("telegram sendMessage 403: Forbidden: bot was blocked by the user", "refused_final"),
        ("Telegram API HTTP 400", "refused_final"),
        ("telegram: not sent, 4097 characters is over the limit of 4096", "refused_final"),
        ("telegram sendMessage timed out after 8000ms", "unknown"),
        ("Telegram API HTTP 502", "unknown"),
        ("", "unknown"),
        (None, "unknown"),
    ],
)
def test_an_untagged_reason_is_read_from_its_words_and_is_unknown_when_unclear(reason: str | None, kind: str) -> None:
    assert kind_of(reason) == kind


def test_a_tag_is_written_once_and_read_back() -> None:
    stored = tag_reason("unknown", tag_reason("refused_final", "x"))
    assert stored == "[unknown] x"
    assert tagged_kind(stored) == "unknown"
    assert tagged_kind("telegram sendMessage 429") is None
    assert tag_reason("unknown", None) == "[unknown] no reason given"


def test_a_message_with_a_delivered_try_is_not_reported() -> None:
    rows = [row("a", "failed", "[refused_retry] 429"), row("a", "sent", minutes_ago=5, key="a:telegram:retry1"), row("b", "sent"), row("c", "suppressed")]
    assert watch.undelivered(rows) == []


def test_the_second_message_of_a_read_is_not_delivered_because_the_first_one_was() -> None:
    first = {**row("event-1", "sent"), "idempotency_key": "sydney-read/event-1:telegram"}
    second = {**row("event-1", "failed", "[refused_retry] 429"), "idempotency_key": "sydney-read/event-1:telegram:part2"}
    assert [(item.event_id, item.kind) for item in watch.undelivered([first, second])] == [("event-1", "refused_retry")]
    assert watch.undelivered([first, {**second, "status": "sent", "error_message": None}]) == []
    # A retry is another try at the first message, so its delivery still clears the refusal.
    refused = {**first, "status": "failed", "error_message": "[refused_retry] 429"}
    assert watch.undelivered([refused, {**first, "idempotency_key": "sydney-read/event-1:telegram:retry1"}]) == []


def test_the_newest_try_gives_the_kind_and_an_unfinished_retry_is_unknown() -> None:
    rows = [
        row("a", "failed", "[refused_retry] 429", 50),
        row("a", "failed", "[refused_final] 403", 10, key="a:telegram:retry1"),
        row("b", "failed", "[refused_retry] 429", 50),
        row("b", "retrying", "[refused_retry] should not be believed", 10, key="b:telegram:retry1"),
        row("c", "failed", None),
        row("d", "failed", "[refused_retry] 429", channel="web_push"),
    ]
    found = {item.event_id: item for item in watch.undelivered(rows)}
    assert {key: item.kind for key, item in found.items()} == {"a": "refused_final", "b": "unknown", "c": "unknown"}
    assert found["a"].retried and not found["c"].retried
    assert found["c"].tagged is False


def test_the_hour_checked_has_fixed_edges_so_no_failure_is_counted_twice_or_skipped() -> None:
    start, end = watch.hour_window(NOW)
    assert (start, end) == (datetime(2026, 12, 24, 2, tzinfo=timezone.utc), datetime(2026, 12, 24, 3, tzinfo=timezone.utc))
    assert watch.hour_window(NOW + timedelta(minutes=39)) == (start, end)
    assert watch.hour_window(NOW + timedelta(minutes=40))[0] == end


def test_the_page_carries_counts_and_slots_and_nothing_about_anyone() -> None:
    items = watch.undelivered([row("event-1", "failed", "[unknown] timed out, chat 5550001"), row("event-2", "failed", "[refused_final] 403")])
    line = watch.summary(items, ["2026-12-21/morning"])
    assert line == "not delivered: refused_retry=0 refused_final=1 unknown=1 slots=2026-12-21/morning"
    assert "event-1" not in line and "5550001" not in line


class FakeTable:
    def __init__(self, rows: list[dict]) -> None:
        self.rows = rows

    def select(self, *_: object) -> "FakeTable":
        return self

    def gte(self, column: str, value: str) -> "FakeTable":
        return FakeTable([r for r in self.rows if str(r.get(column)) >= value])

    def eq(self, column: str, value: object) -> "FakeTable":
        return FakeTable([r for r in self.rows if r.get(column) == value])

    def limit(self, count: int) -> "FakeTable":
        return FakeTable(self.rows[:count])

    def lt(self, column: str, value: str) -> "FakeTable":
        return FakeTable([r for r in self.rows if str(r.get(column)) < value])

    def like(self, column: str, pattern: str) -> "FakeTable":
        return FakeTable([r for r in self.rows if str(r.get(column) or "").startswith(pattern.rstrip("%"))])

    def in_(self, column: str, values: list[str]) -> "FakeTable":
        return FakeTable([r for r in self.rows if r.get(column) in values])

    def order(self, *_: object) -> "FakeTable":
        return self

    def range(self, start: int, end: int) -> "FakeTable":
        return FakeTable(self.rows[start : end + 1])

    def execute(self) -> "FakeTable":
        self.data = self.rows
        return self


class FakeClient:
    def __init__(self, **tables: list[dict]) -> None:
        self.tables = tables

    def table(self, name: str) -> FakeTable:
        return FakeTable(self.tables.get(name, []))


def test_the_hourly_check_is_green_and_silent_when_everything_was_delivered(tmp_path, monkeypatch) -> None:
    out = tmp_path / "out"
    monkeypatch.setenv("GITHUB_OUTPUT", str(out))
    client = FakeClient(notification_deliveries=[row("a", "sent", minutes_ago=40)])
    assert watch.run_hourly(client, NOW) == 0
    assert not out.exists()


def test_the_hourly_check_fails_with_one_line_for_the_pager(tmp_path, monkeypatch) -> None:
    out = tmp_path / "out"
    monkeypatch.setenv("GITHUB_OUTPUT", str(out))
    client = FakeClient(
        notification_deliveries=[
            row("read", "failed", "[unknown] telegram sendMessage timed out after 20000ms", 40),
            row("alert", "failed", "[refused_retry] 429", 50),
            row("alert", "sent", minutes_ago=10, key="alert:telegram:retry1"),  # recovered by the retry: not reported
            row("this-hour", "failed", "[unknown] timed out", 5),  # the hour still running: next run's
        ],
        notification_events=[{"id": "read", "type": "market_read", "dedupe_key": "sydney-read/2026-12-24/noon", "created_at": NOW.isoformat()}],
    )
    assert watch.run_hourly(client, NOW) == 1
    assert out.read_text() == "detail=not delivered: refused_retry=0 refused_final=0 unknown=1 slots=2026-12-24/noon\n"


def _read(event: str, slot: str, minutes_ago: int) -> dict:
    return {"id": event, "user_id": "u1", "type": "market_read", "dedupe_key": f"sydney-read/{slot}", "created_at": (NOW - timedelta(minutes=minutes_ago)).isoformat()}


def test_a_slot_that_was_claimed_and_has_no_try_at_all_is_paged_within_the_hour(tmp_path, monkeypatch) -> None:
    out = tmp_path / "out"
    monkeypatch.setenv("GITHUB_OUTPUT", str(out))
    client = FakeClient(
        notification_deliveries=[row("fine", "sent", minutes_ago=40)],
        notification_events=[
            _read("died", "2026-12-24/noon", 50),  # claimed, then the firing stopped
            _read("fine", "2026-12-24/morning", 45),
            _read("running", "2026-12-24/evening", 5),  # the hour still running: the next run's
        ],
    )
    assert watch.run_hourly(client, NOW) == 1
    assert out.read_text() == "detail=not delivered: refused_retry=0 refused_final=0 unknown=1 slots=2026-12-24/noon\n"


def _on(**overrides) -> dict:
    base = {"frequency": "briefings_only", "timezone": "Australia/Sydney", "mute_all": False, "alert_mode": "normal", "telegram_enabled": True}
    return {**base, "muted_until": None, "quiet_hours_enabled": False, "quiet_start": "22:00:00", "quiet_end": "07:00:00", **overrides}


def test_a_read_slot_nobody_claimed_is_reported_within_the_hour_as_its_own_kind(tmp_path, monkeypatch) -> None:
    out = tmp_path / "out"
    monkeypatch.setenv("GITHUB_OUTPUT", str(out))
    after_noon = datetime(2026, 12, 24, 2, 7, tzinfo=timezone.utc)  # 1:07pm Sydney: checks noon to 1pm
    client = FakeClient(user_alert_preferences=[_on()])
    assert watch.run_hourly(client, after_noon) == 1
    assert out.read_text() == "detail=not delivered: refused_retry=0 refused_final=0 unknown=0 no_claim=1 slots=2026-12-24/noon\n"
    # With the slot claimed and delivered, the same hour is green.
    made = datetime(2026, 12, 24, 1, 0, 5, tzinfo=timezone.utc).isoformat()
    fine = FakeClient(
        user_alert_preferences=[_on()],
        notification_events=[{"id": "n", "user_id": "u1", "type": "market_read", "dedupe_key": "sydney-read/2026-12-24/noon", "created_at": made}],
        notification_deliveries=[{"event_id": "n", "user_id": "u1", "channel": "telegram", "status": "sent", "error_message": None, "idempotency_key": "k", "created_at": made}],
    )
    assert watch.run_hourly(fine, after_noon) == 0


@pytest.mark.parametrize(
    "prefs",
    [
        [],
        [_on(mute_all=True)],
        [_on(mute_all=None)],
        [_on(alert_mode="muted")],
        [_on(telegram_enabled=False)],
        [_on(telegram_enabled=None)],
        [_on(muted_until="2026-12-25T00:00:00+00:00")],
        [_on(muted_until="not a time")],
        [_on(quiet_hours_enabled=True, quiet_start="11:00:00", quiet_end="13:00:00")],
        [_on(quiet_hours_enabled=True, quiet_start="22:00:00", quiet_end="12:30:00")],  # over midnight
        [_on(timezone="Europe/London")],
        [_on(), _on()],  # the app refuses an ambiguous match and sends to nobody
    ],
)
def test_no_claim_is_not_reported_when_nobody_is_owed_a_read(prefs, tmp_path, monkeypatch) -> None:
    monkeypatch.setenv("GITHUB_OUTPUT", str(tmp_path / "out"))
    assert watch.run_hourly(FakeClient(user_alert_preferences=prefs), datetime(2026, 12, 24, 2, 7, tzinfo=timezone.utc)) == 0


def test_a_mute_that_has_ended_and_quiet_hours_that_miss_the_slot_do_not_excuse_a_missing_read() -> None:
    noon = datetime(2026, 12, 24, 1, tzinfo=timezone.utc)
    assert watch.reads_wanted([_on()], noon) is True
    assert watch.reads_wanted([_on(muted_until="2026-12-23T00:00:00+00:00")], noon) is True
    assert watch.reads_wanted([_on(muted_until="2026-12-24T01:00:00+00:00")], noon) is True, "a mute ending at the slot is over"
    assert watch.reads_wanted([_on(quiet_hours_enabled=True)], noon) is True, "10pm to 7am does not cover noon"
    assert watch.reads_wanted([_on(quiet_hours_enabled=True, quiet_start="12:00:00", quiet_end="12:00:00")], noon) is True
    assert watch.reads_wanted([_on(quiet_hours_enabled=False, quiet_start="11:00:00", quiet_end="13:00:00")], noon) is True


def test_each_slot_is_judged_at_its_own_time() -> None:
    quiet = [_on(quiet_hours_enabled=True, quiet_start="22:00:00", quiet_end="09:00:00")]
    slots = ["2026-12-24/morning", "2026-12-24/noon", "2026-12-24/evening"]
    assert watch.owed(slots, quiet) == ["2026-12-24/noon", "2026-12-24/evening"], "8am is inside their quiet hours"
    muted = [_on(muted_until="2026-12-24T02:00:00+00:00")]  # until 1pm Sydney
    assert watch.owed(slots, muted) == ["2026-12-24/evening"]
    assert watch.slot_time("2026-06-24/morning") == datetime(2026, 6, 23, 22, tzinfo=timezone.utc)


def test_the_slots_follow_the_sydney_clock_and_the_midday_one_keeps_to_weekdays() -> None:
    def hour(text: str) -> list[str]:
        start = datetime.fromisoformat(text).replace(tzinfo=timezone.utc)
        return watch.due_slots(start, start + timedelta(hours=1))

    assert hour("2026-12-23T21:00") == ["2026-12-24/morning"]  # 8am, daylight time
    assert hour("2026-12-24T01:00") == ["2026-12-24/noon"]
    assert hour("2026-12-24T07:00") == ["2026-12-24/evening"]
    assert hour("2026-12-24T02:00") == []
    assert hour("2026-12-26T01:00") == []  # Saturday: no midday read
    assert hour("2026-12-25T21:00") == ["2026-12-26/morning"]  # Saturday morning still goes
    assert hour("2026-06-23T22:00") == ["2026-06-24/morning"]  # 8am, standard time
    assert hour("2026-06-23T21:00") == []
    day = datetime(2026, 12, 23, 13, tzinfo=timezone.utc)  # one whole Sydney Thursday
    assert watch.due_slots(day, day + timedelta(hours=24)) == ["2026-12-24/morning", "2026-12-24/noon", "2026-12-24/evening"]


BLOCKED = "[refused_final] telegram sendMessage 403: Forbidden: bot was blocked by the user"


def test_a_blocked_chat_is_paged_on_its_first_refusal_of_the_day_and_not_every_hour(tmp_path, monkeypatch) -> None:
    monkeypatch.setenv("GITHUB_OUTPUT", str(tmp_path / "out"))
    first = FakeClient(notification_deliveries=[row("a1", "failed", BLOCKED, 40)])
    assert watch.run_hourly(first, NOW) == 1
    # An hour on, the same chat refuses again: nothing new, so no page.
    later = FakeClient(notification_deliveries=[row("a1", "failed", BLOCKED, 100), row("a2", "failed", BLOCKED, 40)])
    assert watch.run_hourly(later, NOW) == 0
    # A different chat that starts refusing in that hour is still news, once, even with two failures.
    other = FakeClient(notification_deliveries=[row("a1", "failed", BLOCKED, 100), row("a2", "failed", BLOCKED, 40), row("b1", "failed", BLOCKED, 35, user="u2"), row("b2", "failed", BLOCKED, 30, user="u2")])
    assert watch.run_hourly(other, NOW) == 1
    assert "refused_final=1" in (tmp_path / "out").read_text().splitlines()[-1]


def test_a_chat_still_blocked_the_next_sydney_day_is_paged_once_more() -> None:
    start = watch.hour_window(NOW)[0]
    yesterday = row("a1", "failed", BLOCKED, 40 + 24 * 60)
    today = watch.undelivered([row("a2", "failed", BLOCKED, 40)])
    # Yesterday's refusal is before today's Sydney midnight, so it is not among the day's rows.
    assert len(watch.worth_a_page(today, [], start)) == 1
    assert watch.sydney_day_start(start) > watch._parse(yesterday["created_at"])


def test_a_repeat_refusal_never_hides_an_unknown_outcome_from_the_same_chat() -> None:
    start = watch.hour_window(NOW)[0]
    earlier = [row("a1", "failed", BLOCKED, 100)]
    items = watch.undelivered([row("a2", "failed", BLOCKED, 40), row("a3", "failed", "[unknown] timed out", 35)])
    assert [item.kind for item in watch.worth_a_page(items, earlier, start)] == ["unknown"]


def test_counts_the_chats_that_ended_the_period_refusing_for_good() -> None:
    rows = [
        row("a1", "failed", BLOCKED, 300),
        row("a2", "failed", "telegram sendMessage 403: Forbidden: bot was blocked by the user", 100),  # untagged, same chat
        row("b1", "failed", BLOCKED, 300, user="u2"),
        row("b2", "sent", minutes_ago=100, user="u2"),  # unblocked since
        row("c1", "failed", "[unknown] timed out", 100, user="u3"),
    ]
    assert watch.refusing_chats(rows) == 1


@pytest.mark.parametrize(
    ("kind", "bucket", "minutes", "outcome"),
    [
        ("unknown", "read", 5, "held_may_have_arrived"),
        ("unknown", "alert", 5, "held_may_have_arrived"),
        ("refused_final", "alert", 5, "held_refused_for_good"),
        ("refused_retry", "read", 5, "retried_at_ten_past"),
        ("refused_retry", "alert", 60, "retried_within_the_hour"),
        ("refused_retry", "alert", 61, "held_too_old"),
        ("refused_retry", "digest", 600, "retried_within_the_day"),
    ],
)
def test_what_the_rule_does_with_each_kind(kind: str, bucket: str, minutes: int, outcome: str) -> None:
    assert watch.would_do(kind, bucket, timedelta(minutes=minutes)) == outcome


def test_the_rehearsal_prints_counts_only_and_never_resends_an_unknown(capsys) -> None:
    client = FakeClient(
        notification_deliveries=[
            row("ok", "sent", minutes_ago=600),
            row("read", "failed", "telegram sendMessage timed out after 8000ms", 4000),
            row("alert", "failed", None, 3000, channel="telegram"),
            row("alert", "failed", "telegram sendMessage timed out after 8000ms", 2900, key="alert:telegram:ch:retry1"),
        ],
        notification_events=[
            {"id": "read", "type": "market_read", "dedupe_key": "sydney-read/2026-12-21/morning", "created_at": (NOW - timedelta(minutes=4000)).isoformat()},
            {"id": "alert", "type": "signal_alert", "dedupe_key": "signal:x", "created_at": (NOW - timedelta(minutes=3000)).isoformat()},
        ],
    )
    assert watch.run_rehearsal(client, NOW, 14) == 0
    text = capsys.readouterr().out
    assert "telegram rows sent=1 failed=3" in text
    assert "never delivered=2 refused_retry=0 refused_final=0 unknown=2" in text
    assert "would read:held_may_have_arrived = 1" in text
    assert "reads claimed with no try recorded at all: 0" in text
    assert "read slots with no claim at all (by today's settings): 0" in text
    assert "chats refusing for good at the end of the period: 0" in text
    assert "dates with a read never delivered: 2026-12-21" in text
    assert "morning" not in text
    assert "today's rule sent again after an unknown outcome (possible second copy): 1" in text
    assert "the recovery rule sends again after an unknown outcome: 0" in text


# --- the nightly watch: a slot must be delivered, not just recorded ---

def _slot_event(event_id: str, key: str) -> dict:
    return {"id": event_id, "dedupe_key": key}


def test_a_recorded_slot_that_was_never_delivered_fails_the_nightly_watch() -> None:
    now = datetime(2026, 12, 21, 12, tzinfo=timezone.utc)  # 11pm Sydney: morning, noon and evening are all due
    events = [_slot_event("m", "sydney-read/2026-12-21/morning"), _slot_event("n", "sydney-read/2026-12-21/noon"), _slot_event("e", "sydney-read/2026-12-21/evening")]
    tries = [
        {"event_id": "m", "status": "failed", "error_message": "telegram sendMessage timed out after 8000ms", "created_at": "2026-12-20T21:00:05+00:00"},
        {"event_id": "n", "status": "failed", "error_message": "[refused_retry] 429", "created_at": "2026-12-21T01:00:05+00:00"},
        {"event_id": "n", "status": "retrying", "error_message": "[unknown] second try started", "created_at": "2026-12-21T01:10:05+00:00"},
        {"event_id": "e", "status": "failed", "error_message": "[refused_retry] 429", "created_at": "2026-12-21T07:00:05+00:00"},
        {"event_id": "e", "status": "sent", "error_message": None, "created_at": "2026-12-21T07:10:05+00:00"},
    ]
    lines = undelivered_briefings(events, tries, now)
    assert len(lines) == 2
    assert any("morning edition" in line and "(unknown)" in line for line in lines)
    assert any("noon edition" in line and "(unknown)" in line for line in lines)
    assert undelivered_briefings(events[2:], tries, now) == []


def test_a_slot_with_a_row_and_no_try_at_all_is_not_delivered() -> None:
    now = datetime(2026, 12, 21, 12, tzinfo=timezone.utc)
    assert len(undelivered_briefings([_slot_event("m", "sydney-read/2026-12-21/morning")], [], now)) == 1


# --- the workers' own Telegram sender ---

class _Reply:
    def __init__(self, status: int, body: object) -> None:
        self.status_code = status
        self._body = body

    def json(self) -> object:
        if isinstance(self._body, Exception):
            raise self._body
        return self._body

    def raise_for_status(self) -> None:
        if self.status_code >= 400:
            raise requests.HTTPError(f"{self.status_code} for url: https://api.telegram.org/botSECRET/sendMessage", response=self)  # type: ignore[arg-type]


def _send(monkeypatch, reply: object, recovery: bool):
    monkeypatch.setenv("TELEGRAM_BOT_TOKEN", "SECRET")
    monkeypatch.setenv("TELEGRAM_CHAT_ID", "1")
    if recovery:
        monkeypatch.setenv("DELIVERY_RECOVERY", "on")
    else:
        monkeypatch.delenv("DELIVERY_RECOVERY", raising=False)
    seen: dict[str, object] = {}

    def post(*_: object, **kwargs: object) -> object:
        seen["timeout"] = kwargs.get("timeout")
        if isinstance(reply, Exception):
            raise reply
        return reply

    monkeypatch.setattr(telegram.requests, "post", post)
    return telegram.send_telegram_message("hello", load_settings()), seen


def test_with_the_switch_off_the_worker_sender_is_as_it_was(monkeypatch) -> None:
    result, seen = _send(monkeypatch, _Reply(403, {"ok": False, "description": "Forbidden: bot was blocked by the user"}), recovery=False)
    assert (result.sent_status, result.error_message, seen["timeout"]) == ("failed", "Telegram API HTTP 403", 10)
    result, _ = _send(monkeypatch, _Reply(200, {"ok": True, "result": {}}), recovery=False)
    assert result.sent_status == "sent"


def test_with_the_switch_on_the_worker_sender_keeps_telegrams_words_and_the_kind(monkeypatch) -> None:
    result, seen = _send(monkeypatch, _Reply(403, {"ok": False, "description": "Forbidden: bot was blocked by the user"}), recovery=True)
    assert result.error_message == "[refused_final] Telegram API HTTP 403: Forbidden: bot was blocked by the user"
    assert seen["timeout"] == 20
    result, _ = _send(monkeypatch, _Reply(429, {"ok": False, "description": "Too Many Requests: retry after 30"}), recovery=True)
    assert tagged_kind(result.error_message) == "refused_retry"
    result, _ = _send(monkeypatch, _Reply(502, ValueError("not json")), recovery=True)
    assert result.error_message == "[unknown] Telegram API HTTP 502"
    assert "SECRET" not in (result.error_message or "")


def test_with_the_switch_on_only_a_connection_that_never_opened_is_safe_to_retry(monkeypatch) -> None:
    result, _ = _send(monkeypatch, requests.ConnectTimeout("no route"), recovery=True)
    assert tagged_kind(result.error_message) == "refused_retry"
    result, _ = _send(monkeypatch, requests.ReadTimeout("read timed out"), recovery=True)
    assert tagged_kind(result.error_message) == "unknown"
    result, _ = _send(monkeypatch, requests.ConnectionError("connection reset by peer"), recovery=True)
    assert tagged_kind(result.error_message) == "unknown"


def test_with_the_switch_on_a_send_without_a_message_number_is_not_called_delivered(monkeypatch) -> None:
    result, _ = _send(monkeypatch, _Reply(200, {"ok": True, "result": {}}), recovery=True)
    assert (result.sent_status, tagged_kind(result.error_message)) == ("failed", "unknown")
    result, _ = _send(monkeypatch, _Reply(200, {"ok": True, "result": {"message_id": 9}}), recovery=True)
    assert (result.sent_status, result.message_id) == ("sent", 9)


# --- what the public logs print of the sweep's answer ---

def _sweep_counts(text: str) -> str:
    import importlib.util
    from pathlib import Path

    spec = importlib.util.spec_from_file_location("sweep_counts", Path(__file__).resolve().parents[1] / "scripts" / "sweep-counts.py")
    module = importlib.util.module_from_spec(spec)  # type: ignore[arg-type]
    spec.loader.exec_module(module)  # type: ignore[union-attr]
    return module.counts(text)


def test_the_sweep_print_is_counts_and_kinds_and_none_of_the_answers_words() -> None:
    answer = (
        '{"ok": false, "usersSwept": 3, "released": 2, "retried": 1, "errors": ['
        '"[unknown] telegram sendMessage timed out after 20000ms", '
        '"[refused_final] telegram sendMessage 403: Forbidden: bot was blocked by the user", '
        '"retry failed for 6f1c2a9e-event:telegram: message 99812 not found"]}'
    )
    line = _sweep_counts(answer)
    assert line == "sweep: ok=no skipped=no users=3 released=2 retried=1 errors=3 refused_retry=0 refused_final=1 unknown=1 no_kind=1"
    for word in ("Forbidden", "6f1c2a9e", "99812", "timed out"):
        assert word not in line


def test_the_sweep_print_survives_an_answer_that_is_not_what_it_expects() -> None:
    assert _sweep_counts("<html>Bad gateway 5550001</html>") == "sweep: the answer was not JSON"
    assert _sweep_counts("[1, 2]") == "sweep: the answer was not a JSON object"
    assert _sweep_counts('{"ok": true, "skipped": "delivery recovery is off"}').startswith("sweep: ok=yes skipped=yes users=0")
    assert "errors=0" in _sweep_counts('{"ok": true, "errors": "a string, not a list", "retried": "7"}')


# --- the watch's rule and the app's rule are one rule ---

import json  # noqa: E402
from pathlib import Path  # noqa: E402

_OWED = json.loads((Path(__file__).parent / "fixtures" / "scheduled_read_owed.json").read_text())


@pytest.mark.parametrize("case", _OWED["cases"], ids=lambda case: case["name"])
def test_the_watch_gives_the_same_answer_as_the_app_for_every_shared_reader(case) -> None:
    """The same file is run through the app's sendEdition in src/lib/circle/__tests__/briefing-edition.test.ts."""
    readers = [{**_OWED["base"], **patch, "user_id": f"u{i}"} for i, patch in enumerate(case["readers"])]
    at = datetime.fromisoformat(_OWED["slots"][case["slot"]].replace("Z", "+00:00"))
    prefs = watch._prefs(FakeClient(user_alert_preferences=readers))
    assert watch.reads_wanted(prefs, at) is case["owed"]


# --- two readers on scheduled reads: the app sends to nobody, and that is a fault ---


def _claim(slot: str, at: str) -> list[dict]:
    """A read claimed and delivered for `slot`, as two rows."""
    made = datetime.fromisoformat(at).replace(tzinfo=timezone.utc).isoformat()
    event = {"id": slot, "user_id": "u1", "type": "market_read", "dedupe_key": f"sydney-read/{slot}", "created_at": made}
    return [event, {"event_id": slot, "user_id": "u1", "channel": "telegram", "status": "sent", "error_message": None, "idempotency_key": slot, "created_at": made}]


def _two(events: list[dict] = (), deliveries: list[dict] = ()):
    return FakeClient(user_alert_preferences=[_on(), _on()], notification_events=list(events), notification_deliveries=list(deliveries))


AFTER_MORNING = datetime(2026, 12, 23, 22, 7, tzinfo=timezone.utc)  # 9:07am Sydney, Thu 24 Dec
AFTER_NOON = datetime(2026, 12, 24, 2, 7, tzinfo=timezone.utc)
AFTER_EVENING = datetime(2026, 12, 24, 8, 7, tzinfo=timezone.utc)


def test_two_readers_is_paged_as_its_own_kind_at_the_days_first_missed_read(tmp_path, monkeypatch) -> None:
    out = tmp_path / "out"
    monkeypatch.setenv("GITHUB_OUTPUT", str(out))
    assert watch.run_hourly(_two(), AFTER_MORNING) == 1
    assert out.read_text() == "detail=not delivered: refused_retry=0 refused_final=0 unknown=0 two_readers=1 slots=2026-12-24/morning\n"


def test_two_readers_is_paged_once_a_sydney_day_not_at_every_slot(tmp_path, monkeypatch) -> None:
    monkeypatch.setenv("GITHUB_OUTPUT", str(tmp_path / "out"))
    client = _two()
    assert [watch.run_hourly(client, at) for at in (AFTER_MORNING, AFTER_NOON, AFTER_EVENING)] == [1, 0, 0]
    assert watch.run_hourly(client, AFTER_MORNING + timedelta(days=1)) == 1, "and again the next Sydney day"


def test_two_readers_starting_mid_day_is_paged_at_the_first_read_it_costs(tmp_path, monkeypatch) -> None:
    out = tmp_path / "out"
    monkeypatch.setenv("GITHUB_OUTPUT", str(out))
    event, delivery = _claim("2026-12-24/morning", "2026-12-23T21:00:05")
    client = _two([event], [delivery])
    assert watch.run_hourly(client, AFTER_NOON) == 1
    assert "two_readers=1 slots=2026-12-24/noon" in out.read_text()
    assert watch.run_hourly(client, AFTER_EVENING) == 0


def test_two_readers_with_no_read_due_and_one_reader_with_a_miss_are_not_two_readers(tmp_path, monkeypatch) -> None:
    out = tmp_path / "out"
    monkeypatch.setenv("GITHUB_OUTPUT", str(out))
    assert watch.run_hourly(_two(), datetime(2026, 12, 24, 3, 7, tzinfo=timezone.utc)) == 0, "no slot fell in that hour"
    assert watch.run_hourly(FakeClient(user_alert_preferences=[_on()]), AFTER_NOON) == 1
    assert "two_readers" not in out.read_text() and "no_claim=1" in out.read_text()


def test_the_first_miss_of_a_day_skips_the_weekend_midday_slot() -> None:
    # Saturday 26 Dec has no midday read, so the evening follows the morning directly.
    assert watch.first_missed_today(["2026-12-26/evening"], {"2026-12-26/morning"}) == ["2026-12-26/evening"]
    assert watch.first_missed_today(["2026-12-26/evening"], set()) == []
    assert watch.first_missed_today(["2026-12-24/evening"], {"2026-12-24/morning"}) == []
