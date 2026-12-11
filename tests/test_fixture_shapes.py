"""Row 559: a test fixture must have a shape the real source produces, or it proves nothing.

The SEC files in tests/fixtures are real downloads. This checks that (a) the parser reads every line
of each real file, and (b) the hand-built 13F tables in tests/test_investor_filings.py use only
elements a real filing has. Elements a real filing always carries but a hand-built table leaves out
are pinned in KNOWN_GAPS, so a new gap, or a gap that closes, is seen in review.
"""

import xml.etree.ElementTree as ET
from pathlib import Path

import pytest

from tests import test_investor_filings as filings_tests
from workers.investor_filings.main import amendment_type
from workers.investor_filings.parse import parse_info_table

FIX = Path(__file__).parent / "fixtures"
INFO_NS = "{http://www.sec.gov/edgar/document/thirteenf/informationtable}"
REAL_TABLES = sorted(FIX.glob("*_13f_*.xml"))
REAL_PRIMARY_DOCS = sorted(FIX.glob("*_13fhra_*_primary.xml"))


def _local(tag: str) -> str:
    return tag.rsplit("}", 1)[-1]


def _rows(xml_text: str) -> list[ET.Element]:
    return [n for n in ET.fromstring(xml_text).iter() if _local(n.tag) == "infoTable"]


def _elements(row: ET.Element) -> frozenset[str]:
    return frozenset(_local(n.tag) for n in row.iter())


def _real_rows() -> list[ET.Element]:
    return [row for path in REAL_TABLES for row in _rows(path.read_text())]


# Every element seen in a real line, and the ones every real line has.
REAL_ANY = frozenset().union(*(_elements(r) for r in _real_rows()))
REAL_ALWAYS = frozenset.intersection(*(_elements(r) for r in _real_rows()))

# Real elements the hand-built tables leave out. The parser reads none of them today.
KNOWN_GAPS = {
    "line": {"investmentDiscretion", "votingAuthority", "Sole", "Shared", "None"},
    "_table": {"titleOfClass", "investmentDiscretion", "votingAuthority", "Sole", "Shared", "None"},
}

HAND_BUILT = {
    "line": filings_tests.table(filings_tests.line("NVIDIA CORP", "67066G104", 4_000, 20)),
    "_table": filings_tests._table([("NVIDIA CORP", "67066G104", 4_000, 20)]),
}


def test_the_real_tables_are_present():
    assert len(REAL_TABLES) >= 3
    assert len(REAL_PRIMARY_DOCS) >= 2


@pytest.mark.parametrize("path", REAL_TABLES, ids=lambda p: p.name)
def test_a_real_table_is_an_sec_information_table_and_every_line_is_read(path):
    text = path.read_text()
    root = ET.fromstring(text)
    assert root.tag == f"{INFO_NS}informationTable"
    rows = _rows(text)
    assert rows, "a real information table has lines"
    assert len(parse_info_table(text, "2026-09-30")) == len(rows)


@pytest.mark.parametrize("path", REAL_PRIMARY_DOCS, ids=lambda p: p.name)
def test_a_real_amendment_cover_gives_its_type(path):
    assert amendment_type(path.read_text()) in ("RESTATEMENT", "NEW HOLDINGS")


@pytest.mark.parametrize("name", sorted(HAND_BUILT))
def test_a_hand_built_table_uses_only_real_elements_in_the_real_namespace(name):
    text = HAND_BUILT[name]
    assert ET.fromstring(text).tag == f"{INFO_NS}informationTable"
    invented = set().union(*(_elements(r) for r in _rows(text))) - REAL_ANY
    assert invented == set(), f"{name} builds elements no real filing has: {sorted(invented)}"


@pytest.mark.parametrize("name", sorted(HAND_BUILT))
def test_what_a_hand_built_table_leaves_out_is_known(name):
    have = set().union(*(_elements(r) for r in _rows(HAND_BUILT[name])))
    assert REAL_ALWAYS - have == KNOWN_GAPS[name]
