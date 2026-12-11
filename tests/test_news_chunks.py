"""Row 630: tagging news to tickers timed out in one huge upsert and persisted nothing. It now goes in chunks."""
from workers.intelligence_worker import main as intelligence_main


class _Table:
    def __init__(self, log, name, fail_on):
        self.log, self.name, self.fail_on = log, name, fail_on
        self.rows = []

    def upsert(self, rows, **kwargs):
        self.rows = rows
        self.kwargs = kwargs
        return self

    def execute(self):
        if self.name in self.fail_on and len(self.log.setdefault(self.name, [])) == self.fail_on[self.name]:
            self.log[self.name].append(None)  # the failed chunk is counted but not stored
            raise RuntimeError("57014 statement timeout")
        self.log.setdefault(self.name, []).append(list(self.rows))
        return type("R", (), {"data": self.rows})()


class _Client:
    def __init__(self, fail_on=None):
        self.log: dict[str, list] = {}
        self.fail_on = fail_on or {}
        self.last_kwargs = {}

    def table(self, name):
        table = _Table(self.log, name, self.fail_on)
        self.last_table = table
        return table


def _rows(count):
    return [{"ticker": f"T{i}", "headline": f"h{i}", "source": "s"} for i in range(count)]


def test_a_large_batch_is_persisted_in_chunks_that_ignore_duplicates() -> None:
    client = _Client()
    sent = intelligence_main._upsert_in_chunks(client, "ticker_news_map", _rows(450), "ticker,headline,source")

    assert sent == 450
    chunks = client.log["ticker_news_map"]
    assert [len(chunk) for chunk in chunks] == [200, 200, 50]
    assert client.last_table.kwargs == {"on_conflict": "ticker,headline,source", "ignore_duplicates": True}


def test_a_failed_chunk_costs_only_itself() -> None:
    client = _Client(fail_on={"ticker_news_map": 1})
    sent = intelligence_main._upsert_in_chunks(client, "ticker_news_map", _rows(450), "ticker,headline,source")

    assert sent == 250  # the middle chunk of 200 timed out; the other two were stored
    stored = [chunk for chunk in client.log["ticker_news_map"] if chunk is not None]
    assert [len(chunk) for chunk in stored] == [200, 50]


def test_an_empty_batch_sends_nothing() -> None:
    client = _Client()
    assert intelligence_main._upsert_in_chunks(client, "ticker_news_map", [], "ticker,headline,source") == 0
    assert client.log == {}
