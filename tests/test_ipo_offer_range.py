"""Row 390: a Finnhub price range keeps both ends."""
from workers.events_worker.events_provider import _high_price, _low_price


def test_a_range_keeps_both_ends():
    assert (_low_price("14.00-16.00"), _high_price("14.00-16.00")) == (14.0, 16.0)


def test_a_single_or_unreadable_price_has_no_high_end():
    assert _high_price("15.00") is None
    assert _high_price(None) is None
    assert _high_price("16.00-14.00") is None
    assert _high_price("a-b") is None
