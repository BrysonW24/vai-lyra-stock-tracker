"""The hand-started company measure: who a filing titles chief executive, and when two sources agree."""
from datetime import date

from workers.company_measure.main import (
    chief_executives,
    figure_facts,
    insider_index,
    is_chief_executive,
    measure_company,
    recent_quarters,
    names_agree,
    officers,
    own_ticker_state,
    submission_facts,
    summarise,
    ticker_claims,
    usable_reading,
    wikidata_person,
)

TODAY = date(2026, 12, 24)


def form(name: str, number: str, title: str, officer: str = "1") -> str:
    return (
        "<ownershipDocument><reportingOwner><reportingOwnerId>"
        f"<rptOwnerCik>{number}</rptOwnerCik><rptOwnerName>{name}</rptOwnerName></reportingOwnerId>"
        f"<reportingOwnerRelationship><isOfficer>{officer}</isOfficer><officerTitle>{title}</officerTitle>"
        "</reportingOwnerRelationship></reportingOwner></ownershipDocument>"
    )


def test_a_title_names_the_chief_executive_only_when_it_is_the_top_job():
    assert is_chief_executive("President and CEO")
    assert is_chief_executive("Chief Executive Officer")
    assert not is_chief_executive("Chief Financial Officer")
    assert not is_chief_executive("Former Chief Executive Officer")
    assert not is_chief_executive("CEO, Cloud Division")
    assert not is_chief_executive("")


def test_a_director_who_is_not_an_officer_is_not_read_as_one():
    assert officers(form("Doe Jane", "0001", "Chief Executive Officer", officer="0")) == []
    assert officers("<not xml") == []
    assert officers(form("Su Lisa T", "0001548760", "President and CEO")) == [
        {"cik": "1548760", "name": "Su Lisa T", "title": "President and CEO"},
    ]


def test_the_newest_filing_decides_who_is_chief_executive_and_a_predecessor_is_still_listed():
    old = ("2025-01-10", officers(form("Old Pat", "11", "Chief Executive Officer")))
    new = ("2026-11-02", officers(form("New Sam Q", "22", "CEO and President")))
    other = ("2026-12-01", officers(form("Cash Kim", "33", "Chief Financial Officer")))
    found = chief_executives([old, other, new])
    assert [person["name"] for person in found] == ["New Sam Q", "Old Pat"]
    assert found[0]["filed"] == "2026-11-02"


def test_names_agree_on_family_name_and_an_initial_not_on_a_family_name_alone():
    assert names_agree("Su Lisa T", "Lisa Su")
    assert names_agree("HUANG JEN HSUN", "Jen-Hsun Huang")
    assert not names_agree("Smith John", "Adam Smith")
    assert not names_agree("Claure Raul Marcelo", "Tomer Weingarten")
    assert not names_agree("Smith", "John Smith")


def test_wikidata_gives_a_person_only_for_one_company_with_one_chief_executive():
    one = [{"company": "Q1", "name": "Lisa Su", "photo": True, "linkedin": False}]
    assert wikidata_person(one)["name"] == "Lisa Su"
    assert wikidata_person(one + [{"company": "Q2", "name": "Someone Else", "photo": False, "linkedin": False}]) is None
    assert wikidata_person(one + [{"company": "Q1", "name": "Second Boss", "photo": False, "linkedin": False}]) is None
    assert wikidata_person([{"company": "Q1", "name": None, "photo": False, "linkedin": False}]) is None
    assert wikidata_person(None) is None


SUBMISSIONS = {
    "sic": "3674",
    "addresses": {"business": {"city": "SANTA CLARA", "stateOrCountry": "CA"}},
    "filings": {"recent": {
        "form": ["4", "8-K", "3", "4", "10-K", "424B5", "8-K"],
        "filingDate": ["2026-12-01", "2026-11-20", "2026-06-01", "2024-01-05", "2026-02-01", "2026-03-03", "2025-01-01"],
        "accessionNumber": ["a-1", "a-2", "a-3", "a-4", "a-5", "a-6", "a-7"],
        "primaryDocument": ["xslF345X05/f4.xml", "k.htm", "f3.xml", "old.xml", "k10.htm", "p.htm", "k.htm"],
        "items": ["", "1.01,9.01", "", "", "", "", "2.01"],
    }},
}


def test_only_insider_filings_inside_two_years_are_read_newest_first():
    assert [row["accession"] for row in insider_index(SUBMISSIONS, TODAY)] == ["a-1", "a-3"]


def test_submission_facts_count_this_years_announcements_and_offerings():
    facts = submission_facts(SUBMISSIONS, TODAY)
    assert facts["sic"] == "3674" and facts["city"] == "SANTA CLARA" and facts["annual_form"] == "10-K"
    assert facts["item_codes"] == {"1.01": 1, "9.01": 1}
    assert facts["raising_forms"] == 1


def quarter(start: str, end: str, filed: str, value: float) -> dict:
    return {"start": start, "end": end, "filed": filed, "val": value, "form": "10-Q", "fp": "Q3"}


def test_a_quarter_counts_only_with_the_same_quarter_a_year_earlier():
    rows = [quarter("2025-07-01", "2025-09-30", "2025-11-01", 90.0), quarter("2026-07-01", "2026-09-30", "2026-11-01", 100.0)]
    facts = {"facts": {"us-gaap": {"Revenues": {"units": {"USD": rows}}, "NetIncomeLoss": {"units": {"USD": rows[1:]}}}}}
    figures = figure_facts(facts, TODAY)
    assert figures["quarter_sales_pair"] is True
    assert figures["quarter_profit_pair"] is False
    assert figures["quarter_eps_pair"] is False
    assert figures["newest_quarter_filed_days"] == 53


def test_one_company_is_measured_without_storing_anything_and_the_summary_counts_it():
    fetched = []

    def fetch(url: str) -> str:
        fetched.append(url)
        return form("Su Lisa T", "1548760", "President and CEO")

    row = measure_company("AMD", 2488, TODAY, lambda cik: SUBMISSIONS, lambda cik: None, fetch, lambda: None)
    assert fetched == [
        "https://www.sec.gov/Archives/edgar/data/2488/a1/f4.xml",
        "https://www.sec.gov/Archives/edgar/data/2488/a3/f3.xml",
    ]
    assert row["chiefs"][0]["name"] == "Su Lisa T" and row["figures"] is None
    wikidata = {"AMD": [{"company": "Q1", "name": "Lisa Su", "photo": True, "linkedin": False}]}
    summary, sample = summarise([row, {"symbol": "ZZZ", "read": False}], wikidata, TODAY)
    counts = summary["counts"]
    assert counts["names"] == 2 and counts["sec did not answer"] == 1
    assert counts["chief executive named in insider filings"] == 1
    assert counts["  wikidata names the same person"] == 1
    assert counts["    same person, with a photo"] == 1 and counts["    same person, with a linkedin id"] == 0
    assert sample == ["AMD: Su Lisa T | President and CEO | filed 2026-12-01 | wikidata: Lisa Su | agree"]


def test_when_wikidata_does_not_answer_the_sec_counts_still_report():
    row = measure_company("AMD", 2488, TODAY, lambda cik: SUBMISSIONS, lambda cik: None, lambda url: form("Su Lisa T", "1", "CEO"), lambda: None)
    summary, _ = summarise([row], None, TODAY)
    assert summary["wikidata answered"] is False
    assert "  wikidata names the same person" not in summary["counts"]
    assert summary["counts"]["chief executive named in insider filings"] == 1


def test_a_filing_sec_refused_is_reported_as_not_read_never_as_no_chief_executive():
    refused = measure_company("AMD", 2488, TODAY, lambda cik: SUBMISSIONS, lambda cik: None, lambda url: None, lambda: None)
    # The newest filing is refused and the older one names only the finance chief: the chief executive is still not known.
    finance = form("Cash Kim", "33", "Chief Financial Officer")
    partly = measure_company("AMD", 2488, TODAY, lambda cik: SUBMISSIONS, lambda cik: None, lambda url: finance if "f3" in url else None, lambda: None)
    counts = summarise([refused, partly], None, TODAY)[0]["counts"]
    assert counts["insider filings listed"] == 4 and counts["insider filings read"] == 1
    assert counts["companies with an insider filing that was not read"] == 2
    assert counts["insider filings not read, so chief executive not known"] == 2
    assert "no chief executive named in insider filings" not in counts
    assert counts["company-facts file missing or not read"] == 2


def test_every_filing_read_and_none_titled_chief_executive_is_a_finding():
    row = measure_company("AMD", 2488, TODAY, lambda cik: SUBMISSIONS, lambda cik: None, lambda url: form("Cash Kim", "33", "Chief Financial Officer"), lambda: None)
    counts = summarise([row], None, TODAY)[0]["counts"]
    assert counts["no chief executive named in insider filings"] == 1
    assert counts["companies with an insider filing that was not read"] == 0


def test_a_name_with_no_sec_number_is_not_counted_as_a_refusal():
    counts = summarise([{"symbol": "CBA.AX", "read": False, "in_sec_list": False}, {"symbol": "ZZZ", "read": False}], None, TODAY)[0]["counts"]
    assert counts["names"] == 2 and counts["not in SEC's ticker list"] == 1 and counts["sec did not answer"] == 1


def quarters(count: int) -> list[tuple[str, str, float]]:
    ends = ["2026-09-30", "2026-06-30", "2026-03-31", "2025-12-31", "2025-09-30", "2025-06-30", "2025-03-31", "2024-12-31", "2023-12-31"]
    return [(end, end, 1.0) for end in sorted(ends[:count])]


def test_only_quarters_from_about_the_last_two_years_count_as_recent():
    assert recent_quarters(quarters(9), TODAY) == 8
    assert recent_quarters([], TODAY) == 0


def company(symbol: str, sic: str | None, sales: int, profit: int, own_ticker: str = "listed") -> dict:
    figures = {
        "annual_sales_years": 3, "annual_profit_years": 3, "newest_quarter_filed_days": 50,
        "quarter_sales_pair": True, "quarter_profit_pair": True, "quarter_eps_pair": False,
        "quarters_sales": sales, "quarters_profit": profit, "quarters_eps": 0,
    }
    return {"symbol": symbol, "read": True, "own_ticker": own_ticker, "sic": sic, "city": "X", "state_or_country": "CA", "annual_form": "10-K",
            "item_codes": {}, "raising_forms": 0, "insider_filings": 0, "insider_filings_read": 0, "chiefs": [], "figures": figures}


def test_a_reading_is_usable_with_five_recent_quarters_of_both_sales_and_profit():
    assert usable_reading(company("A", "1", 5, 5)["figures"])
    assert not usable_reading(company("A", "1", 5, 4)["figures"])
    assert not usable_reading(None)


def test_an_industry_counts_as_a_peer_group_only_with_three_usable_companies():
    rows = [company("A", "3674", 8, 8), company("B", "3674", 6, 5), company("C", "3674", 5, 5),
            company("D", "7372", 8, 8), company("E", "7372", 8, 8), company("F", "7372", 8, 2), company("G", None, 8, 8)]
    counts = summarise(rows, None, TODAY)[0]["counts"]
    assert counts["usable reading (5 or more recent quarters of sales and profit)"] == 6
    assert counts["8 or more recent quarters: sales"] == 5 and counts["5 or more recent quarters: profit"] == 6
    assert counts["industry codes with 3 or more usable readings"] == 1
    assert counts["names inside an industry code with 3 or more usable readings"] == 3


def test_a_ticker_is_claimed_twice_only_by_two_different_company_numbers():
    listing = {
        "0": {"cik_str": 1, "ticker": "aaa"}, "1": {"cik_str": 1, "ticker": "AAA"},
        "2": {"cik_str": 2, "ticker": "BRK-B"}, "3": {"cik_str": 3, "ticker": "brk-b"}, "4": {"ticker": "ZZZ"},
    }
    claims = ticker_claims(listing)
    assert claims == {"AAA": {1}, "BRK-B": {2, 3}}
    rows = [company("AAA", "1", 8, 8), company("BRK.B", "1", 8, 8, own_ticker="other tickers only"), company("CCC", "1", 8, 8, own_ticker="empty")]
    summary = summarise(rows, None, TODAY, claims)[0]
    assert summary["counts"]["ticker listed for two or more company numbers"] == 1
    assert summary["counts"]["submissions file tickers: empty"] == 1
    assert summary["counts"]["submissions file tickers: listed"] == 1
    assert summary["names behind a non-zero identity count"] == {
        "ticker listed for two or more company numbers": ["BRK.B"],
        "submissions file lists other tickers only": ["BRK.B"],
    }


def test_the_companys_own_file_may_list_the_ticker_no_ticker_or_only_others():
    assert own_ticker_state("brk.b", {"tickers": ["BRK-A", "BRK-B"]}) == "listed"
    assert own_ticker_state("AMD", {"tickers": []}) == "empty"
    assert own_ticker_state("AMD", {}) == "empty"
    assert own_ticker_state("AMD", {"tickers": ["XYZ"]}) == "other tickers only"


def test_without_sec_ticker_list_the_double_claim_count_is_left_out_not_reported_as_zero():
    counts = summarise([company("AAA", "1", 8, 8)], None, TODAY)[0]["counts"]
    assert "ticker listed for two or more company numbers" not in counts
