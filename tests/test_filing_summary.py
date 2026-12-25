"""Filing summaries: the guard, which filings are chosen, who judges, and what reaches the public log."""

import json
import logging
from datetime import date, datetime, timezone

import pytest

from workers.filing_summaries import filing_summary as fs
from workers.filing_summaries.guard import Line, fold, keep, numbers, parse_lines, reason_to_drop
from workers.stock_scanner.open_model import Completion, parse_chain

FILING = (
    "<html><head><style>p{}</style></head><body><p>Item 2.02 Results of Operations.</p>"
    "<p>Revenue for the quarter was $1,250.5 million, up 12% from the prior year.</p>"
    "<p>The Board approved a new share repurchase program of up to $500 million.</p>"
    "<p>The Company added two risk factors relating to export controls.</p>"
    + "<p>Other text about the business and its operations in many markets.</p>" * 10
    + "</body></html>"
)
TEXT = fs.filing_text(FILING.encode(), "8-K")
NOW = datetime(2026, 12, 18, 11, 50, tzinfo=timezone.utc)

GOOD = [
    {"text": "Quarterly revenue was $1,250.5 million, up 12%.", "quote": "Revenue for the quarter was $1,250.5 million, up 12% from the prior year."},
    {"text": "The board approved a buyback of up to $500 million.", "quote": "The Board approved a new share repurchase program of up to $500 million."},
    {"text": "Two risk factors on export controls were added.", "quote": "The Company added two risk factors relating to export controls."},
]


# ---- guard -------------------------------------------------------------------------------------


def test_fold_ignores_case_space_and_curly_quotes():
    assert fold("The  Company’s\n REVENUE") == "the company's revenue"


def test_numbers_treat_commas_as_the_same_figure():
    assert numbers("$1,250.5 million, 12%") == {"1250.5", "12"}


@pytest.mark.parametrize(
    ("line", "why"),
    [
        (Line("Revenue rose.", "Revenue for the quarter was much higher than ever before."), "quote_not_in_filing"),
        (Line("Revenue was $1,300 million.", GOOD[0]["quote"]), "number_not_in_quote"),
        (Line("Investors should buy on the buyback.", GOOD[1]["quote"]), "advice"),
        (Line("Revenue rose.", "short"), "quote_length"),
        (Line("", GOOD[0]["quote"]), "empty"),
        (Line("x" * 200, GOOD[0]["quote"]), "line_too_long"),
    ],
)
def test_guard_drops_lines_that_are_not_the_filing(line, why):
    assert reason_to_drop(line, fold(TEXT)) == why


def test_guard_keeps_true_lines_drops_duplicates_and_counts_reasons():
    lines = parse_lines({"lines": GOOD + [GOOD[0], {"text": "Shares will rise.", "quote": GOOD[1]["quote"]}]})
    kept, dropped = keep(lines, TEXT)
    assert [line.text for line in kept] == [g["text"] for g in GOOD]
    assert dropped == {"duplicate": 1, "advice": 1}


def test_parse_lines_rejects_anything_but_the_schema():
    assert parse_lines(None) == []
    assert parse_lines({"lines": "x"}) == []
    assert parse_lines({"lines": [{"text": 1, "quote": "q"}, {"text": "t", "quote": "q"}]}) == [Line("t", "q")]


# ---- which filings ------------------------------------------------------------------------------


def submissions(*rows):
    keys = ("form", "filingDate", "accessionNumber", "primaryDocument")
    return {"filings": {"recent": {k: [r[i] for r in rows] for i, k in enumerate(keys)}}}


def test_recent_filings_keeps_listed_forms_inside_the_window():
    subs = submissions(
        ("8-K", "2026-12-17", "0001-26-000001", "a.htm"),
        ("4", "2026-12-17", "0001-26-000002", "b.xml"),  # not a listed form
        ("10-Q", "2026-12-01", "0001-26-000003", "c.htm"),  # too old
    )
    got = fs.recent_filings("AMAT", 6951, subs, date(2026, 12, 11))
    assert [f.accession for f in got] == ["0001-26-000001"]
    assert got[0].url == "https://www.sec.gov/Archives/edgar/data/6951/000126000001/a.htm"


def test_choose_skips_stored_takes_newest_first_and_caps():
    filings = [fs.Filing("A", 1, "8-K", f"2026-12-{d:02d}", f"acc-{d}", "x.htm") for d in range(1, 20)]
    chosen = fs.choose(filings + [filings[-1]], stored={"acc-19"}, limit=12)
    assert len(chosen) == 12
    assert chosen[0].accession == "acc-18"
    assert "acc-19" not in {f.accession for f in chosen}


# ---- who judges ---------------------------------------------------------------------------------

TWO = parse_chain("groq:openai/gpt-oss-120b,cloudflare:@cf/google/gemma-4-26b-a4b-it")
ONE = parse_chain("groq:openai/gpt-oss-120b")


def test_judge_is_another_model_when_the_chain_has_two():
    judges, independent = fs.pick_judge(TWO, TWO[0])
    assert independent and judges == [TWO[1]]


def test_one_model_chain_judges_itself_and_says_so():
    judges, independent = fs.pick_judge(ONE, ONE[0])
    assert not independent and judges == [ONE[0]]


class Models:
    """Answers the writer with `lines` and the judge with `verdict`, recording who was asked."""

    def __init__(self, lines, verdict):
        self.lines, self.verdict, self.calls = lines, verdict, []

    def __call__(self, target, *, system, user, **_):
        judging = system == fs.JUDGE_SYSTEM
        self.calls.append(("judge" if judging else "writer", target.spec))
        answer = self.verdict if judging else {"lines": self.lines}
        return Completion(text=json.dumps(answer) if answer is not None else None, target=target, reason="ok" if answer is not None else "rate_limit")


FILING_ROW = fs.Filing("AMAT", 6951, "8-K", "2026-12-17", "0001-26-000001", "a.htm")


def test_summarise_stores_judged_lines_with_an_independent_judge():
    ask = Models(GOOD, {"supported": [True, False, True]})
    row, label = fs.summarise(FILING_ROW, FILING.encode(), TWO, ask, NOW)
    assert label == "stored"
    assert [x["text"] for x in row["lines"]] == [GOOD[0]["text"], GOOD[2]["text"]]
    assert row["writer_model"] == TWO[0].spec and row["judge_model"] == TWO[1].spec
    assert row["judge_independent"] is True
    assert ask.calls == [("writer", TWO[0].spec), ("judge", TWO[1].spec)]


def test_summarise_with_one_model_marks_the_judge_not_independent():
    row, label = fs.summarise(FILING_ROW, FILING.encode(), ONE, Models(GOOD, {"supported": [True, True, True]}), NOW)
    assert label == "stored" and row["judge_independent"] is False


@pytest.mark.parametrize(
    ("lines", "verdict", "label"),
    [
        (GOOD, {"supported": [True, False, False]}, "judge_too_few"),
        (GOOD, None, "judge_unavailable"),
        (GOOD, {"supported": [True]}, "judge_unavailable"),  # wrong length is no verdict
        ([GOOD[0], {"text": "Made up.", "quote": "Nothing like this appears in the filing at all."}], {"supported": [True]}, "guard_too_few"),
        ([], {"supported": []}, "writer_unavailable"),
    ],
)
def test_summarise_stores_nothing_when_checks_leave_too_little(lines, verdict, label):
    assert fs.summarise(FILING_ROW, FILING.encode(), TWO, Models(lines, verdict), NOW) == (None, label)


# ---- the run, the missing table, and the public log --------------------------------------------


class Query:
    def __init__(self, table):
        self.table = table

    def select(self, *_):
        return self

    def gte(self, *_):
        return self

    def limit(self, *_):
        return self

    def upsert(self, row, **_):
        self.table.written.append(row)
        return self

    def execute(self):
        if self.table.missing:
            raise type("APIError", (Exception,), {"code": "PGRST205"})()
        return type("R", (), {"data": self.table.rows})()


class Client:
    def __init__(self, rows=(), missing=False):
        self.rows, self.missing, self.written = list(rows), missing, []

    def table(self, name):
        assert name == "filing_summaries"
        return Query(self)


def sec(url):
    if url == fs.SEC_TICKERS:
        return json.dumps({"0": {"ticker": "AMAT", "cik_str": 6951}}).encode()
    if "submissions" in url:
        return json.dumps(submissions(("8-K", "2026-12-17", "0001-26-000001", "a.htm"))).encode()
    return FILING.encode()


def test_table_missing_is_a_clean_skip():
    assert fs.table_missing(Client(missing=True)) is True
    assert fs.table_missing(Client()) is False


def test_run_writes_a_row_and_logs_no_filing_text(caplog):
    client = Client()
    with caplog.at_level(logging.DEBUG):
        counts = fs.run(client, TWO, get=sec, ask=Models(GOOD, {"supported": [True, True, True]}), now=NOW, symbols=["AMAT"])
    assert counts["stored"] == 1 and len(client.written) == 1
    logged = " ".join(r.getMessage() for r in caplog.records).lower()
    for piece in ("revenue", "repurchase", "export controls", "buyback"):
        assert piece not in logged


def test_run_skips_a_filing_already_stored():
    client = Client(rows=[{"accession": "0001-26-000001"}])
    counts = fs.run(client, TWO, get=sec, ask=Models(GOOD, {"supported": [True, True, True]}), now=NOW, symbols=["AMAT"])
    assert counts["chosen"] == 0 and client.written == []


def test_the_component_is_open_only():
    entry = json.load(open("src/lib/ai/ai-components.json"))["components"]["filing_summary"]
    assert entry == {**entry, "runs": "worker", "mode": "open", "allows": ["open"]}


# ---- a refused filing is not asked about every night --------------------------------------------

THIN = [GOOD[0], {"text": "Made up.", "quote": "Nothing like this appears in the filing at all."}]


def night(refused, lines=THIN, verdict=None, client=None, get=sec):
    ask = Models(lines, verdict or {"supported": [True, True, True]})
    counts = fs.run(client or Client(), TWO, get=get, ask=ask, now=NOW, symbols=["AMAT"], refused=refused)
    return counts, len(ask.calls)


def test_a_filing_refused_on_two_nights_is_left_alone_and_counted():
    refused = {}
    assert night(refused)[0]["guard_too_few"] == 1 and night(refused)[0]["guard_too_few"] == 1
    counts, asked = night(refused, GOOD)
    assert asked == 0 and counts["chosen"] == 0 and counts["skipped_refused"] == 1


def test_the_second_night_can_still_store_it():
    refused, client = {}, Client()
    night(refused)
    assert night(refused, GOOD, client=client)[0]["stored"] == 1 and len(client.written) == 1


@pytest.mark.parametrize("lines", [[], GOOD])
def test_a_night_without_a_model_answer_is_not_a_refusal(lines):
    refused = {}
    ask = Models(lines, None)
    fs.run(Client(), TWO, get=sec, ask=ask, now=NOW, symbols=["AMAT"], refused=refused)
    assert ask.calls and refused == {}


def test_a_stored_filing_is_counted_as_skipped():
    counts, asked = night({}, client=Client(rows=[{"accession": "0001-26-000001"}]))
    assert asked == 0 and counts["skipped_written"] == 1 and counts["skipped_refused"] == 0


def test_a_filing_past_the_window_leaves_the_record_only_when_every_company_was_read():
    refused = {"0001-26-000099": 2}
    night(refused)
    assert refused == {"0001-26-000001": 1}

    def down(url):
        if "submissions" in url:
            raise OSError("down")
        return sec(url)

    night(refused, get=down)
    assert refused == {"0001-26-000001": 1}


class Record:
    """The runs table, and the two calls a job makes to it."""

    def __init__(self, *payloads, broken=False):
        self.payloads, self.broken, self.client = list(payloads), broken, self

    def table(self, name):
        assert name == "stock_scanner_runs"
        return self

    def select(self, *_):
        return self

    eq = limit = select

    def order(self, *_, **__):
        return self

    def execute(self):
        if self.broken:
            raise OSError("down")
        return type("R", (), {"data": [{"payload": payload} for payload in self.payloads]})()

    def create_run(self, *_):
        if self.broken:
            raise OSError("down")
        return "run"

    def finish_run(self, _run, status, payload):
        self.payloads.insert(0, json.loads(json.dumps(payload)))


def test_one_night_hands_its_refusals_to_the_next():
    record = Record()
    fs.keep_record(record, "success", {"stored": 1}, {"0001-26-000001": 2})
    record.payloads.insert(0, None)  # a night that crashed kept nothing
    assert fs.refused_before(record) == {"0001-26-000001": 2}


def test_a_new_prompt_starts_the_count_again(monkeypatch):
    record = Record()
    fs.keep_record(record, "success", {}, {"0001-26-000001": 2})
    monkeypatch.setattr(fs, "PROMPT_VERSION", "filing-summary-next")
    assert fs.refused_before(record) == {}


def test_a_record_that_cannot_be_read_or_kept_never_stops_the_night():
    record = Record(broken=True)
    assert fs.refused_before(record) == {}
    fs.keep_record(record, "success", {}, {})
