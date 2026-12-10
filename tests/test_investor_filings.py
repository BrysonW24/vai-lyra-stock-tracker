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
    monkeypatch.setattr("workers.investor_filings.main.figi_symbols", lambda c, p=None, classes=None: {x: "T" for x in c})
    client = Client()
    assert run(client, fake_get, post)["written"] == 1
    row = client.written[0]
    assert (row["filing_date"], row["period_end"], row["form"]) == ("2026-11-16", "2026-09-30", "13F-HR")
    again = Client(stored=[{"manager_id": "m1", "period_end": "2026-09-30", "accession": row["accession"], "positions": []}])
    counts = run(again, fake_get, post)
    assert counts["written"] == 0 and counts["current"] == 1


def test_an_amended_quarter_is_read_again_when_its_accession_changed(monkeypatch):
    monkeypatch.setattr("workers.investor_filings.main.roster", lambda: [{"id": "m1", "cik": 1}])
    monkeypatch.setattr("workers.investor_filings.main.figi_symbols", lambda c, p=None, classes=None: {x: "T" for x in c})
    again = Client(stored=[{"manager_id": "m1", "period_end": "2026-09-30", "accession": "an-older-accession", "positions": []}])
    assert run(again, fake_get, None)["written"] == 1


def _table(rows):
    body = "".join(
        f"<infoTable><nameOfIssuer>{n}</nameOfIssuer><cusip>{c}</cusip><value>{v}</value>"
        f"<shrsOrPrnAmt><sshPrnamt>{s}</sshPrnamt><sshPrnamtType>SH</sshPrnamtType></shrsOrPrnAmt></infoTable>"
        for n, c, v, s in rows
    )
    return f'<informationTable xmlns="http://www.sec.gov/edgar/document/thirteenf/informationtable">{body}</informationTable>'


def test_a_filing_in_thousands_is_rescaled_to_dollars():
    from workers.investor_filings.parse import parse_info_table

    # Duquesne Family Office, 30 Sep 2026, accession 0001536411-26-000011: values are in thousands.
    xml = _table([("Amazon Com Inc", "023135106", 192493, 772600), ("Agnico Eagle Mines Ltd", "008474108", 42345, 231050), ("Applovin Corp", "03831W108", 31790, 109460)])
    lines = parse_info_table(xml, "2026-09-30")
    assert round(lines[0]["value_usd"] / lines[0]["shares"]) == 249  # $249 a share, not 25 cents
    assert lines[0]["value_usd"] == 192_493_000


def test_a_filing_in_dollars_is_left_alone():
    from workers.investor_filings.parse import parse_info_table

    xml = _table([("Apple Inc", "037833100", 75_900_000_000, 227_900_000), ("Coca Cola Co", "191216100", 28_000_000_000, 400_000_000)])
    assert parse_info_table(xml, "2026-09-30")[0]["value_usd"] == 75_900_000_000


def test_a_foreign_issuer_openfigi_misses_gets_its_ticker_from_the_sec_list_by_exact_name():
    import json
    from workers.investor_filings.main import name_symbols, _name_key

    sec = {"0": {"ticker": "IREN", "title": "IREN Ltd"}, "1": {"ticker": "STX", "title": "Seagate Technology Holdings plc"},
           "2": {"ticker": "DUP1", "title": "Same Name Inc"}, "3": {"ticker": "DUP2", "title": "Same Name Corp"}}
    by_name = name_symbols(lambda url: json.dumps(sec).encode())
    assert by_name[_name_key("IREN LIMITED")] == "IREN" and by_name[_name_key("SEAGATE TECHNOLOGY HOLDINGS PLC")] == "STX"
    assert _name_key("Same Name Inc") not in by_name  # two filers with one name: never guessed
    assert name_symbols(lambda url: (_ for _ in ()).throw(OSError("down"))) == {}


FIX = __import__("pathlib").Path(__file__).parent / "fixtures"


def test_duquesne_whole_filing_is_rescaled_and_its_total_matches_the_filing_cover():
    from workers.investor_filings.parse import aggregate, parse_info_table

    lines = parse_info_table((FIX / "duquesne_13f_2026q3.xml").read_text(), "2026-09-30")
    book = aggregate(lines)
    total = sum(r["value_usd"] for r in book.values())
    assert total == 4_148_873_000  # shares-only total in dollars; the cover's tableValueTotal 4,470,866 (thousands) includes options
    natera = next(r for r in book.values() if r["name"].startswith("Natera"))
    assert round(natera["value_usd"] / total * 100, 1) == 31.5


def test_a_name_sold_down_to_options_is_options_only_not_exit():
    from workers.investor_filings.parse import aggregate, build_positions, parse_info_table

    cur = aggregate(parse_info_table((FIX / "situational_13f_2026q3.xml").read_text(), "2026-09-30"))
    prev = aggregate(parse_info_table((FIX / "situational_13f_2026q2.xml").read_text(), "2026-06-30"))
    out = build_positions(cur, prev)["positions"]
    gone = {p["name"].upper(): p["action"] for p in out if p["shares"] == 0}
    assert gone, "the fixture must contain names that left the shares book"
    sandisk = [a for n, a in gone.items() if n.startswith("SANDISK")]
    bloom = [a for n, a in gone.items() if n.startswith("BLOOM")]
    assert sandisk == ["options_only"] and bloom == ["options_only"]
    assert all(a != "exit" for n, a in gone.items() if n.startswith(("SANDISK", "BLOOM")))


def test_name_key_keeps_holdings_and_group_significant_but_ignores_legal_form_and_the_forms_abbreviations():
    from workers.investor_filings.main import _name_key

    assert _name_key("Acme Holdings Inc") != _name_key("Acme Group Inc")
    assert _name_key("IREN LIMITED") == _name_key("IREN Ltd") == "IREN"
    assert _name_key("Seagate Technology Hldngs Pl") == _name_key("Seagate Technology Holdings plc")
    assert _name_key("NEBIUS GROUP N.V.") == _name_key("Nebius Group N.V.")


def test_stmicroelectronics_a_ny_registered_share_is_its_ticker_via_openfigi():
    # OpenFIGI answers STM for CUSIP 861012102 with securityType "NY Reg Shrs", which was not accepted.
    def post(jobs):
        return [{"data": [{"ticker": "STM", "exchCode": "US", "securityType": "NY Reg Shrs"}]}][: len(jobs)]
    assert figi_symbols(["861012102"], post) == {"861012102": "STM"}


def test_one_issuer_with_several_lines_in_the_sec_list_is_one_company_but_two_companies_stay_dropped():
    import json
    from workers.investor_filings.main import name_symbols, _name_key

    # Real shapes of the SEC list: common + a foreign ordinary / warrant / preferred under one CIK.
    sec = {
        "0": {"cik_str": 932787, "ticker": "STM", "title": "STMicroelectronics N.V."},
        "1": {"cik_str": 1109354, "ticker": "BRKR", "title": "BRUKER CORP"},
        "2": {"cik_str": 1936258, "ticker": "NAMS", "title": "NewAmsterdam Pharma Co N.V."},
        "3": {"cik_str": 932787, "ticker": "STMEF", "title": "STMicroelectronics N.V."},
        "4": {"cik_str": 1109354, "ticker": "BRKRP", "title": "BRUKER CORP"},
        "5": {"cik_str": 1936258, "ticker": "NAMSW", "title": "NewAmsterdam Pharma Co N.V."},
        "6": {"cik_str": 1, "ticker": "DUP1", "title": "Same Name Inc"},
        "7": {"cik_str": 2, "ticker": "DUP2", "title": "Same Name Corp"},
    }
    by_name = name_symbols(lambda url: json.dumps(sec).encode())
    assert by_name[_name_key("STMicroelectronics N V")] == "STM"  # the 13F spells the legal form "N V"
    assert by_name[_name_key("Stmicroelectronics")] == "STM"
    assert by_name[_name_key("NewAmsterdam Pharma Company")] == "NAMS"  # "Company" is the SEC's "Co"
    assert by_name[_name_key("BRUKER CORP")] == "BRKR"  # not BRKRP, the preferred line
    assert _name_key("Same Name Inc") not in by_name  # two different filers with one name: never guessed


def test_a_cusip_that_is_not_the_common_share_keeps_the_issuer_ticker_but_is_marked_with_its_class():
    # 116794207 is not Bruker's common CUSIP (116794108): OpenFIGI knows it only as a bond (checked live).
    from workers.investor_filings.main import describe_class

    bond = {"ticker": "BRKR 6.375 09/01/28", "exchCode": "NASDAQ/NGS", "securityType": "PUBLIC", "name": "BRUKER CORP"}
    classes: dict[str, str] = {}
    assert figi_symbols(["116794207"], lambda jobs: [{"data": [bond]} for _ in jobs], classes) == {}
    assert classes == {"116794207": "a bond or note"}
    assert describe_class({"ticker": "XYZ-P", "securityType": "Preference"}) == "Preference"

    manager = {"id": "scion", "cik": 1649339}
    filing = {"accession": "0000000001-26-000002", "form": "13F-HR", "filing_date": "2026-11-16", "period_end": "2026-09-30"}
    xml = table(line("BRUKER CORP", "116794207", 1_000_000, 10_000), line("APPLE INC", "037833100", 5_000_000, 20_000))
    by_name = {"BRUKER": "BRKR"}

    def post(jobs):
        return [{"data": [bond]} if j["idValue"] == "116794207" else {"data": [{"ticker": "AAPL", "exchCode": "US", "securityType": "Common Stock"}]} for j in jobs]

    row = build_row(manager, filing, xml, None, {}, post, by_name)
    brkr = next(p for p in row["positions"] if p["cusip"] == "116794207")
    assert brkr["symbol"] == "BRKR" and brkr["symbol_via"] == "name" and brkr["share_class"] == "a bond or note"
    assert "share_class" not in next(p for p in row["positions"] if p["cusip"] == "037833100")
