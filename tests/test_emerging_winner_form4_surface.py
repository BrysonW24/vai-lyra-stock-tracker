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


def test_missing_form4_source_stays_unavailable():
    result = run_engine("TEST", {}, generated_at="2026-12-11T01:00:00+00:00")
    assert result.to_dict()["insider_filings"] is None
