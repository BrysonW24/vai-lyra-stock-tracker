"""Row 630: stored tags from before the matcher fix are removed, and only the wrong ones."""

from workers.intelligence_worker.relevance_engine import mentions_company
from workers.intelligence_worker.retag_news import retag


def test_an_everyday_phrase_at_the_start_of_a_sentence_is_not_the_company():
    assert not mentions_company("Apple juice prices rise", "AAPL", "APPLE")
    assert not mentions_company("Amazon rainforest fires spread", "AMZN", "AMAZON")
    assert not mentions_company("Meta-analysis links sleep to memory", "META", "META")
    assert mentions_company("Apple raises iPhone prices", "AAPL", "APPLE")
    assert mentions_company("Apple juice prices rise as Apple reports", "AAPL", "APPLE")


class Query:
    def __init__(self, db, table):
        self.db, self.table, self.op = db, table, "select"
        self.window, self.ids, self.payload = None, None, None

    def select(self, *_):
        return self

    def order(self, *_):
        return self

    def range(self, start, end):
        self.window = (start, end)
        return self

    def delete(self):
        self.op = "delete"
        return self

    def update(self, payload):
        self.op, self.payload = "update", payload
        return self

    def in_(self, _column, ids):
        self.ids = set(ids)
        return self

    def eq(self, *_):
        return self

    def execute(self):
        rows = self.db.rows[self.table]
        if self.op == "delete":
            self.db.rows[self.table] = [r for r in rows if r["id"] not in self.ids]
        elif self.op == "update":
            rows[0].update(self.payload)
        elif self.window:
            start, end = self.window
            rows = rows[start : min(end + 1, start + 1)]  # a server that returns one row at a time
        return type("Result", (), {"data": [dict(r) for r in rows]})()


class Db:
    def __init__(self):
        story = {"headline": "Johnson Outdoors reports earnings", "source": "wire"}
        chip = {"headline": "Chip maker ships new part", "source": "wire"}
        self.rows = {
            "news_items": [
                {"id": 1, **story, "summary": "Fishing gear revenue."},
                {"id": 2, **chip, "summary": "NVIDIA said it ships next quarter."},
            ],
            "ticker_news_map": [
                {"id": 1, "ticker": "NVDA", **story},
                {"id": 2, "ticker": "NVDA", **chip},
                {"id": 3, "ticker": "AMD", **chip},
                {"id": 4, "ticker": "BHP.AX", **story},
            ],
            "news_tag_snapshot": [
                {"articles": [{**story, "tickers": ["AMD", "NVDA"]}, {**chip, "tickers": ["AMD", "NVDA"]}]}
            ],
        }

    def table(self, name):
        return Query(self, name)


def test_a_count_run_writes_nothing():
    db = Db()
    result = retag(db)
    assert (result["mappings"], result["wrong"], result["snapshot_wrong"]) == (4, 2, 3)
    assert len(db.rows["ticker_news_map"]) == 4
    assert db.rows["news_tag_snapshot"][0]["articles"][0]["tickers"] == ["AMD", "NVDA"]


def test_apply_removes_only_tags_the_article_does_not_name():
    db = Db()
    retag(db, apply=True)
    # The NVIDIA story keeps NVDA (named in its summary); a ticker the matcher cannot judge stays.
    assert [r["id"] for r in db.rows["ticker_news_map"]] == [2, 4]
    assert [a["tickers"] for a in db.rows["news_tag_snapshot"][0]["articles"]] == [[], ["NVDA"]]
    assert len(db.rows["news_items"]) == 2
