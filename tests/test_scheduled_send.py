"""Row 324: a scheduled read is capped at one of each a day and every send is counted and logged in one place."""
from __future__ import annotations

from datetime import datetime, timezone

from workers.stock_scanner import scheduled_send as ss
from types import SimpleNamespace

from workers.stock_scanner.config import Settings
from workers.stock_scanner.telegram import TelegramResult

NOW = datetime(2026, 12, 10, 0, 0, tzinfo=timezone.utc)  # 11:00 on 10 Dec in Sydney


class _Query:
    def __init__(self, rows): self.rows, self.filters = rows, {}
    def select(self, *_a): return self
    def eq(self, key, value): self.filters[key] = value; return self
    def gte(self, key, value): self.filters["since"] = value; return self
    def execute(self):
        return type("R", (), {"data": [r for r in self.rows if r["type"] == self.filters.get("type")]})()


class _Client:
    def __init__(self, rows): self.rows, self.since = rows, None
    def table(self, name):
        assert name == "message_log"
        query = _Query(self.rows)
        original = query.gte
        def gte(key, value):
            self.since = value
            return original(key, value)
        query.gte = gte
        return query


def _settings() -> Settings:
    return SimpleNamespace(telegram_bot_token="t", telegram_chat_id="c")  # type: ignore[return-value]


def _patch(monkeypatch, sent):
    monkeypatch.setattr(ss, "send_telegram_message", lambda text, *_a, **_k: sent.append(text) or TelegramResult(sent_status="sent", message_id=7))
    counts, logs = [], []
    monkeypatch.setattr(ss, "count_send", lambda *a: counts.append(a))
    monkeypatch.setattr(ss, "log_send", lambda *a: logs.append(a))
    return counts, logs


def test_the_second_read_of_a_kind_in_a_day_is_not_sent(monkeypatch) -> None:
    sent: list[str] = []
    counts, logs = _patch(monkeypatch, sent)
    client = _Client([{"type": "daily_read"}])
    result = ss.send_counted(client, _settings(), user_id="u1", message_type="daily_read", messages=["again"], chat_id="c", now=NOW)
    assert result.sent_status == ss.CAPPED
    assert sent == [] and counts == [] and logs == []


def test_a_different_kind_and_the_first_of_a_kind_still_send_and_are_counted_and_logged(monkeypatch) -> None:
    sent: list[str] = []
    counts, logs = _patch(monkeypatch, sent)
    client = _Client([{"type": "daily_read"}])
    result = ss.send_counted(client, _settings(), user_id="u1", message_type="morning_guide", messages=["a", "b"], chat_id="c", count_as="guide", now=NOW)
    assert result.sent_status == "sent" and sent == ["a", "b"]
    assert counts == [("guide", "telegram", "sent")]
    assert logs == [(client, "u1", "morning_guide", "telegram", "sent")]


def test_the_day_is_the_readers_local_day(monkeypatch) -> None:
    _patch(monkeypatch, [])
    client = _Client([])
    ss.send_counted(client, _settings(), user_id="u1", message_type="daily_read", messages=["x"], chat_id="c", now=NOW)
    # 00:00 UTC on 10 Dec is 11:00 on the 10th in Sydney; that day began at 13:00 UTC on 9 Dec.
    assert client.since.startswith("2026-12-09T13:00:00")


def test_an_unreadable_log_never_blocks_the_read(monkeypatch) -> None:
    sent: list[str] = []
    _patch(monkeypatch, sent)

    class Broken:
        def table(self, *_a): raise RuntimeError("no table")

    assert ss.send_counted(Broken(), _settings(), user_id="u1", message_type="daily_read", messages=["x"], chat_id="c", now=NOW).sent_status == "sent"


def test_a_forced_run_and_a_note_skip_the_cap(monkeypatch) -> None:
    sent: list[str] = []
    _patch(monkeypatch, sent)
    client = _Client([{"type": "daily_read"}, {"type": "daily_read_note"}])
    forced = ss.send_counted(client, _settings(), user_id="u1", message_type="daily_read", messages=["x"], chat_id="c", force=True, now=NOW)
    note = ss.send_counted(client, _settings(), user_id="u1", message_type="daily_read_note", messages=["n"], chat_id="c", now=NOW)
    assert forced.sent_status == note.sent_status == "sent" and sent == ["x", "n"]


def test_a_read_that_fails_on_part_two_logs_the_part_that_went_and_stays_retryable(monkeypatch) -> None:
    results = iter([TelegramResult(sent_status="sent"), TelegramResult(sent_status="failed", error_message="HTTP 502")])
    monkeypatch.setattr(ss, "send_telegram_message", lambda *_a, **_k: next(results))
    counts, logs = [], []
    monkeypatch.setattr(ss, "count_send", lambda *a: counts.append(a))
    monkeypatch.setattr(ss, "log_send", lambda *a: logs.append(a))
    client = _Client([])
    out = ss.send_counted(client, _settings(), user_id="u1", message_type="ai_briefing", messages=["1", "2"], chat_id="c", now=NOW)
    assert out.sent_status == "failed"
    # Both are on the record: the part that went, then the failed attempt (log_send itself writes only accepted sends,
    # so the failed one is a no-op there). Neither is the capped type, so the retry still sends the whole read.
    assert logs == [(client, "u1", "ai_briefing_part", "telegram", "sent"), (client, "u1", "ai_briefing", "telegram", "failed")]
    assert ss.sent_today(_Client([{"type": "ai_briefing_part"}]), "u1", "ai_briefing", now=NOW) == 0, "the cap ignores the part"
