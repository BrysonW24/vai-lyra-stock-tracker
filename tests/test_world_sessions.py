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


def test_the_contract_is_complete() -> None:
    symbols = [i["symbol"] for i in CONTRACT["instruments"]]
    assert len(symbols) == len(set(symbols))
    for instrument in CONTRACT["instruments"]:
        assert instrument["exchange"] is None or instrument["exchange"] in CONTRACT["markets"], instrument
        round_the_clock = instrument["kind"] in {"future", "fx", "commodity", "crypto"}
        assert (instrument["exchange"] is None) == round_the_clock, instrument


class Stored:
    """world_sessions with its rows, enough of the query builder for the job."""

    def __init__(self, closes: dict[str, float]) -> None:
        self.rows = {day: {"session_date": day, "close": close} for day, close in closes.items()}
        self.removed: list[str] = []
        self.deleting = False

    def __getattr__(self, name):
        return lambda *args, **kwargs: self

    def upsert(self, rows, **kwargs):
        self.rows.update({row["session_date"]: row for row in rows})
        return self

    def delete(self):
        self.deleting = True
        return self

    def in_(self, column, days):
        self.removed = days
        return self

    def execute(self):
        if self.deleting:
            for day in self.removed:
                self.rows.pop(day, None)
            self.deleting = False
        return SimpleNamespace(data=[self.rows[day] for day in sorted(self.rows, reverse=True)])


def run(table: Stored, fetch) -> tuple[int, list[str]]:
    contract = {**CONTRACT, "instruments": [NIKKEI]}
    return job.record(SimpleNamespace(table=lambda name: table), contract, utc(18, 0), fetch)


def days(*numbers: int) -> list[str]:
    return [date(2026, 12, n).isoformat() for n in numbers]


def test_a_split_rewrites_the_whole_stored_history_not_just_the_last_week() -> None:
    table = Stored(dict(zip(days(2, 3, 4, 7, 15, 16), [1000.0, 1010.0, 1005.0, 1020.0, 1030.0, 1040.0])))
    asked: list = []

    def fetch(symbol: str, since: date | None = None) -> dict:
        asked.append(since)
        # ten for one: every day is a tenth now, and the 4th is no longer listed
        wanted = [2, 3, 7, 15, 16, 17] if since is None else [1, 2, 3, 7, 15, 16, 17]
        return chart(wanted, [{1: 99.0, 2: 100.0, 3: 101.0, 7: 102.0, 15: 103.0, 16: 104.0, 17: 105.0}[d] for d in wanted])

    assert run(table, fetch)[1] == []
    assert asked == [None, date(2026, 11, 18)]
    assert sorted(table.rows) == days(2, 3, 7, 15, 16, 17)
    assert [table.rows[d]["close"] for d in days(2, 3, 7)] == [100.0, 101.0, 102.0]
    assert table.rows["2026-12-02"]["previous_close"] == 99.0


def test_an_ordinary_correction_rewrites_only_recent_days() -> None:
    table = Stored(dict(zip(days(2, 16), [100.0, 104.0])))
    written, _ = run(table, lambda symbol: chart([2, 16, 17], [100.5, 104.0, 105.0]))
    assert written == 2 and table.rows["2026-12-02"]["close"] == 100.0


def test_a_restated_name_whose_full_history_cannot_be_read_is_left_to_try_again() -> None:
    table = Stored(dict(zip(days(2, 16), [1000.0, 1040.0])))

    def fetch(symbol: str, since: date | None = None) -> dict:
        if since is not None:
            raise RuntimeError("429")
        return chart([2, 16, 17], [100.0, 104.0, 105.0])

    assert run(table, fetch) == (0, ["^N225"])
    assert table.rows["2026-12-02"]["close"] == 1000.0
