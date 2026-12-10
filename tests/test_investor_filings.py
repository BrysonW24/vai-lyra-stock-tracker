import json

from workers.investor_filings.main import build_row, figi_symbols, info_table_xml, latest_13f, run
from workers.investor_filings.parse import aggregate, build_positions, parse_info_table, tidy_name

NS = 'xmlns="http://www.sec.gov/edgar/document/thirteenf/informationtable"'


def line(name, cusip, value, shares, unit="SH", put_call=None):
    pc = f"<putCall>{put_call}</putCall>" if put_call else ""
    return (f"<infoTable><nameOfIssuer>{name}</nameOfIssuer><titleOfClass>COM</titleOfClass><cusip>{cusip}</cusip>"
            f"<value>{value}</value><shrsOrPrnAmt><sshPrnamt>{shares}</sshPrnamt><sshPrnamtType>{unit}</sshPrnamtType></shrsOrPrnAmt>{pc}</infoTable>")


def table(*lines):
    return f'<?xml version="1.0"?><informationTable {NS}>{"".join(lines)}</informationTable>'


CURRENT = table(
    line("NVIDIA CORP", "67066G104", 4_000, 20),                      # a tiny share line
    line("NVIDIA CORP", "67066G104", 1_000_000, 5_000, put_call="Put"),  # the big one is puts
    line("BROADCOM INC", "11135F101", 600_000, 3_000),
    line("BROADCOM INC", "11135F101", 400_000, 2_000),                # same CUSIP, second group
    line("TESLA INC", "88160R101", 300_000, 1_000),
    line("SOME NOTE", "123456AB1", 900_000, 900_000, unit="PRN"),
)
PREVIOUS = table(
    line("BROADCOM INC", "11135F101", 400_000, 2_500),
    line("TESLA INC", "88160R101", 300_000, 1_000),
    line("INTEL CORP", "458140100", 100_000, 4_000),
)


def test_options_and_bonds_are_never_in_a_share_weight():
    book = aggregate(parse_info_table(CURRENT, "2026-09-30"))
    nvda = book["67066G104"]
    assert nvda["shares"] == 20 and nvda["value_usd"] == 4_000 and nvda["put_usd"] == 1_000_000
    built = build_positions(book, None)
    weights = {p["cusip"]: p["weight_pct"] for p in built["positions"]}
    assert built["shares_value_usd"] == 4_000 + 1_000_000 + 300_000  # shares only: NVDA 4k, AVGO 1.0M, TSLA 0.3M
    assert weights["67066G104"] < 0.4            # not 76%: the puts are beside it, not in it
    assert "123456AB1" not in weights            # the bond line is excluded
    put = next(o for o in built["options"] if o["cusip"] == "67066G104")
    assert put["kind"] == "put" and put["pct_of_shares_book"] > 70


def test_lines_for_one_cusip_are_summed_and_changes_come_from_the_quarter_before():
    cur = aggregate(parse_info_table(CURRENT, "2026-09-30"))
    prev = aggregate(parse_info_table(PREVIOUS, "2026-06-30"))
    built = build_positions(cur, prev)
    by = {p["cusip"]: p for p in built["positions"]}
    assert by["11135F101"]["shares"] == 5_000 and by["11135F101"]["action"] == "increase" and by["11135F101"]["prev_shares"] == 2_500
    assert by["88160R101"]["action"] == "hold"
    assert by["67066G104"]["action"] == "new"
    assert by["458140100"]["action"] == "exit"   # in last quarter's book, gone now


def test_with_no_earlier_filing_no_action_is_claimed():
    built = build_positions(aggregate(parse_info_table(CURRENT, "2026-09-30")), None)
    assert {p["action"] for p in built["positions"]} == {"unknown"}


def test_values_before_2023_are_in_thousands():
    book = aggregate(parse_info_table(table(line("OLD CO", "000000AA0", 5, 10)), "2022-12-31"))
    assert book["000000AA0"]["value_usd"] == 5_000


def test_names_are_tidied_and_the_newest_filing_of_each_of_the_two_newest_quarters_is_chosen():
    assert tidy_name("NVIDIA CORP") == "Nvidia"
    subs = {"filings": {"recent": {"form": ["13F-HR/A", "13F-HR", "10-K", "13F-HR"], "accessionNumber": ["a", "b", "c", "d"],
                                    "filingDate": ["2026-12-01", "2026-11-16", "2026-11-01", "2026-08-14"], "reportDate": ["2026-09-30", "2026-09-30", "", "2026-06-30"]}}}
    assert [f["accession"] for f in latest_13f(subs)] == ["a", "d"]  # the amendment replaces its quarter


def test_a_symbol_comes_from_openfigi_and_an_unlisted_cusip_stays_unlabelled():
    def post(jobs):
        return [{"data": [{"ticker": "NVDA", "securityType": "Common Stock"}]}, {"warning": "No identifier found."}][: len(jobs)]
    assert figi_symbols(["67066G104", "999999999"], post) == {"67066G104": "NVDA"}


class Client:
    def __init__(self, stored=()):
        self.stored, self.written = list(stored), []

    def table(self, name):
        self.name = name
        return self

    def select(self, *_):
        return self

    def limit(self, *_):
        return self

    def execute(self):
        return type("R", (), {"data": self.stored})()

    def upsert(self, row, on_conflict=None):
        self.written.append(row)
        return self


def fake_get(url, timeout=60):
    if "submissions" in url:
        return json.dumps({"filings": {"recent": {"form": ["13F-HR", "13F-HR"], "accessionNumber": ["0000000001-26-000002", "0000000001-26-000001"],
                                                  "filingDate": ["2026-11-16", "2026-08-14"], "reportDate": ["2026-09-30", "2026-06-30"]}}}).encode()
    if url.endswith("index.json"):
        return json.dumps({"directory": {"item": [{"name": "primary_doc.xml", "size": "5000"}, {"name": "table.xml", "size": "9000"}]}}).encode()
    return (CURRENT if "000000000126000002" in url else PREVIOUS).encode()


def test_a_new_filing_is_stored_with_its_real_dates_and_a_stored_quarter_is_not_read_again(monkeypatch):
    monkeypatch.setattr("workers.investor_filings.main.roster", lambda: [{"id": "m1", "cik": 1}])
    post = lambda jobs: [{"data": [{"ticker": "T", "securityType": "Common Stock"}]} for _ in jobs]
    monkeypatch.setattr("workers.investor_filings.main.figi_symbols", lambda c, p=None: {x: "T" for x in c})
    client = Client()
    assert run(client, fake_get, post)["written"] == 1
    row = client.written[0]
    assert (row["filing_date"], row["period_end"], row["form"]) == ("2026-11-16", "2026-09-30", "13F-HR")
    again = Client(stored=[{"manager_id": "m1", "period_end": "2026-09-30", "accession": row["accession"], "positions": []}])
    counts = run(again, fake_get, post)
    assert counts["written"] == 0 and counts["current"] == 1


def test_an_amended_quarter_is_read_again_when_its_accession_changed(monkeypatch):
    monkeypatch.setattr("workers.investor_filings.main.roster", lambda: [{"id": "m1", "cik": 1}])
    monkeypatch.setattr("workers.investor_filings.main.figi_symbols", lambda c, p=None: {x: "T" for x in c})
    again = Client(stored=[{"manager_id": "m1", "period_end": "2026-09-30", "accession": "an-older-accession", "positions": []}])
    assert run(again, fake_get, None)["written"] == 1
