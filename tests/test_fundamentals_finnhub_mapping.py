"""The Finnhub fundamentals mapping: documented fields only, units converted, gaps left as None."""
import pytest

from workers.fundamentals_worker.main import market_cap_source
from workers.fundamentals_worker.fundamentals_provider import fundamentals_from_finnhub


def test_maps_documented_fields_and_converts_market_cap_to_billions() -> None:
    row = fundamentals_from_finnhub(
        "AAPL",
        {"name": "Apple Inc", "finnhubIndustry": "Technology", "currency": "USD", "country": "US", "marketCapitalization": 3_000_000.0},
        {"peTTM": 31.5, "psTTM": 8.2, "grossMarginTTM": 46.0, "operatingMarginTTM": 31.0,
         "revenueGrowthTTMYoy": 4.9, "epsGrowthTTMYoy": 9.1},
    )
    assert row is not None
    assert row.market_cap == 3000.0
    assert (row.pe, row.price_to_sales, row.gross_margin, row.operating_margin) == (31.5, 8.2, 46.0, 31.0)
    assert (row.revenue_growth_yoy, row.eps_growth) == (4.9, 9.1)
    assert row.company_name == "Apple Inc" and row.industry == "Technology"


def test_unmapped_fields_stay_none_not_guessed() -> None:
    row = fundamentals_from_finnhub("AAPL", {"marketCapitalization": 10.0}, {"peTTM": 12.0})
    assert row is not None
    assert row.forward_pe is None and row.enterprise_value is None and row.revenue is None and row.debt is None


def test_a_name_finnhub_does_not_cover_is_no_data() -> None:
    assert fundamentals_from_finnhub("ZZZZ", {}, {}) is None
    assert fundamentals_from_finnhub("ZZZZ", {"name": "Z"}, {"peTTM": None, "psTTM": "n/a"}) is None


def test_nulls_and_non_numbers_do_not_become_zeros() -> None:
    row = fundamentals_from_finnhub("X", {"currency": "USD", "country": "US", "marketCapitalization": 5.0}, {"peTTM": None, "grossMarginTTM": True})
    assert row is not None and row.pe is None and row.gross_margin is None


@pytest.mark.parametrize("profile", [
    {"currency": "TWD", "country": "TW"}, {"currency": "USD", "country": "TW"}, {"currency": "USD"}, {"currency": "TWD", "country": "US"},
    {"currency": ""}, {"currency": None}, {},
])
def test_a_market_value_not_surely_in_us_dollars_is_left_out(profile) -> None:
    """Taiwan Semiconductor was saved as US$53,550 billion, a figure that fits Taiwan dollars."""
    row = fundamentals_from_finnhub("TSM", {**profile, "marketCapitalization": 53_550_000.0}, {"peTTM": 28.0})
    assert row is not None and row.market_cap is None and row.pe == 28.0
    assert row.market_cap_currency == (profile.get("currency") or "unknown")
    # The other reply carries no currency at all, so it cannot stand in.
    other = fundamentals_from_finnhub("TSM", profile, {"marketCapitalization": 53_550_000.0, "peTTM": 28.0})
    assert other is not None and other.market_cap is None


def test_a_reply_with_no_market_value_says_nothing_about_a_currency() -> None:
    """Nothing was left out, so the page must not say that something was."""
    row = fundamentals_from_finnhub("TSM", {"currency": "TWD", "country": "TW"}, {"peTTM": 28.0})
    assert row is not None and row.market_cap is None and row.market_cap_currency is None
    assert market_cap_source("Finnhub", row.market_cap_currency, row.country) == "Finnhub"


def test_the_saved_source_names_the_currency_and_country() -> None:
    assert market_cap_source("Finnhub", "TWD", "TW") == "Finnhub, market value in TWD, country TW"
    assert market_cap_source("Finnhub", "USD", None) == "Finnhub, market value in USD, country unknown"
    assert market_cap_source("Finnhub", "unknown", "US") == "Finnhub, market value in unknown, country US"
    assert market_cap_source("Finnhub", None, "US") == "Finnhub"
