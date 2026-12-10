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


def test_new_holdings_keeps_the_original_but_an_unreadable_amendment_raises():
    import pytest
    from workers.investor_filings.main import AmendmentUnreadable

    got = latest_13f(_subs(), accept=lambda f: usable_amendment(1, f, lambda url: NEWHOLD))
    assert [f["accession"] for f in got] == ["orig"]

    def boom(url):
        raise OSError("down")

    for get in (lambda url: b"<x/>", boom):
        with pytest.raises(AmendmentUnreadable):
            latest_13f(_subs(), accept=lambda f, g=get: usable_amendment(1, f, g))


def test_a_failed_amendment_read_leaves_the_stored_row_alone():
    import json
    import pytest
    from workers.investor_filings import main as m

    class Client:
        written = []

        def table(self, name):
            return self

        def select(self, *a):
            return self

        def upsert(self, row, on_conflict=None):
            Client.written.append(row)
            return self

        def execute(self):
            class R:
                data = [{"manager_id": "m1", "period_end": "2025-12-31", "accession": "amend", "positions": []}]
            return R()

    subs = json.dumps(_subs()).encode()

    def get(url):
        if "submissions" in url:
            return subs
        raise OSError("down")

    from unittest import mock

    with mock.patch.object(m, "roster", lambda: [{"id": "m1", "cik": 1}]):
        counts = m.run(Client(), get)
    assert Client.written == [] and counts["failed"] == 0 and counts["written"] == 0


def test_only_the_kept_quarters_are_ever_fetched():
    subs = {"filings": {"recent": {
        "form": ["13F-HR", "13F-HR", "13F-HR/A", "13F-HR/A"], "accessionNumber": ["a", "b", "c", "d"],
        "filingDate": ["2026-11-10", "2026-08-10", "2026-05-10", "2025-02-10"],
        "reportDate": ["2026-09-30", "2026-06-30", "2026-03-31", "2024-12-31"],
    }}}
    asked = []
    latest_13f(subs, accept=lambda f: asked.append(f["accession"]) or True)
    assert asked == ["a", "b"]
