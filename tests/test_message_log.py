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
