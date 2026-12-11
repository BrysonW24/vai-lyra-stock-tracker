"""Row 525: stored rows keep source name, link and time read."""
from workers.events_worker.main import EVENTS_SOURCE_URL, provenance
from workers.market_events.main import provenance_of


def test_events_provenance_has_name_url_and_a_time():
    p = provenance("Finnhub earnings and economic calendar", EVENTS_SOURCE_URL)
    assert p["source_name"] and p["source_url"].startswith("https://") and "T" in p["read_at"]


def test_market_event_links_to_the_first_instrument_quote_and_its_read_time():
    event = {"subject": "^GSPC", "evidence": {"names": [{"symbol": "^GSPC", "read_at": "2026-12-10T21:30:00+00:00"}]}}
    p = provenance_of(event)
    assert p["source_url"] == "https://finance.yahoo.com/quote/%5EGSPC/"
    assert p["read_at"] == "2026-12-10T21:30:00+00:00" and p["source_name"]
