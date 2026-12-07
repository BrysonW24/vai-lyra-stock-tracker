from workers.stock_scanner.message_ledger import count_send


class Answer:
    def raise_for_status(self) -> None:
        return None


def test_counts_nothing_without_the_ledger_settings(monkeypatch):
    for name in ("UPSTASH_REDIS_REST_URL", "UPSTASH_REDIS_REST_TOKEN", "KV_REST_API_URL", "KV_REST_API_TOKEN"):
        monkeypatch.delenv(name, raising=False)
    assert count_send("briefing", "telegram", "sent") is False


def test_writes_the_same_field_the_web_ledger_reads(monkeypatch):
    monkeypatch.setenv("UPSTASH_REDIS_REST_URL", "https://example.invalid")
    monkeypatch.setenv("UPSTASH_REDIS_REST_TOKEN", "test-token")
    calls = []

    def post(url, json, headers, timeout):
        calls.append(json)
        return Answer()

    assert count_send("briefing", "email", "sent", post_fn=post) is True
    assert calls[0][0] == "HINCRBY" and calls[0][2] == "briefing|email|accepted|all|code"
    assert count_send("alert", "telegram", "skipped", post_fn=post) is False


def test_a_ledger_that_cannot_be_written_never_raises(monkeypatch):
    monkeypatch.setenv("UPSTASH_REDIS_REST_URL", "https://example.invalid")
    monkeypatch.setenv("UPSTASH_REDIS_REST_TOKEN", "test-token")

    def post(*args, **kwargs):
        raise OSError("down")

    assert count_send("alert", "telegram", "failed", post_fn=post) is False
