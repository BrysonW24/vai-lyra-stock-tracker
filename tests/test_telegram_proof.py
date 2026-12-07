"""The worker sends to an account's Telegram chat only when the account has proven it."""

from workers.stock_scanner.supabase_repo import SupabaseRepository


class _Query:
    def __init__(self, rows):
        self.rows = rows

    def select(self, *_):
        return self

    def eq(self, column, value):
        return _Query([row for row in self.rows if row.get(column) == value])

    def limit(self, count):
        return _Query(self.rows[:count])

    def execute(self):
        return type("Result", (), {"data": self.rows})()


class _Client:
    def __init__(self, proofs):
        self.tables = {
            "notification_channels": [
                {"user_id": "u1", "channel_type": "telegram", "destination": "999", "is_active": True},
                {"user_id": "u1", "channel_type": "telegram", "destination": "4242", "is_active": True},
            ],
        }
        if proofs is not None:
            self.tables["telegram_chat_proofs"] = proofs

    def table(self, name):
        if name not in self.tables:
            raise RuntimeError("no such table")
        return _Query(self.tables[name])


def _channel(proofs):
    repository = SupabaseRepository.__new__(SupabaseRepository)
    repository.client = _Client(proofs)
    return repository.load_notification_channel("u1")


def test_only_a_proven_chat_is_a_destination(caplog):
    assert _channel([]) is None
    assert _channel([{"user_id": "someone-else", "chat_id": "4242"}]) is None
    assert _channel([{"user_id": "u1", "chat_id": "4242"}])["destination"] == "4242"
    assert "4242" not in caplog.text and "999" not in caplog.text


def test_without_the_table_nothing_is_a_destination():
    assert _channel(None) is None
