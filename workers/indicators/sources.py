"""Where the indicator layer's daily closes come from: Yahoo's chart endpoint (as Lyra already uses it,
paced), the US Treasury's daily par yield CSVs and the Reserve Bank of Australia's statistical tables.

Every parser is pure and takes the text or JSON a source returned, so it can be tested on fixed input.
Nothing here stores a candle: each run refetches ten years and computes in memory.
"""

from __future__ import annotations

import csv
import io
import time as clock
from datetime import datetime
from typing import Any, Callable
from urllib.parse import quote

import requests

from workers.world_sessions.sessions import completed_sessions

Series = list[tuple[str, float]]

YAHOO = "https://query1.finance.yahoo.com/v8/finance/chart/{}?interval=1d&range=10y"
TREASURY = (
    "https://home.treasury.gov/resource-center/data-chart-center/interest-rates/daily-treasury-rates.csv/"
    "{year}/all?type={kind}&field_tdr_date_value={year}&_format=csv"
)
TREASURY_KINDS = {"treasury": "daily_treasury_yield_curve", "treasury_real": "daily_treasury_real_yield_curve"}
RBA = "https://www.rba.gov.au/statistics/tables/csv/{}-data.csv"
# Yahoo's chart endpoint refuses a client that names itself, so it keeps the browser string. The Treasury and the
# RBA published files accept a plain one (checked 20 Dec 2026), so they are asked as what we are.
BROWSER_HEADERS = {"User-Agent": "Mozilla/5.0"}
PLAIN_HEADERS = {"User-Agent": "Lyra-indicators/1.0 (+https://lyra.vivacityai.com.au)"}
PACE_SECONDS = 0.4  # Yahoo publishes no limit; the design's pace
HISTORY_YEARS = 10


def get(url: str, headers: dict[str, str] = BROWSER_HEADERS) -> requests.Response:
    response = requests.get(url, headers=headers, timeout=30)
    response.raise_for_status()
    return response


def yahoo_chart(symbol: str) -> dict[str, Any]:
    result = (get(YAHOO.format(quote(symbol)), BROWSER_HEADERS).json().get("chart") or {}).get("result") or []
    if not result:
        raise ValueError("no chart in the answer")
    return result[0]


def yahoo_series(chart: dict[str, Any], market: dict[str, str] | None, now: datetime, settle_minutes: int) -> tuple[Series, str]:
    """Finished daily closes from one Yahoo chart, dated in the market's own zone, by the same rule the
    world board uses: a bar counts once its market has closed (a round-the-clock market: once its day ends)."""
    sessions, zone = completed_sessions(chart, market, now, settle_minutes)
    return [(s.session_date.isoformat(), s.close) for s in sessions], zone


def treasury_columns(csv_texts: list[str], columns: set[str]) -> dict[str, Series]:
    """Each wanted column of the Treasury's yearly CSVs as one series, oldest first. Dates are MM/DD/YYYY."""
    found: dict[str, dict[str, float]] = {column: {} for column in columns}
    for text in csv_texts:
        for row in csv.DictReader(io.StringIO(text.lstrip("﻿"))):
            try:
                day = datetime.strptime(row.get("Date", ""), "%m/%d/%Y").date().isoformat()
            except ValueError:
                continue
            for column in columns:
                value = (row.get(column) or "").strip()
                if value:
                    try:
                        found[column][day] = float(value)
                    except ValueError:
                        continue
    return {column: sorted(values.items()) for column, values in found.items()}


def rba_series(csv_text: str, series_ids: set[str]) -> dict[str, Series]:
    """Each wanted series of one RBA statistical table, oldest first. The table names its columns on the
    "Series ID" row; data rows start with a date such as 11-Dec-2026."""
    rows = list(csv.reader(io.StringIO(csv_text)))
    header = next((row for row in rows if row and row[0].strip() == "Series ID"), None)
    if header is None:
        raise ValueError("no Series ID row in the RBA table")
    where = {sid: header.index(sid) for sid in series_ids if sid in header}
    found: dict[str, dict[str, float]] = {sid: {} for sid in series_ids}
    for row in rows:
        try:
            day = datetime.strptime(row[0].strip(), "%d-%b-%Y").date().isoformat()
        except (ValueError, IndexError):
            continue
        for sid, column in where.items():
            if column < len(row) and row[column].strip():
                try:
                    found[sid][day] = float(row[column])
                except ValueError:
                    continue
    return {sid: sorted(values.items()) for sid, values in found.items()}


def fetch_all(
    registry: dict[str, Any],
    members: list[str],
    contract: dict[str, Any],
    now: datetime,
    settle_minutes: int,
    *,
    chart: Callable[[str], dict[str, Any]] = yahoo_chart,
    text: Callable[[str], str] = lambda url: get(url, PLAIN_HEADERS).content.decode("utf-8-sig", errors="replace"),
    pause: Callable[[float], None] = clock.sleep,
) -> tuple[dict[str, Series], dict[str, str]]:
    """Every raw series one run needs, keyed by Yahoo symbol, "treasury:<column>", "treasury_real:<column>"
    or "rba:<series id>", and what could not be read and why. One failure never costs the others."""
    from workers.indicators.registry import yahoo_symbols  # registry imports nothing from here

    got: dict[str, Series] = {}
    failed: dict[str, str] = {}
    markets = contract["markets"]
    exchange_of = {c["series"]: c.get("exchange") for c in registry["charts"] if c["source"] == "yahoo"}
    exchange_of.update({e["series"]: e["exchange"] for e in registry.get("etfs", [])})
    for symbol in yahoo_symbols(registry) + sorted(set(members) - set(yahoo_symbols(registry))):
        exchange = exchange_of.get(symbol, "US")
        try:
            got[symbol], _ = yahoo_series(chart(symbol), markets.get(exchange) if exchange else None, now, settle_minutes)
        except Exception as exc:  # noqa: BLE001 - one bad symbol must not cost the others
            failed[symbol] = type(exc).__name__
        pause(PACE_SECONDS)

    for source, kind in TREASURY_KINDS.items():
        columns = {c["series"] for c in registry["charts"] if c["source"] == source}
        if not columns:
            continue
        texts = []
        for year in range(now.year - HISTORY_YEARS, now.year + 1):
            try:
                texts.append(text(TREASURY.format(year=year, kind=kind)))
            except Exception as exc:  # noqa: BLE001 - a missing year leaves a gap, not a failure
                failed[f"{source}:{year}"] = type(exc).__name__
        for column, series in treasury_columns(texts, columns).items():
            got[f"{source}:{column}"] = series

    by_table: dict[str, set[str]] = {}
    for c in registry["charts"]:
        if c["source"] == "rba":
            by_table.setdefault(c["table"], set()).add(c["series"])
    for table, ids in sorted(by_table.items()):
        try:
            for sid, series in rba_series(text(RBA.format(table)), ids).items():
                got[f"rba:{sid}"] = series
        except Exception as exc:  # noqa: BLE001
            for sid in ids:
                failed[f"rba:{sid}"] = type(exc).__name__
    return got, failed

