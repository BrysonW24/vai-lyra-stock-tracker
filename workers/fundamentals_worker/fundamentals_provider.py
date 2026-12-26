"""
Provider abstraction for company fundamentals fetching.

Supports Finnhub (live) and DemoFundamentalsProvider (no API key required).
A live provider raises on a failed call; the worker decides what that means for the run.
"""

from __future__ import annotations

import logging
import os
from dataclasses import dataclass
from datetime import datetime, timezone
from typing import Protocol

logger = logging.getLogger(__name__)


@dataclass(frozen=True)
class Fundamentals:
    """Immutable fundamentals snapshot from any source."""

    symbol: str
    company_name: str
    sector: str
    industry: str
    market_cap: float | None  # billions USD
    enterprise_value: float | None  # billions USD
    revenue: float | None  # USD millions
    revenue_growth_yoy: float | None  # percent
    gross_margin: float | None  # percent
    operating_margin: float | None  # percent
    net_income: float | None  # USD millions
    free_cash_flow: float | None  # USD millions
    ebitda: float | None  # USD millions
    cash: float | None  # USD millions
    debt: float | None  # USD millions
    pe: float | None  # trailing P/E
    forward_pe: float | None
    price_to_sales: float | None
    ev_to_ebitda: float | None
    ev_to_revenue: float | None
    eps_growth: float | None  # percent YoY
    # What the source said about the market value it gave: "unknown" when it named no currency, None when it gave no
    # value. market_cap is kept only when `surely_usd` holds for the two.
    market_cap_currency: str | None = None
    country: str | None = None


def surely_usd(currency: str | None, country: str | None) -> bool:
    """Whether a Finnhub market value is surely in US dollars: marked USD, and a US company.

    The mark alone is no proof: on 26 Dec 2026 the weekly list held Indonesian companies marked USD with figures in
    rupiah. The app has the same rule (`isSurelyUsd` in src/lib/market/cap-currency.ts).
    """
    return currency == "USD" and country == "US"


class FundamentalsProvider(Protocol):
    """Protocol for fundamentals providers."""

    # True only for a real upstream feed. The worker persists to the live fundamentals
    # tables ONLY when this is True (mirror events_worker) so fabricated demo snapshots
    # can never be surfaced on /fundamentals as real company financials.
    is_live: bool

    def fetch_fundamentals(self, symbol: str) -> Fundamentals | None:
        """Fetch fundamentals for a symbol. Raises on a failed call."""
        ...


class FinnhubFundamentalsProvider:
    """Live Finnhub fundamentals provider. Requires FINNHUB_API_KEY."""

    is_live = True

    def __init__(self, api_key: str) -> None:
        self.api_key = api_key
        self.base_url = "https://finnhub.io/api/v1"

    def fetch_fundamentals(self, symbol: str) -> Fundamentals | None:
        """Fetch fundamentals from Finnhub. A failed call raises; None means it had no data.

        Two documented endpoints, two calls per name: `stock/profile2` (name, industry, market cap)
        and `stock/metric?metric=all` (TTM ratios). Only fields whose Finnhub name and unit are
        documented are mapped; everything else stays None ("not available") rather than guessed.
        """
        from workers.finnhub_http import finnhub_get

        profile = finnhub_get("stock/profile2", {"symbol": symbol}, self.api_key) or {}
        data = finnhub_get("stock/metric", {"symbol": symbol, "metric": "all"}, self.api_key) or {}
        return fundamentals_from_finnhub(symbol, profile, data.get("metric") or {})


def _num(value: object) -> float | None:
    """A finite number, or None. Finnhub sends null, strings and 0 for 'unknown' in places."""
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        return None
    number = float(value)
    return number if number == number and number not in (float("inf"), float("-inf")) else None


def fundamentals_from_finnhub(symbol: str, profile: dict, metric: dict) -> Fundamentals | None:
    """Map Finnhub profile2 + stock/metric payloads to a Fundamentals row (pure, so it is testable).

    Units: marketCapitalization is millions of the currency profile2 names in `currency`, not of US
    dollars: Taiwan Semiconductor was stored as US$53,550 billion, a figure that fits Taiwan dollars.
    So the value is kept (in billions) only when `surely_usd`. Otherwise it is left out: Finnhub does not document
    the figure's currency, so it is not converted on a guess. The *TTM growth
    and margin fields are already percent. Returns None when neither payload carries a usable number, so a
    name Finnhub does not cover is 'no data' and not a row of blanks.
    """
    currency, country = (
        value.strip().upper() if isinstance(value, str) else "" for value in (profile.get("currency"), profile.get("country"))
    )
    market_cap_m = _num(profile.get("marketCapitalization")) or _num(metric.get("marketCapitalization"))
    given = (currency or "unknown") if market_cap_m else None
    if not surely_usd(currency, country):
        market_cap_m = None
    mapped = dict(
        market_cap=market_cap_m / 1000.0 if market_cap_m else None,
        revenue_growth_yoy=_num(metric.get("revenueGrowthTTMYoy")),
        gross_margin=_num(metric.get("grossMarginTTM")),
        operating_margin=_num(metric.get("operatingMarginTTM")),
        pe=_num(metric.get("peTTM")) or _num(metric.get("peBasicExclExtraTTM")),
        price_to_sales=_num(metric.get("psTTM")),
        eps_growth=_num(metric.get("epsGrowthTTMYoy")),
    )
    if all(value is None for value in mapped.values()):
        logger.warning("No usable Finnhub fundamentals for %s", symbol)
        return None
    industry = str(profile.get("finnhubIndustry") or "")
    return Fundamentals(
        symbol=symbol,
        company_name=str(profile.get("name") or symbol),
        sector=industry or "Unknown",
        industry=industry,
        enterprise_value=None,
        revenue=None,
        net_income=None,
        free_cash_flow=None,
        ebitda=None,
        cash=None,
        debt=None,
        forward_pe=None,
        ev_to_ebitda=None,
        ev_to_revenue=None,
        market_cap_currency=given,
        country=country or None,
        **mapped,
    )


class DemoFundamentalsProvider:
    """Demo fundamentals provider. No API key required."""

    is_live = False

    def __init__(self) -> None:
        self.demo_data = self._build_demo_fundamentals()

    def fetch_fundamentals(self, symbol: str) -> Fundamentals | None:
        """Return demo fundamentals for symbol. No network calls."""
        return self.demo_data.get(symbol)

    @staticmethod
    def _build_demo_fundamentals() -> dict[str, Fundamentals]:
        """Build deterministic demo fundamentals for core tech tickers."""
        return {
            "NVDA": Fundamentals(
                symbol="NVDA",
                company_name="Nvidia",
                sector="Technology",
                industry="Semiconductors",
                market_cap=3100.0,
                enterprise_value=3050.0,
                revenue=60200.0,
                revenue_growth_yoy=126.0,
                gross_margin=71.2,
                operating_margin=52.1,
                net_income=25500.0,
                free_cash_flow=28100.0,
                ebitda=35200.0,
                cash=28500.0,
                debt=1200.0,
                pe=67.3,
                forward_pe=48.2,
                price_to_sales=50.8,
                ev_to_ebitda=86.5,
                ev_to_revenue=50.2,
                eps_growth=143.0,
            ),
            "MSFT": Fundamentals(
                symbol="MSFT",
                company_name="Microsoft",
                sector="Technology",
                industry="Software",
                market_cap=3050.0,
                enterprise_value=2920.0,
                revenue=245122.0,
                revenue_growth_yoy=16.3,
                gross_margin=69.8,
                operating_margin=46.2,
                net_income=88188.0,
                free_cash_flow=80200.0,
                ebitda=128400.0,
                cash=68900.0,
                debt=45600.0,
                pe=39.2,
                forward_pe=34.8,
                price_to_sales=12.1,
                ev_to_ebitda=22.3,
                ev_to_revenue=10.9,
                eps_growth=10.0,
            ),
            "AAPL": Fundamentals(
                symbol="AAPL",
                company_name="Apple",
                sector="Technology",
                industry="Consumer Electronics",
                market_cap=2900.0,
                enterprise_value=2750.0,
                revenue=394328.0,
                revenue_growth_yoy=2.1,
                gross_margin=46.1,
                operating_margin=30.5,
                net_income=96995.0,
                free_cash_flow=110543.0,
                ebitda=130100.0,
                cash=29941.0,
                debt=106599.0,
                pe=35.8,
                forward_pe=33.2,
                price_to_sales=7.4,
                ev_to_ebitda=20.9,
                ev_to_revenue=6.8,
                eps_growth=4.0,
            ),
            "GOOGL": Fundamentals(
                symbol="GOOGL",
                company_name="Alphabet",
                sector="Technology",
                industry="Internet Services",
                market_cap=2150.0,
                enterprise_value=2010.0,
                revenue=307394.0,
                revenue_growth_yoy=13.5,
                gross_margin=56.3,
                operating_margin=22.4,
                net_income=64741.0,
                free_cash_flow=68900.0,
                ebitda=95200.0,
                cash=110815.0,
                debt=13200.0,
                pe=28.1,
                forward_pe=24.6,
                price_to_sales=6.9,
                ev_to_ebitda=21.1,
                ev_to_revenue=6.5,
                eps_growth=18.0,
            ),
            "AMZN": Fundamentals(
                symbol="AMZN",
                company_name="Amazon",
                sector="Technology",
                industry="E-commerce",
                market_cap=1950.0,
                enterprise_value=1880.0,
                revenue=575149.0,
                revenue_growth_yoy=11.1,
                gross_margin=42.8,
                operating_margin=9.2,
                net_income=30345.0,
                free_cash_flow=55100.0,
                ebitda=71200.0,
                cash=61074.0,
                debt=43000.0,
                pe=58.2,
                forward_pe=49.8,
                price_to_sales=3.4,
                ev_to_ebitda=26.4,
                ev_to_revenue=3.3,
                eps_growth=12.0,
            ),
            "META": Fundamentals(
                symbol="META",
                company_name="Meta",
                sector="Technology",
                industry="Internet Services",
                market_cap=1850.0,
                enterprise_value=1810.0,
                revenue=134902.0,
                revenue_growth_yoy=22.1,
                gross_margin=80.2,
                operating_margin=38.5,
                net_income=23200.0,
                free_cash_flow=27100.0,
                ebitda=60300.0,
                cash=65317.0,
                debt=5100.0,
                pe=34.2,
                forward_pe=28.9,
                price_to_sales=13.7,
                ev_to_ebitda=29.9,
                ev_to_revenue=13.4,
                eps_growth=35.0,
            ),
            "AMD": Fundamentals(
                symbol="AMD",
                company_name="Advanced Micro Devices",
                sector="Technology",
                industry="Semiconductors",
                market_cap=245.0,
                enterprise_value=235.0,
                revenue=26600.0,
                revenue_growth_yoy=-4.1,
                gross_margin=47.8,
                operating_margin=2.1,
                net_income=1800.0,
                free_cash_flow=2100.0,
                ebitda=1700.0,
                cash=5900.0,
                debt=2100.0,
                pe=132.4,
                forward_pe=24.3,
                price_to_sales=9.2,
                ev_to_ebitda=138.2,
                ev_to_revenue=8.8,
                eps_growth=-89.0,
            ),
            "AVGO": Fundamentals(
                symbol="AVGO",
                company_name="Broadcom",
                sector="Technology",
                industry="Semiconductors",
                market_cap=320.0,
                enterprise_value=310.0,
                revenue=48100.0,
                revenue_growth_yoy=8.2,
                gross_margin=60.1,
                operating_margin=24.5,
                net_income=7200.0,
                free_cash_flow=8900.0,
                ebitda=12000.0,
                cash=3400.0,
                debt=12500.0,
                pe=45.2,
                forward_pe=38.9,
                price_to_sales=6.6,
                ev_to_ebitda=25.8,
                ev_to_revenue=6.4,
                eps_growth=5.0,
            ),
            "CRM": Fundamentals(
                symbol="CRM",
                company_name="Salesforce",
                sector="Technology",
                industry="Enterprise Software",
                market_cap=345.0,
                enterprise_value=340.0,
                revenue=33600.0,
                revenue_growth_yoy=8.5,
                gross_margin=73.6,
                operating_margin=9.8,
                net_income=2100.0,
                free_cash_flow=4300.0,
                ebitda=5100.0,
                cash=8600.0,
                debt=5200.0,
                pe=158.9,
                forward_pe=45.2,
                price_to_sales=10.3,
                ev_to_ebitda=66.7,
                ev_to_revenue=10.1,
                eps_growth=20.0,
            ),
            "NOW": Fundamentals(
                symbol="NOW",
                company_name="ServiceNow",
                sector="Technology",
                industry="Enterprise Software",
                market_cap=320.0,
                enterprise_value=310.0,
                revenue=9290.0,
                revenue_growth_yoy=27.2,
                gross_margin=77.3,
                operating_margin=3.2,
                net_income=250.0,
                free_cash_flow=1100.0,
                ebitda=600.0,
                cash=2800.0,
                debt=1900.0,
                pe=1256.0,
                forward_pe=42.8,
                price_to_sales=34.4,
                ev_to_ebitda=516.7,
                ev_to_revenue=33.4,
                eps_growth=32.0,
            ),
            "PANW": Fundamentals(
                symbol="PANW",
                company_name="Palo Alto Networks",
                sector="Technology",
                industry="Cybersecurity",
                market_cap=380.0,
                enterprise_value=370.0,
                revenue=8200.0,
                revenue_growth_yoy=19.5,
                gross_margin=77.2,
                operating_margin=11.3,
                net_income=650.0,
                free_cash_flow=1200.0,
                ebitda=1400.0,
                cash=4100.0,
                debt=2800.0,
                pe=58.5,
                forward_pe=48.2,
                price_to_sales=46.3,
                ev_to_ebitda=264.3,
                ev_to_revenue=45.1,
                eps_growth=24.0,
            ),
            "CRWD": Fundamentals(
                symbol="CRWD",
                company_name="CrowdStrike",
                sector="Technology",
                industry="Cybersecurity",
                market_cap=345.0,
                enterprise_value=340.0,
                revenue=2700.0,
                revenue_growth_yoy=30.5,
                gross_margin=80.1,
                operating_margin=22.4,
                net_income=400.0,
                free_cash_flow=640.0,
                ebitda=650.0,
                cash=3200.0,
                debt=400.0,
                pe=857.5,
                forward_pe=58.3,
                price_to_sales=127.8,
                ev_to_ebitda=523.1,
                ev_to_revenue=125.9,
                eps_growth=48.0,
            ),
            "SNOW": Fundamentals(
                symbol="SNOW",
                company_name="Snowflake",
                sector="Technology",
                industry="Cloud Data",
                market_cap=180.0,
                enterprise_value=175.0,
                revenue=1700.0,
                revenue_growth_yoy=33.3,
                gross_margin=68.2,
                operating_margin=-12.5,
                net_income=-250.0,
                free_cash_flow=-180.0,
                ebitda=-150.0,
                cash=2100.0,
                debt=50.0,
                pe=-681.0,
                forward_pe=52.1,
                price_to_sales=105.9,
                ev_to_ebitda=-1166.7,
                ev_to_revenue=102.9,
                eps_growth=-115.0,
            ),
        }


def create_fundamentals_provider() -> FundamentalsProvider:
    """
    Factory function: creates Finnhub provider if FINNHUB_API_KEY is set,
    otherwise returns demo provider.
    """
    api_key = os.getenv("FINNHUB_API_KEY")
    if api_key:
        logger.info("Using Finnhub fundamentals provider")
        return FinnhubFundamentalsProvider(api_key)
    else:
        logger.info("Using demo fundamentals provider (no FINNHUB_API_KEY set)")
        return DemoFundamentalsProvider()
