"""Row 630: tagging news to tickers timed out in one huge upsert and persisted nothing. It now goes in chunks,
and a chunk that fails fails the run, with a count."""
from datetime import datetime, timezone
from types import SimpleNamespace

from workers.intelligence_worker import main as intelligence_main
from workers.intelligence_worker.main import run_intelligence_worker
from workers.stock_scanner.models import Ticker


def test_save_in_chunks_sends_chunks_and_counts_a_failed_one() -> None:
    sent: list[int] = []

    def save(chunk):
        if len(sent) == 1:
            sent.append(-1)
            raise RuntimeError("57014 statement timeout")
        sent.append(len(chunk))

    failures: list[str] = []
    rows = [{"ticker": f"T{i}", "headline": f"h{i}", "source": "s"} for i in range(450)]
    saved = intelligence_main._save_in_chunks(rows, save, "ticker_news_map", failures)

    assert sent == [200, -1, 50]  # the middle chunk timed out; the other two went through
    assert saved == 250
    assert len(failures) == 1 and "ticker_news_map: 200 rows from 200 not saved" in failures[0]


def test_an_empty_batch_sends_nothing() -> None:
    assert intelligence_main._save_in_chunks([], lambda chunk: 1 / 0, "x", []) == 0


def test_duplicate_ignored_rows_are_not_counted_as_saved() -> None:
    rows = [{"ticker": "NVDA"}, {"ticker": "AMD"}]
    result = SimpleNamespace(data=[rows[0]])
    assert intelligence_main._save_in_chunks(rows, lambda _chunk: result, "news", []) == 1


class _Table:
    def __init__(self, client, name):
        self.client, self.name = client, name

    def upsert(self, rows, **kwargs):
        self.rows, self.kwargs = rows, kwargs
        return self

    def execute(self):
        self.client.calls.append((self.name, len(self.rows), self.kwargs))
        if self.name in self.client.fail:
            raise RuntimeError("57014 statement timeout")
        return SimpleNamespace(data=self.rows)


class _Client:
    def __init__(self, fail=()):
        self.calls, self.fail = [], set(fail)

    def table(self, name):
        return _Table(self, name)


class _Repo:
    enabled = True

    def __init__(self, client):
        self.client = client

    def load_active_tickers(self):
        return [Ticker(symbol="NVDA")]


class _News:
    is_live = True

    def fetch_company_news(self, symbol, days=7):
        return [
            SimpleNamespace(
                symbol=symbol, headline=f"{symbol} raised to conviction buy on datacentre demand", summary="s", source="Reuters",
                source_domain="reuters.com", category="Analyst upgrade", published_at=datetime(2026, 7, 20, tzinfo=timezone.utc),
                url="https://reuters.com/x",
            )
        ]


def test_the_tags_failing_while_the_news_saves_fails_the_run_with_a_count(monkeypatch) -> None:
    monkeypatch.setattr(intelligence_main, "create_news_provider", lambda: _News())
    client = _Client(fail={"ticker_news_map"})

    summary = run_intelligence_worker(None, _Repo(client))

    assert summary["status"] == "failed"
    assert "save step(s) failed" in summary["error"] and "ticker_news_map" in summary["error"]
    # every write names its conflict target and ignores duplicates, and carries no news_id / symbol
    assert all(kwargs.get("ignore_duplicates") is True and kwargs.get("on_conflict") for _name, _n, kwargs in client.calls if _name in ("news_items", "ticker_news_map"))


def test_tag_rows_never_carry_the_other_unique_key(monkeypatch) -> None:
    """ticker_news_map has a second unique index on (news_id, symbol). The worker writes neither, so both are NULL
    and NULLs never clash - the (ticker, headline, source) target is the only one that can."""
    monkeypatch.setattr(intelligence_main, "create_news_provider", lambda: _News())
    seen: list[dict] = []

    class _Spy(_Table):
        def upsert(self, rows, **kwargs):
            if self.name == "ticker_news_map":
                seen.extend(rows)
            return super().upsert(rows, **kwargs)

    class _SpyClient(_Client):
        def table(self, name):
            return _Spy(self, name)

    run_intelligence_worker(None, _Repo(_SpyClient()))

    assert seen and all("news_id" not in row and "symbol" not in row for row in seen)


def test_snapshot_mode_sends_one_atomic_publish_without_map_append() -> None:
    calls = []

    class Client:
        def rpc(self, name, args):
            calls.append((name, args))
            return SimpleNamespace(execute=lambda: SimpleNamespace(data=0))

    base = {
        "headline": "Shared headline", "summary": "Summary", "source_domain": "example.test",
        "category": "Earnings", "published_at": "2026-12-12T00:00:00Z", "sentiment": "neutral",
        "relevance": "high", "url": None,
    }
    items = [
        {**base, "source": "First", "ticker": "NVDA"},
        {**base, "source": "First", "ticker": "AMD"},
        {**base, "source": "First", "ticker": "NVDA"},
        {**base, "source": "Second", "ticker": "BHP.AX"},
    ]
    failures = []
    assert intelligence_main._persist_news_to_supabase(_Repo(Client()), items, failures, snapshot=True) == 0
    assert not failures
    assert len(calls) == 1
    name, args = calls[0]
    assert name == "publish_news_tag_snapshot"
    assert [(row["source"], row["tickers"]) for row in args["batch"]] == [
        ("First", ["AMD", "NVDA"]), ("Second", ["BHP.AX"])
    ]
