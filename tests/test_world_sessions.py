"""World sessions: only finished days are recorded, in the market's own time zone."""

from datetime import date, datetime, timezone
from types import SimpleNamespace
from zoneinfo import ZoneInfo

from workers.world_sessions import main as job
from workers.world_sessions.sessions import completed_sessions, load_contract, rows_for

CONTRACT = load_contract()
TOKYO = CONTRACT["markets"]["JP"]
ZONE = ZoneInfo("Asia/Tokyo")
NIKKEI = {"symbol": "^N225", "kind": "index", "exchange": "JP"}


def stamp(day: int, hour: int = 9, zone: ZoneInfo = ZONE) -> int:
    return int(datetime(2026, 12, day, hour, tzinfo=zone).timestamp())


def chart(days: list[int], closes: list[float | None], **meta) -> dict:
    return {"meta": meta, "timestamp": [stamp(d) for d in days], "indicators": {"quote": [{"close": closes}]}}


def utc(day: int, hour: int, minute: int = 0) -> datetime:
    return datetime(2026, 12, day, hour, minute, tzinfo=timezone.utc)


def test_a_forming_bar_is_never_recorded_until_the_close_has_settled() -> None:
    data = chart([3, 4, 7], [100.0, 101.0, 99.0])
    open_now, zone = completed_sessions(data, TOKYO, utc(7, 5), 30)  # 14:00 Tokyo
    assert [s.session_date for s in open_now] == [date(2026, 12, 3), date(2026, 12, 4)]
    assert zone == "Asia/Tokyo"
    just_closed, _ = completed_sessions(data, TOKYO, utc(7, 6, 45), 30)  # 15:45: still settling
    assert len(just_closed) == 2
    settled, _ = completed_sessions(data, TOKYO, utc(7, 7), 30)  # 16:00 Tokyo
    assert settled[-1].session_date == date(2026, 12, 7) and settled[-1].close == 99.0


def test_the_last_trade_fills_a_day_whose_bar_is_not_written_yet() -> None:
    data = chart([4, 7], [101.0, None], regularMarketPrice=99.5, regularMarketTime=stamp(7, 15))
    sessions, _ = completed_sessions(data, TOKYO, utc(7, 8), 30)
    assert (sessions[-1].session_date, sessions[-1].close, sessions[-1].source) == (date(2026, 12, 7), 99.5, "last_trade")


def test_a_round_the_clock_market_records_only_earlier_days() -> None:
    london = ZoneInfo("Europe/London")
    data = {"meta": {"exchangeTimezoneName": "Europe/London", "regularMarketPrice": 1.2, "regularMarketTime": stamp(7, 3, london)},
            "timestamp": [stamp(4, 0, london), stamp(7, 3, london)], "indicators": {"quote": [{"close": [1.1, 1.2]}]}}
    sessions, _ = completed_sessions(data, None, utc(7, 22), 30)
    assert [s.session_date for s in sessions] == [date(2026, 12, 4)]


def test_rows_carry_the_move_and_rewrite_only_recent_days() -> None:
    sessions, zone = completed_sessions(chart([2, 3, 4], [100.0, 110.0, 99.0]), TOKYO, utc(8, 0), 30)
    rows = rows_for(NIKKEI, sessions, zone, date(2026, 12, 4), utc(8, 0))
    assert [(r["session_date"], r["previous_close"], r["change"], r["unit"]) for r in rows] == [("2026-12-04", 110.0, -10.0, "percent")]
    yields = rows_for({"symbol": "^TNX", "kind": "rate"}, sessions, zone, None, utc(8, 0))
    assert [r["change"] for r in yields] == [None, 10.0, -11.0] and yields[0]["unit"] == "points"


class Table:
    def __init__(self, store: list) -> None:
        self.store = store

    def __getattr__(self, name):
        return lambda *args, **kwargs: self

    def upsert(self, rows, **kwargs):
        self.store.extend(rows)
        return self

    def execute(self):
        return SimpleNamespace(data=[])


def test_one_unreadable_symbol_is_named_and_costs_nothing_else() -> None:
    store: list = []
    client = SimpleNamespace(table=lambda name: Table(store))
    contract = {**CONTRACT, "instruments": [NIKKEI, {"symbol": "BROKEN", "kind": "index", "exchange": "JP"}]}

    def fetch(symbol: str) -> dict:
        if symbol == "BROKEN":
            raise RuntimeError("404")
        return chart([3, 4], [100.0, 101.0])

    written, unread = job.record(client, contract, utc(8, 0), fetch)
    assert (written, unread) == (2, ["BROKEN"]) and {r["symbol"] for r in store} == {"^N225"}


def test_a_split_rewrites_the_older_days_it_restated() -> None:
    # A 4-for-1 split: the source now quotes every earlier day at a quarter of what was stored.
    stored = [{"session_date": f"2026-11-{day}", "close": close} for day, close in (("02", 400.0), ("20", 404.0), ("30", 408.0))]

    class Stored(Table):
        def execute(self):
            return SimpleNamespace(data=stored)

    def record(closes: list[float]) -> list[str]:
        written: list = []
        days = [datetime(2026, 11, day, 9, tzinfo=ZONE) for day in (2, 20, 30)]
        data = {"meta": {}, "timestamp": [int(d.timestamp()) for d in days], "indicators": {"quote": [{"close": closes}]}}
        job.record(SimpleNamespace(table=lambda name: Stored(written)), {**CONTRACT, "instruments": [NIKKEI]}, utc(8, 0), lambda symbol: data)
        return [row["session_date"] for row in written]

    assert record([400.0, 404.0, 408.0]) == ["2026-11-30"]  # nothing restated: only the recent days
    assert record([100.0, 101.0, 102.0]) == ["2026-11-02", "2026-11-20", "2026-11-30"]


def test_the_contract_is_complete() -> None:
    symbols = [i["symbol"] for i in CONTRACT["instruments"]]
    assert len(symbols) == len(set(symbols))
    for instrument in CONTRACT["instruments"]:
        assert instrument["exchange"] is None or instrument["exchange"] in CONTRACT["markets"], instrument
        round_the_clock = instrument["kind"] in {"future", "fx", "commodity", "crypto"}
        assert (instrument["exchange"] is None) == round_the_clock, instrument
