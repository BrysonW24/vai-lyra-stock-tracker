"""The live score's Form 4 source records reach the reader payload intact."""

import json

from workers.emerging_winner.engine import run_engine
from workers.emerging_winner.form4_source import parse_form4_xml, sponsorship_features


FORM4 = """<ownershipDocument>
<nonDerivativeTable>
<nonDerivativeTransaction>
<transactionDate><value>2026-12-09</value></transactionDate>
<transactionCoding><transactionCode>P</transactionCode></transactionCoding>
<transactionAmounts>
<transactionShares><value>200</value></transactionShares>
<transactionPricePerShare><value>12.50</value></transactionPricePerShare>
<transactionAcquiredDisposedCode><value>A</value></transactionAcquiredDisposedCode>
</transactionAmounts>
</nonDerivativeTransaction>
</nonDerivativeTable>
</ownershipDocument>"""


def test_open_market_trade_reaches_latest_prediction_payload(tmp_path):
    parsed = parse_form4_xml(FORM4)
    assert parsed["transactions"] == [{
        "date": "2026-12-09", "side": "buy", "shares": 200.0,
        "price_usd": 12.5, "value_usd": 2500.0,
    }]
    parsed["read_at"] = "2026-12-11T00:00:00+00:00"
    cache = tmp_path / "form4"
    cache.mkdir()
    (cache / "000126000001.json").write_text(json.dumps(parsed))
    bundle = {"form4_index": [{"filed": "2026-12-10", "accession": "0001-26-000001", "doc": "xslF345X05/form4.xml"}]}

    sponsorship = sponsorship_features(1234, bundle, str(tmp_path), as_of="2026-12-11")
    filing = sponsorship["recent_filings"][0]
    assert filing["url"] == "https://www.sec.gov/Archives/edgar/data/1234/000126000001/form4.xml"
    assert filing["read_at"] == "2026-12-11T00:00:00+00:00"

    result = run_engine("TEST", {"sponsorship": sponsorship}, generated_at="2026-12-11T01:00:00+00:00")
    assert result.to_dict()["insider_filings"] == [filing]


def test_each_kept_filing_names_the_company_whose_shares_were_traded(tmp_path):
    parsed = parse_form4_xml(FORM4)
    parsed["read_at"] = "2026-12-11T00:00:00+00:00"
    cache = tmp_path / "form4"
    cache.mkdir()
    (cache / "000126000001.json").write_text(json.dumps(parsed))
    bundle = {"form4_index": [{"filed": "2026-12-10", "accession": "0001-26-000001", "doc": "form4.xml"}]}

    named = sponsorship_features(73124, bundle, str(tmp_path), as_of="2026-12-11", company="NORTHERN TRUST CORP")
    assert [filing["company"] for filing in named["recent_filings"]] == ["NORTHERN TRUST CORP"]
    unnamed = sponsorship_features(73124, bundle, str(tmp_path), as_of="2026-12-11")
    assert "company" not in unnamed["recent_filings"][0]


def test_missing_form4_source_stays_unavailable():
    result = run_engine("TEST", {}, generated_at="2026-12-11T01:00:00+00:00")
    assert result.to_dict()["insider_filings"] is None


def _window(tmp_path, count):
    """`count` cached filings in the 90-day window, one open-market purchase each."""
    cache = tmp_path / "form4"
    cache.mkdir()
    index = []
    for day in range(1, count + 1):
        parsed = {**parse_form4_xml(FORM4), "read_at": "2026-12-11T00:00:00+00:00"}
        (cache / f"0001260000{day:02d}.json").write_text(json.dumps(parsed))
        index.append({"filed": f"2026-12-{day:02d}", "accession": f"0001-26-0000{day:02d}", "doc": "form4.xml"})
    return {"form4_index": index}


def test_a_read_cut_short_keeps_how_many_filings_were_not_read(tmp_path):
    sponsorship = sponsorship_features(1234, _window(tmp_path, 8), str(tmp_path), as_of="2026-12-11")
    payload = run_engine("TEST", {"sponsorship": sponsorship}, generated_at="2026-12-11T01:00:00+00:00").to_dict()
    assert len(payload["insider_filings"]) == 6
    assert payload["insider_filings_not_read"] == 2


def test_a_whole_read_and_an_empty_window_leave_nothing_unread(tmp_path):
    whole = sponsorship_features(1234, _window(tmp_path, 6), str(tmp_path), as_of="2026-12-11")
    empty = sponsorship_features(1234, {"form4_index": []}, str(tmp_path), as_of="2026-12-11")
    for sponsorship, kept in ((whole, 6), (empty, 0)):
        payload = run_engine("TEST", {"sponsorship": sponsorship}, generated_at="2026-12-11T01:00:00+00:00").to_dict()
        assert len(payload["insider_filings"]) == kept
        assert payload["insider_filings_not_read"] == 0


def test_with_no_filing_details_the_count_is_unknown_not_zero():
    payload = run_engine("TEST", {}, generated_at="2026-12-11T01:00:00+00:00").to_dict()
    assert payload["insider_filings_not_read"] is None
