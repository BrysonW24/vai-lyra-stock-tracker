"""Market events: thresholds, the three-region chip story, and words that never advise."""

import re
from datetime import date
from types import SimpleNamespace

from workers.market_events import main as job
from workers.market_events.detect import describe, detect_day, load_contract, symbols_read, theme_tickers, thread
from workers.market_events.read import load_events, touching
from workers.world_sessions.sessions import load_contract as world_contract

CONTRACT = load_contract()
ASIA = ["2330.TW", "005930.KS", "000660.KS", "8035.T", "6857.T"]
EUROPE = ["ASML.AS", "ASM.AS", "BESI.AS", "IFX.DE", "STMPA.PA"]


def row(symbol: str, change: float | None, day: str = "2026-12-07") -> dict:
    return {"symbol": symbol, "session_date": day, "close": 100.0, "previous_close": 105.0, "change": change, "unit": "percent", "source": "bar", "read_at": "x"}


def rows(day: str = "2026-12-07", **moves: float) -> dict:
    return {symbol: row(symbol, change, day) for symbol, change in moves.items()}


def fallen(names: list[str], change: float, day: str = "2026-12-07") -> dict:
    return {name: row(name, change, day) for name in names}


def test_every_symbol_it_reads_is_one_the_world_job_records() -> None:
    assert set(symbols_read(CONTRACT)) <= {i["symbol"] for i in world_contract()["instruments"]}


def test_a_chip_fall_names_the_chip_shares_a_reader_might_hold() -> None:
    chips = theme_tickers(CONTRACT["themes"][0])
    assert {"NVDA", "TSM", "ASML", "AMD", "2330.TW"} <= set(chips)
    assert "MSFT" not in chips


def test_a_move_under_the_line_or_too_few_names_is_no_event() -> None:
    assert detect_day(CONTRACT, "2026-12-07", fallen(ASIA, -3.9)) == []
    assert detect_day(CONTRACT, "2026-12-07", fallen(ASIA[:2], -9.0)) == []
    assert detect_day(CONTRACT, "2026-12-07", {s: row(s, None) for s in ASIA}) == []


def test_an_index_carries_the_theme_only_when_the_theme_moved_with_it() -> None:
    [alone] = detect_day(CONTRACT, "2026-12-07", {"^N225": row("^N225", -3.2)})
    assert (alone["themes"], alone["tickers"]) == ([], [])
    theme, index = detect_day(CONTRACT, "2026-12-07", {**fallen(ASIA, -5.0), "^N225": row("^N225", -3.2)})
    assert theme["kind"] == "theme_move" and index["themes"] == ["semiconductors"] and "NVDA" in index["tickers"]


def test_asia_europe_and_the_us_on_one_date_are_day_one_and_the_next_fall_is_day_two() -> None:
    monday = detect_day(CONTRACT, "2026-12-07", {**fallen(ASIA, -5.0), **fallen(EUROPE, -4.5), "^SOX": row("^SOX", -6.0)})
    first = thread(CONTRACT, monday, [])
    assert [(e["region"], e["thread_day"]) for e in first] == [("asia", 1), ("europe", 1), ("us", 1)]
    assert first[1]["previous_event_id"] == first[0]["id"]
    tuesday = thread(CONTRACT, detect_day(CONTRACT, "2026-12-08", fallen(ASIA, -4.1, "2026-12-08")), first)
    assert (tuesday[0]["thread_day"], tuesday[0]["previous_event_id"]) == (2, first[2]["id"])
    # A rise is its own thread, and three quiet weekdays close one.
    assert thread(CONTRACT, detect_day(CONTRACT, "2026-12-08", fallen(ASIA, 5.0)), first)[0]["thread_day"] == 1
    assert thread(CONTRACT, detect_day(CONTRACT, "2026-12-11", fallen(ASIA, -5.0)), first)[0]["thread_day"] == 1


def test_a_re_run_gives_the_same_rows() -> None:
    day = fallen(ASIA, -5.0)
    first = thread(CONTRACT, detect_day(CONTRACT, "2026-12-07", day), [])
    again = thread(CONTRACT, detect_day(CONTRACT, "2026-12-07", day), first)
    assert again == first


def test_the_words_say_what_happened_and_whose_never_what_to_do() -> None:
    [theme] = thread(CONTRACT, detect_day(CONTRACT, "2026-12-07", fallen(ASIA, -5.0)), [])
    text = describe(CONTRACT, theme, {"NVDA", "TSM", "CBA.AX"})
    assert text == "Chip shares in Asia fell on Monday 7 December: the middle move of 5 names was 5.0%. On your list: NVDA, TSM."
    [us, index] = thread(CONTRACT, detect_day(CONTRACT, "2026-12-07", {"^SOX": row("^SOX", 4.4), "^GSPC": row("^GSPC", 2.1)}), [])
    said = [text, describe(CONTRACT, us), describe(CONTRACT, index)]
    assert said[1] == "The US chip index rose 4.4% on Monday 7 December."
    assert not any(re.search(r"\b(buy|sell|should|because)\b", line, re.I) for line in said)
    assert touching([theme], {"CBA.AX"}) == [] and touching([theme], {"TSM"}) == [theme]


class Client:
    def __init__(self, sessions: list, missing: bool = False) -> None:
        self.sessions, self.missing, self.written, self.name = sessions, missing, [], ""

    def table(self, name):
        self.name = name
        return self

    def __getattr__(self, name):
        return lambda *args, **kwargs: self

    def upsert(self, event, **kwargs):
        self.written.append(event)
        return self

    def execute(self):
        if self.name == "market_events" and self.missing:
            error = RuntimeError("no table")
            error.code = "PGRST205"
            raise error
        return SimpleNamespace(data=self.sessions if self.name == "world_sessions" else [])


def test_the_job_writes_events_and_names_what_it_could_not_read() -> None:
    client = Client(list(fallen(ASIA, -5.0).values()))
    written, unread = job.record(client, CONTRACT, date(2026, 12, 7))
    assert written == 1 and client.written[0]["subject"] == "theme:semiconductors:asia"
    assert "^SOX" in unread and "2330.TW" not in unread


def test_it_is_off_by_default_and_harmless_without_the_table(monkeypatch) -> None:
    monkeypatch.delenv("MARKET_EVENTS_ENABLED", raising=False)
    monkeypatch.setattr(job, "SupabaseRepository", lambda _s: (_ for _ in ()).throw(AssertionError("reached the database")))
    job.main()
    client = Client([], missing=True)
    assert job.table_missing(client) and load_events(client, date(2026, 12, 1)) == [] and client.written == []
