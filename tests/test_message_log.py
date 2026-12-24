from types import SimpleNamespace

from workers.stock_scanner.message_log import log_send


class Client:
    def __init__(self, broken: bool = False) -> None:
        self.broken, self.rows = broken, []

    def table(self, name):
        return SimpleNamespace(insert=lambda row: SimpleNamespace(execute=lambda: self._write(name, row)))

    def _write(self, name, row):
        if self.broken:
            raise RuntimeError("no table")
        self.rows.append((name, row))


def test_a_sent_message_is_logged_with_its_reason_and_no_text() -> None:
    client = Client()
    assert log_send(client, "u1", "portfolio_risk", "telegram", "sent", symbol="NVDA")
    (_, log), (table, event) = client.rows
    assert (log["cause"], log["reason"]) == ("rule:portfolio_risk", "a risk check on your holdings (NVDA)")
    assert set(log) == {"id", "user_id", "type", "channel", "cause", "reason"}
    assert (table, event["message_id"], event["kind"]) == ("message_events", log["id"], "delivered")


def test_a_scheduled_message_names_no_ticker() -> None:
    client = Client()
    log_send(client, "u1", "daily_read", "telegram", "sent", symbol="NVDA")
    assert client.rows[0][1]["reason"] == "the evening read of the US session"


def test_nothing_is_logged_without_an_account_or_an_accepted_send_and_a_failure_is_silent() -> None:
    client = Client()
    assert not log_send(client, None, "daily_read", "telegram", "sent")
    assert not log_send(client, "u1", "daily_read", "telegram", "failed")
    assert not log_send(None, "u1", "daily_read", "telegram", "sent")
    assert client.rows == []
    assert not log_send(Client(broken=True), "u1", "daily_read", "telegram", "sent")


# --- a send the channel did not accept (DELIVERY_RECOVERY on, migration 126) ---

import pytest  # noqa: E402

from workers.stock_scanner import scheduled_send as ss  # noqa: E402
from workers.stock_scanner.message_log import log_not_delivered  # noqa: E402
from workers.stock_scanner.telegram import TelegramResult  # noqa: E402


@pytest.fixture
def recovery(monkeypatch):
    monkeypatch.setenv("DELIVERY_RECOVERY", "on")


@pytest.mark.parametrize(
    ("error", "kind", "words"),
    [
        ("[unknown] HTTPSConnectionPool: Read timed out.", "unknown", "may not have arrived"),
        ("[refused_final] Telegram API HTTP 403: Forbidden: bot was blocked by the user", "refused_final", "could not be delivered"),
        ("[refused_retry] Telegram API HTTP 429: Too Many Requests", "refused_retry", "was refused for now"),
        (None, "unknown", "may not have arrived"),
    ],
)
def test_a_failed_read_is_logged_under_its_own_type_with_the_kind_and_none_of_the_providers_words(recovery, error, kind, words) -> None:
    client = Client()
    assert log_not_delivered(client, "u1", "daily_read", "telegram", "failed", error)
    (_, log), (table, event) = client.rows
    assert (log["type"], log["cause"]) == ("daily_read_not_delivered", "schedule:daily_read_not_delivered")
    assert log["reason"] == f"the evening read of the US session {words}"
    assert (table, event["message_id"], event["kind"], event["value"]) == ("message_events", log["id"], "not_delivered", kind)
    assert "Forbidden" not in str(client.rows) and "timed out" not in str(client.rows)
    assert len(event["value"]) <= 24, "the value column allows 24 characters"


def test_nothing_is_logged_with_the_switch_off_or_for_a_send_that_was_never_tried(monkeypatch) -> None:
    monkeypatch.delenv("DELIVERY_RECOVERY", raising=False)
    client = Client()
    assert not log_not_delivered(client, "u1", "daily_read", "telegram", "failed", "x")
    monkeypatch.setenv("DELIVERY_RECOVERY", "on")
    for status in ("sent", "skipped", "capped"):
        assert not log_not_delivered(client, "u1", "daily_read", "telegram", status, None)
    assert not log_not_delivered(client, None, "daily_read", "telegram", "failed", "x")
    assert not log_not_delivered(None, "u1", "daily_read", "telegram", "failed", "x")
    assert client.rows == []
    assert not log_not_delivered(Client(broken=True), "u1", "daily_read", "telegram", "failed", "x")


class Before126(Client):
    """A database where migration 126 has not been applied: the old check refuses the new event kind."""

    def _write(self, name, row):
        if name == "message_events" and row["kind"] == "not_delivered":
            raise RuntimeError('new row for relation "message_events" violates check constraint "message_events_kind_check"')
        self.rows.append((name, row))


def test_before_migration_126_the_row_is_still_written_and_nothing_raises(recovery) -> None:
    client = Before126()
    assert log_not_delivered(client, "u1", "ai_briefing", "telegram", "failed", "[unknown] timed out")
    assert [(name, row["type"]) for name, row in client.rows] == [("message_log", "ai_briefing_not_delivered")]
    # A delivered message is logged exactly as before on that database.
    assert log_send(client, "u1", "ai_briefing", "telegram", "sent")


class Log:
    """A message_log that answers the cap's question (rows of a type today) and takes inserts."""

    def __init__(self) -> None:
        self.rows: list[dict] = []
        self.events: list[dict] = []

    def table(self, name):
        log = self

        class Query:
            def __init__(self) -> None:
                self.kind = None

            def select(self, *_a):
                return self

            def eq(self, key, value):
                if key == "type":
                    self.kind = value
                return self

            def gte(self, *_a):
                return self

            def insert(self, row):
                (log.rows if name == "message_log" else log.events).append(row)
                return self

            def execute(self):
                return SimpleNamespace(data=[r for r in log.rows if r["type"] == self.kind])

        return Query()


def test_a_failed_read_does_not_use_up_the_days_cap_so_the_retry_still_sends(recovery, monkeypatch) -> None:
    results = iter([TelegramResult(sent_status="failed", error_message="[unknown] Read timed out."), TelegramResult(sent_status="sent", message_id=7), TelegramResult(sent_status="sent", message_id=8)])
    monkeypatch.setattr(ss, "send_telegram_message", lambda *_a, **_k: next(results))
    monkeypatch.setattr(ss, "count_send", lambda *_a: None)
    log = Log()
    settings = SimpleNamespace(telegram_bot_token="t", telegram_chat_id="c")

    def go():
        return ss.send_counted(log, settings, user_id="u1", message_type="daily_read", messages=["the read"], chat_id="c").sent_status

    assert go() == "failed"
    assert [row["type"] for row in log.rows] == ["daily_read_not_delivered"]
    assert ss.sent_today(log, "u1", "daily_read") == 0, "a failed try is not a read sent today"
    assert go() == "sent", "the retry is not capped by the failed try"
    assert [row["type"] for row in log.rows] == ["daily_read_not_delivered", "daily_read"]
    assert [event["kind"] for event in log.events] == ["not_delivered", "delivered"]
    assert go() == "capped", "and the day's one read is still one"
