"""13F-HR/A: only a RESTATEMENT replaces a quarter (real filings: Coatue RESTATEMENT, Berkshire NEW HOLDINGS)."""
from pathlib import Path

from workers.investor_filings.main import amendment_type, latest_13f, usable_amendment

FIX = Path(__file__).parent / "fixtures"
RESTATE = (FIX / "coatue_13fhra_restatement_primary.xml").read_bytes()
NEWHOLD = (FIX / "berkshire_13fhra_new_holdings_primary.xml").read_bytes()


def _subs():
    return {"filings": {"recent": {
        "form": ["13F-HR/A", "13F-HR"], "accessionNumber": ["amend", "orig"],
        "filingDate": ["2026-05-15", "2026-02-14"], "reportDate": ["2025-12-31", "2025-12-31"],
    }}}


def test_types_are_read_from_the_primary_document():
    assert amendment_type(RESTATE.decode()) == "RESTATEMENT"
    assert amendment_type(NEWHOLD.decode()) == "NEW HOLDINGS"
    assert amendment_type("<x/>") is None


def test_a_restatement_replaces_the_original():
    got = latest_13f(_subs(), accept=lambda f: usable_amendment(1, f, lambda url: RESTATE))
    assert [f["accession"] for f in got] == ["amend"]


def test_new_holdings_unreadable_and_failed_reads_keep_the_original():
    def boom(url):
        raise OSError("down")

    for get in (lambda url: NEWHOLD, lambda url: b"<x/>", boom):
        got = latest_13f(_subs(), accept=lambda f, g=get: usable_amendment(1, f, g))
        assert [f["accession"] for f in got] == ["orig"]
