"""The daily indicator read: the facts code makes from the summary, the guard that holds each sentence to
the facts it cites, and the job that stores one read a day (workers/indicators/read_guard.py,
indicator_read.py)."""

from __future__ import annotations

import json
from datetime import datetime, timezone

import pytest

from workers.indicators import indicator_read as job
from workers.indicators.read_guard import (
    MAX_SENTENCES,
    NameBook,
    Sentence,
    closing_line,
    needed_for_a_read,
    facts_from_summary,
    keep,
    no_read_line,
    reason_to_drop,
)
from workers.indicators.registry import load_registry
from workers.stock_scanner.open_model import Completion, parse_chain

REGISTRY = load_registry()
BOOK = NameBook(REGISTRY)
FRIDAY_RUN = datetime(2026, 12, 11, 21, 15, tzinfo=timezone.utc)


def block(**over):
    base = {"charts": 0, "current": 0, "weekly_trend": {"up": 0, "flat": 0, "down": 0}, "above_200d": 0, "below_200d": 0,
            "new_52w_high": [], "new_52w_low": [], "weekly_trend_turned_up_this_week": [],
            "weekly_trend_turned_down_this_week": [], "biggest_20_session_moves": [], "diverging": []}
    return {**base, **over}


def summary(current: int = 97) -> dict:
    return {
        "as_of": "2026-12-11",
        "charts": 100,
        "current": current,
        "enough_for_a_read": current >= 90,
        "not_current": [],
        "classes": {
            "shares": block(charts=30, current=30, weekly_trend={"up": 9, "flat": 4, "down": 17}, above_200d=12,
                            below_200d=18, weekly_trend_turned_down_this_week=["Russell 2000", "US transports"]),
            "commodities": block(charts=18, current=18, weekly_trend={"up": 3, "flat": 1, "down": 14},
                                 new_52w_low=["Iron ore 62% (SGX)"], biggest_20_session_moves=[["Copper", -6.2], ["Gold", 4.1]],
                                 diverging=["Copper against AUD/USD"]),
            "bonds_rates": block(charts=13, current=13, by_chart={
                "US 10 year yield": {"weekly_trend": "down", "vs_200d": "below", "extreme": None},
                "RBA cash rate target": {"weekly_trend": "flat", "vs_200d": "below", "extreme": None},
            }),
        },
        "breadth": {"US list: share above 200 day average": 48.5},
        "funds": {"us": block(charts=44, current=44, weekly_trend={"up": 20, "flat": 4, "down": 20})},
        "quotable_today": [{"chart": "Long Treasuries ETF", "event": "crossed_above_50d", "n": 80, "right": 52, "rate": 65,
                            "usual": 48, "verdict": "better_than_usual", "confirmed_by": ["US 10 year yield"], "not_confirmed_by": []}],
        "changes_today": 41,
        "charts_changed_today": 33,
        "held_as_roll": [],
    }


FACTS = facts_from_summary(summary(), REGISTRY, BOOK)
BY_ID = {fact.id: fact for fact in FACTS}


def fact_id(start: str) -> str:
    return next(fact.id for fact in FACTS if fact.text.startswith(start))


def check(text: str, *starts: str) -> str | None:
    return reason_to_drop(Sentence(text, tuple(fact_id(s) for s in starts)), BY_ID, BOOK)


SHARES_DOWN = "Shares: 17 of 30 current charts in a falling"
COPPER = "Copper: -6.2%"
GOLD = "Gold: +4.1%"
TEN_YEAR = "US 10 year yield: weekly trend"
TREASURIES = "Long Treasuries ETF:"


def test_the_facts_carry_their_own_names_numbers_and_directions():
    copper = BY_ID[fact_id(COPPER)]
    assert copper.text == "Copper: -6.2% over 20 sessions"
    assert copper.names == {"Commodities", "Copper"} and copper.numbers == {"6.2", "20"} and copper.dirs == {"down"}
    shares = BY_ID[fact_id(SHARES_DOWN)]
    assert shares.numbers == {"17", "30"} and shares.dirs == {"down"}
    # A name's own number is part of the name, not a figure: the 10 in "US 10 year yield" is not quotable.
    assert BY_ID[fact_id(TEN_YEAR)].numbers == {"200"}
    treasuries = BY_ID[fact_id(TREASURIES)].figures
    assert treasuries.pairs == {("52", "80")} and treasuries.percents == {"65", "48"} and treasuries.plain == {"50", "20"}


def test_a_sentence_true_to_the_facts_it_cites_is_kept():
    assert check("Shares: 17 of 30 charts were in a falling weekly trend.", SHARES_DOWN) is None
    assert check("Copper fell 6.2% over 20 sessions while gold rose 4.1%.", COPPER, GOLD) is None
    assert check("Copper fell 6.2 per cent over 20 sessions.", COPPER) is None
    assert check("Shares: 17 of the 30 charts were in a falling weekly trend.", SHARES_DOWN) is None
    assert check("Long Treasuries crossed above their 50 day average, with the US 10 year yield falling; after the same "
                 "change they moved the same way 52 of 80 times (65%), against 48% usually.", TREASURIES, TEN_YEAR) is None
    assert check("The RBA cash rate target sat below its 200 day average.", "RBA cash rate target:") is None
    assert check("100 of 100 charts were current, with 41 changes across 33 charts.", "97 of 100") == "number_not_in_facts"
    assert check("97 of 100 charts were current, with 41 changes across 33 charts.", "97 of 100") is None


@pytest.mark.parametrize("text,starts,why", [
    ("Shares: 18 of 30 charts were in a falling weekly trend.", (SHARES_DOWN,), "number_not_in_facts"),
    ("Copper fell 6.5% over 20 sessions.", (COPPER,), "number_not_in_facts"),
    # Each figure in its own role: a count's numbers swapped, a session count used as a percentage.
    ("Shares: 30 of 17 charts were in a falling weekly trend.", (SHARES_DOWN,), "number_not_in_facts"),
    ("Copper fell 20% over 6.2 sessions.", (COPPER,), "number_not_in_facts"),
    ("Long Treasuries crossed above their 50 day average; they moved the same way 48 of 80 times (65%).",
     (TREASURIES,), "number_not_in_facts"),
    ("Silver fell 6.2% over 20 sessions.", (COPPER,), "name_not_in_facts"),
    ("Copper rose 6.2% over 20 sessions.", (COPPER,), "direction_not_in_facts"),
    ("Gold fell 4.1% over 20 sessions.", (GOLD,), "direction_not_in_facts"),
    ("Shares: seventeen of 30 charts were in a falling weekly trend.", (SHARES_DOWN,), "number_as_a_word"),
    ("17 of 30 charts were in a falling weekly trend.", (SHARES_DOWN,), "names_nothing"),
    ("Copper fell 6.2% and will keep falling.", (COPPER,), "forecast_or_advice"),
    ("Copper fell 6.2%, a buying opportunity.", (COPPER,), "forecast_or_advice"),
    ("Shares turned bearish, with 17 of 30 falling.", (SHARES_DOWN,), "forecast_or_advice"),
    ("Copper fell 6.2%; expect more weakness next week.", (COPPER,), "forecast_or_advice"),
    ("Shares looked risk-off, 17 of 30 falling.", (SHARES_DOWN,), "forecast_or_advice"),
    ("Copper fell 6.2%, toward a target of 4.", (COPPER,), "forecast_or_advice"),
])
def test_a_sentence_that_strays_from_its_facts_is_dropped(text, starts, why):
    assert check(text, *starts) == why


def test_a_sentence_must_cite_facts_that_exist():
    assert reason_to_drop(Sentence("Copper fell 6.2% over 20 sessions.", ("F999",)), BY_ID, BOOK) == "unknown_fact"
    assert reason_to_drop(Sentence("Copper fell 6.2% over 20 sessions.", ()), BY_ID, BOOK) == "unknown_fact"


def test_everyday_words_are_not_read_as_chart_names():
    # Short forms of a name are names too, so they are checked: "iron ore" is "Iron ore 62% (SGX)".
    assert check("Iron ore fell to a new 52-week low.", "Commodities, a new 52-week low") is None
    assert check("Iron ore fell 6.2% over 20 sessions.", COPPER) == "name_not_in_facts"
    # MOVE is the bond volatility index; "a move of" is not it.
    assert check("Copper had a move of 6.2% lower over 20 sessions.", COPPER) is None


def test_keep_drops_repeats_and_stops_at_five():
    good = Sentence("Copper fell 6.2% over 20 sessions.", (fact_id(COPPER),))
    many = [good, good] + [Sentence(f"Shares: 17 of 30 charts were in a falling weekly trend{'.' * i}", (fact_id(SHARES_DOWN),))
                           for i in range(1, 8)]
    kept, dropped = keep(many, FACTS, BOOK)
    assert len(kept) == MAX_SENTENCES and dropped["duplicate"] == 1


# --- the job ---------------------------------------------------------------------------------------------

CHAIN = parse_chain("groq:writer-one,cloudflare:writer-two")
GOOD = {"sentences": [
    {"text": "Commodities led the falls, with 14 of 18 in a falling weekly trend and iron ore at a new 52-week low.",
     "facts": [fact_id("Commodities: 14 of 18"), fact_id("Commodities, a new 52-week low")]},
    {"text": "Copper fell 6.2% over 20 sessions.", "facts": [fact_id(COPPER)]},
]}
STRAYS = {"sentences": [
    {"text": "Copper will keep falling.", "facts": [fact_id(COPPER)]},
    {"text": "Shares: 25 of 30 were falling.", "facts": [fact_id(SHARES_DOWN)]},
]}


def answers(*payloads):
    calls = []

    def ask(target, **call):
        calls.append(target.spec)
        payload = payloads[len(calls) - 1]
        text = None if payload is None else json.dumps(payload)
        return Completion(text=text, target=target, reason="ok" if text else "rate_limit")

    return ask, calls


def test_a_read_is_code_last_line_after_checked_sentences():
    ask, calls = answers(GOOD)
    text, model, dropped = job.write(summary(), REGISTRY, CHAIN, ask)
    body, last = text.split("\n")
    assert body.startswith("Commodities led the falls") and body.endswith("Copper fell 6.2% over 20 sessions.")
    assert last == closing_line(summary()) and last.startswith("From 97 of 100 charts at the Fri 11 Dec close.")
    assert model == "writer-one (Groq)" and calls == ["groq:writer-one"] and dropped == {}


def test_a_read_that_fails_the_checks_goes_to_the_next_model():
    ask, calls = answers(STRAYS, GOOD)
    text, model, dropped = job.write(summary(), REGISTRY, CHAIN, ask)
    assert model == "writer-two (Cloudflare)" and calls == ["groq:writer-one", "cloudflare:writer-two"]
    assert dropped == {"forecast_or_advice": 1, "number_not_in_facts": 1}
    assert "will" not in text


def test_when_no_model_passes_code_says_there_is_no_read():
    ask, _ = answers(STRAYS, None)
    text, model, dropped = job.write(summary(), REGISTRY, CHAIN, ask)
    assert model is None and text == no_read_line(summary(), "failed_checks")
    assert text == "No read today: the written read for the Fri 11 Dec close did not pass Lyra's checks."
    assert dropped["model_rate_limit"] == 1


def test_under_90_current_charts_no_model_is_asked():
    def ask(*_, **__):
        raise AssertionError("a model was asked")

    text, model, _ = job.write(summary(current=84), REGISTRY, CHAIN, ask)
    assert model is None
    assert text == "No read today: 84 of 100 charts were current at the Fri 11 Dec close, and a read needs 90."


def test_a_source_that_could_not_be_read_is_named_in_the_read_and_on_a_day_without_one():
    down = [{"source": "European Central Bank", "charts": 20, "set_aside": True}, {"source": "Norges Bank", "charts": 1, "set_aside": False}]
    day = {**summary(), "charts": 200, "current": 177, "needed": 162, "sources_down": down}
    assert closing_line(day).startswith(
        "From 177 of 200 charts at the Fri 11 Dec close. Could not be read: European Central Bank (20 charts), Norges Bank (1 chart). A record")
    assert no_read_line({**day, "current": 161}, "too_few_current") == (
        "No read today: 161 of 200 charts were current at the Fri 11 Dec close, and a read needs 162. "
        "Could not be read: European Central Bank (20 charts), Norges Bank (1 chart).")
    assert "Could not be read" not in closing_line({**day, "sources_down": []})


def test_the_charts_a_read_needs_grow_with_the_charts():
    assert [needed_for_a_read(charts) for charts in (7, 100, 200, 201)] == [90, 90, 180, 181]


class Table:
    def __init__(self, db, name):
        self.db, self.name, self.op, self.payload, self.filters = db, name, "select", None, []

    def select(self, *_):
        return self

    def eq(self, column, value):
        self.filters.append((column, value))
        return self

    def limit(self, *_):
        return self

    def update(self, payload):
        self.op, self.payload = "update", payload
        return self

    def execute(self):
        self.db.calls.append((self.name, self.op, self.payload, list(self.filters)))
        if self.op == "select":
            rows = [r for r in self.db.rows if all(r.get(c) == v for c, v in self.filters)]
            return type("R", (), {"data": rows})()
        return type("R", (), {"data": []})()


class Client:
    def __init__(self, rows):
        self.rows, self.calls = rows, []

    def table(self, name):
        return Table(self, name)


def test_the_run_stores_one_read_on_the_day_summary_and_never_twice():
    client = Client([{"as_of": "2026-12-11", "summary": summary(), "read_at": None}])
    ask, _ = answers(GOOD)
    assert job.run(client, CHAIN, FRIDAY_RUN, ask=ask) == "read"
    update = next(call for call in client.calls if call[1] == "update")
    assert update[3] == [("as_of", "2026-12-11")]
    assert set(update[2]) == {"read_text", "read_model", "read_prompt_version", "read_at"}  # never the summary
    assert update[2]["read_model"] == "writer-one (Groq)" and update[2]["read_prompt_version"] == job.PROMPT_VERSION

    done = Client([{"as_of": "2026-12-11", "summary": summary(), "read_at": "2026-12-11T21:16:00+00:00"}])
    assert job.run(done, CHAIN, FRIDAY_RUN, ask=ask) == "already_read"
    assert [call for call in done.calls if call[1] == "update"] == []


def test_the_run_reads_only_the_day_it_should():
    # Yesterday's summary, left unread after a failed run, is not read a day late.
    client = Client([{"as_of": "2026-12-10", "summary": summary(), "read_at": None}])
    ask, calls = answers(GOOD)
    assert job.run(client, CHAIN, FRIDAY_RUN, ask=ask) == "no_summary_today"
    assert calls == [] and [call for call in client.calls if call[1] == "update"] == []


def test_a_day_without_enough_charts_stores_code_own_line():
    client = Client([{"as_of": "2026-12-11", "summary": summary(current=84), "read_at": None}])
    ask, calls = answers()
    assert job.run(client, CHAIN, FRIDAY_RUN, ask=ask) == "no_read_too_few_current"
    update = next(call for call in client.calls if call[1] == "update")
    assert update[2]["read_model"] is None and update[2]["read_text"].startswith("No read today: 84 of 100")
    assert calls == []
