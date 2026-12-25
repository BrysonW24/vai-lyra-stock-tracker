"""Where the indicator layer's daily closes come from: Yahoo's chart endpoint (as Lyra already uses it,
paced), and the files official bodies publish: the US Treasury, the Reserve Bank of Australia, the European
Central Bank, Japan's Ministry of Finance, the Bank of Canada, Norges Bank and the US Office of Financial
Research. An official source is used wherever one publishes the series daily and lets it be read.

Every parser is pure and takes the text or JSON a source returned, so it can be tested on fixed input.
Nothing here stores a candle: each run refetches ten years and computes in memory. A company read only for its
theme's average is asked for three months, which is all that figure uses.
"""

from __future__ import annotations

import csv
import io
import math
import re
import time as clock
from datetime import datetime
from typing import Any, Callable, Iterable
from urllib.parse import quote

import requests

from workers.world_sessions.sessions import completed_sessions

Series = list[tuple[str, float]]

YAHOO = "https://query1.finance.yahoo.com/v8/finance/chart/{}?interval=1d&range={}"
HISTORY = "10y"
RECENT = "3mo"  # the shortest range Yahoo takes that covers the 37 closes a theme's picture uses (turning.py)
TREASURY = (
    "https://home.treasury.gov/resource-center/data-chart-center/interest-rates/daily-treasury-rates.csv/"
    "{year}/all?type={kind}&field_tdr_date_value={year}&_format=csv"
)
TREASURY_KINDS = {"treasury": "daily_treasury_yield_curve", "treasury_real": "daily_treasury_real_yield_curve"}
RBA = "https://www.rba.gov.au/statistics/tables/csv/{}-data.csv"
# The ECB's whole history of daily reference rates against the euro, one file (about 8 MB); its yield curve is
# only in its data service, which is slow on some days, so an official read is tried more than once.
ECB_RATES = "https://www.ecb.europa.eu/stats/eurofxref/eurofxref-hist.xml"
ECB_YIELDS = (
    "https://data-api.ecb.europa.eu/service/data/YC/B.U2.EUR.4F.{issuers}.SV_C_YM.{terms}"
    "?startPeriod={start}&detail=dataonly&format=csvdata"
)
MOF = "https://www.mof.go.jp/english/policy/jgbs/reference/interest_rate/{}"
MOF_FILES = ("historical/jgbcme_all.csv", "jgbcme.csv")  # to the end of last month, then this month
BANK_OF_CANADA = "https://www.bankofcanada.ca/valet/observations/{series}/csv?start_date={start}"
NORGES = "https://data.norges-bank.no/api/data/GOVT_GENERIC_RATES/B.{terms}.GBON?startPeriod={start}&format=csv"
OFR = "https://www.financialresearch.gov/financial-stress-index/data/fsi.csv"
# Yahoo's chart endpoint refuses a client that names itself, so it keeps the browser string. The Treasury and the
# RBA published files accept a plain one (checked 20 Dec 2026), so they are asked as what we are.
BROWSER_HEADERS = {"User-Agent": "Mozilla/5.0"}
PLAIN_HEADERS = {"User-Agent": "Lyra-indicators/1.0 (+https://lyra.vivacityai.com.au)"}
PACE_SECONDS = 0.4  # Yahoo publishes no limit; the design's pace
OFFICIAL_TRIES = 3
OFFICIAL_WAIT_SECONDS = 5.0  # between tries
HISTORY_YEARS = 10


def get(url: str, headers: dict[str, str] = BROWSER_HEADERS) -> requests.Response:
    response = requests.get(url, headers=headers, timeout=30)
    response.raise_for_status()
    return response


def yahoo_chart(symbol: str, span: str = HISTORY) -> dict[str, Any]:
    result = (get(YAHOO.format(quote(symbol), span), BROWSER_HEADERS).json().get("chart") or {}).get("result") or []
    if not result:
        raise ValueError("no chart in the answer")
    return result[0]


def yahoo_recent(symbol: str) -> dict[str, Any]:
    """The last three months only."""
    return yahoo_chart(symbol, RECENT)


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


def _number(text: str | None) -> float | None:
    """The number a published cell holds; None for a blank, a dash or a word."""
    try:
        value = float((text or "").strip())
    except ValueError:
        return None
    return value if math.isfinite(value) else None


def _by_column(rows: Iterable[dict[str, str]], day_of: Callable[[dict[str, str]], str | None], columns: set[str],
               start: str) -> dict[str, Series]:
    """Each wanted column of a wide table as one series from `start`, oldest first; later rows win a repeated day."""
    found: dict[str, dict[str, float]] = {column: {} for column in columns}
    for row in rows:
        day = day_of(row)
        if day is None or day < start:
            continue
        for column in columns:
            value = _number(row.get(column))
            if value is not None:
                found[column][day] = value
    return {column: sorted(values.items()) for column, values in found.items()}


def _iso_day(text: str | None, form: str = "%Y-%m-%d") -> str | None:
    try:
        return datetime.strptime((text or "").strip(), form).date().isoformat()
    except ValueError:
        return None


def _long(rows: Iterable[dict[str, str]], name_of: Callable[[dict[str, str]], str]) -> dict[str, Series]:
    """A table with one observation a row (TIME_PERIOD, OBS_VALUE) as one series per name, oldest first."""
    found: dict[str, dict[str, float]] = {}
    for row in rows:
        day, value = _iso_day(row.get("TIME_PERIOD")), _number(row.get("OBS_VALUE"))
        if day is not None and value is not None:
            found.setdefault(name_of(row), {})[day] = value
    return {name: sorted(values.items()) for name, values in found.items()}


def ecb_rates(xml: str, start: str) -> dict[str, dict[str, float]]:
    """Units of each currency for one euro, by day, from the ECB's reference rate file."""
    rates: dict[str, dict[str, float]] = {}
    day = ""
    for when, currency, rate in re.findall(r"""<Cube\s+(?:time=["']([\d-]+)["']|currency=["']([A-Z]{3})["']\s+rate=["']([\d.]+)["'])""", xml):
        if when:
            day = when
        elif day >= start and (value := _number(rate)):
            rates.setdefault(currency, {})[day] = value
    return rates


def cross_rates(rates: dict[str, dict[str, float]], pairs: set[str]) -> dict[str, Series]:
    """Each pair as markets quote it ("USD/CNY" is yuan for one US dollar), from two rates set at the same moment."""
    found: dict[str, Series] = {}
    for pair in pairs:
        base, quoted = pair.split("/")
        top = rates.get(quoted, {})
        bottom = dict.fromkeys(top, 1.0) if base == "EUR" else rates.get(base, {})
        found[pair] = sorted((day, value / bottom[day]) for day, value in top.items() if day in bottom)
    return found


def read_ecb_fx(wanted: set[str], start: str, read: Callable[[str], str]) -> dict[str, Series]:
    return cross_rates(ecb_rates(read(ECB_RATES), start), wanted)


def read_ecb_yields(wanted: set[str], start: str, read: Callable[[str], str]) -> dict[str, Series]:
    """Euro area yields ("G_N_A.SR_10Y": the AAA governments' 10 year; G_N_C: every government's) and the gap
    between two of them ("G_N_C.SR_10Y-G_N_A.SR_10Y")."""
    parts = sorted({part for name in wanted for part in name.split("-")})
    issuers, terms = ("+".join(sorted({part.split(".")[i] for part in parts})) for i in (0, 1))
    text = read(ECB_YIELDS.format(issuers=issuers, terms=terms, start=start))
    got = _long(csv.DictReader(io.StringIO(text)), lambda row: f"{row['INSTRUMENT_FM']}.{row['DATA_TYPE_FM']}")
    found = {}
    for name in wanted:
        first, _, second = name.partition("-")
        series, less = got.get(first, []), dict(got.get(second, []))
        found[name] = [(day, value - less[day]) for day, value in series if day in less] if second else series
    return found


def read_mof(wanted: set[str], start: str, read: Callable[[str], str]) -> dict[str, Series]:
    """Japan's government bond yields. Each file has a title line above its header and notes below its rows."""
    rows: list[dict[str, str]] = []
    for name in MOF_FILES:
        lines = read(MOF.format(name)).splitlines()
        header = next((i for i, line in enumerate(lines) if line.startswith("Date,")), None)
        if header is None:
            raise ValueError("no header row in the Ministry of Finance file")
        rows += csv.DictReader(lines[header:])
    return _by_column(rows, lambda row: _iso_day(row.get("Date"), "%Y/%m/%d"), wanted, start)


def read_bank_of_canada(wanted: set[str], start: str, read: Callable[[str], str]) -> dict[str, Series]:
    lines = read(BANK_OF_CANADA.format(series=",".join(sorted(wanted)), start=start)).splitlines()
    header = next((i for i, line in enumerate(lines) if line.replace('"', "").startswith("date,")), None)
    if header is None:
        raise ValueError("no observations in the Bank of Canada file")
    return _by_column(csv.DictReader(lines[header:]), lambda row: _iso_day(row.get("date")), wanted, start)


def read_norges(wanted: set[str], start: str, read: Callable[[str], str]) -> dict[str, Series]:
    text = read(NORGES.format(terms="+".join(sorted(wanted)), start=start))
    return _long(csv.DictReader(io.StringIO(text), delimiter=";"), lambda row: row["TENOR"])


def read_ofr(wanted: set[str], start: str, read: Callable[[str], str]) -> dict[str, Series]:
    return _by_column(csv.DictReader(io.StringIO(read(OFR))), lambda row: _iso_day(row.get("Date")), wanted, start)


OFFICIAL: dict[str, Callable[[set[str], str, Callable[[str], str]], dict[str, Series]]] = {
    "ecb_fx": read_ecb_fx,
    "ecb_yc": read_ecb_yields,
    "mof": read_mof,
    "boc": read_bank_of_canada,
    "norges": read_norges,
    "ofr": read_ofr,
}

# Who publishes each source that is not Yahoo, by the name a reader is shown when nothing could be read from it.
PUBLISHERS = {
    "treasury": "US Treasury",
    "treasury_real": "US Treasury",
    "rba": "Reserve Bank of Australia",
    "ecb_fx": "European Central Bank",
    "ecb_yc": "European Central Bank",
    "mof": "Japan's Ministry of Finance",
    "boc": "Bank of Canada",
    "norges": "Norges Bank",
    "ofr": "US Office of Financial Research",
}


def fetch_all(
    registry: dict[str, Any],
    members: list[str],
    contract: dict[str, Any],
    now: datetime,
    settle_minutes: int,
    *,
    recent: Iterable[str] = (),
    chart: Callable[[str], dict[str, Any]] = yahoo_chart,
    recent_chart: Callable[[str], dict[str, Any]] = yahoo_recent,
    text: Callable[[str], str] = lambda url: get(url, PLAIN_HEADERS).content.decode("utf-8-sig", errors="replace"),
    pause: Callable[[float], None] = clock.sleep,
) -> tuple[dict[str, Series], dict[str, str]]:
    """Every raw series one run needs, keyed by Yahoo symbol, "treasury:<column>", "treasury_real:<column>",
    "rba:<series id>" or an official source's "<source>:<series>", and what could not be read and why. One failure never costs the others.
    `recent` names are read for three months only, and one already read in full is not asked for again."""
    from workers.indicators.registry import all_markets, yahoo_symbols  # registry imports nothing from here

    got: dict[str, Series] = {}
    failed: dict[str, str] = {}
    markets = all_markets(registry, contract)
    exchange_of = {c["series"]: c.get("exchange") for c in registry["charts"] if c["source"] == "yahoo"}
    exchange_of.update({e["series"]: e["exchange"] for e in registry.get("etfs", [])})
    in_full = yahoo_symbols(registry) + sorted(set(members) - set(yahoo_symbols(registry)))
    short = sorted(set(recent) - set(in_full))
    for symbol, ask in [(one, chart) for one in in_full] + [(one, recent_chart) for one in short]:
        exchange = exchange_of.get(symbol, "US")
        try:
            got[symbol], _ = yahoo_series(ask(symbol), markets.get(exchange) if exchange else None, now, settle_minutes)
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

    def read(url: str) -> str:
        """One official file, asked for gently: a pause after each, and a longer one before another try."""
        for tries_left in reversed(range(OFFICIAL_TRIES)):
            try:
                answer = text(url)
            except Exception:  # noqa: BLE001 - the last try's own error is the one reported
                if not tries_left:
                    raise
                pause(OFFICIAL_WAIT_SECONDS)
            else:
                pause(PACE_SECONDS)
                return answer
        raise AssertionError("unreachable")

    start = f"{now.year - HISTORY_YEARS}-01-01"
    for source, reader in OFFICIAL.items():
        wanted = {c["series"] for c in registry["charts"] if c["source"] == source}
        if not wanted:
            continue
        try:
            found = reader(wanted, start, read)
        except Exception as exc:  # noqa: BLE001 - one source down must not cost the others
            failed.update({f"{source}:{name}": type(exc).__name__ for name in wanted})
            continue
        for name in wanted:
            if found.get(name):
                got[f"{source}:{name}"] = found[name]
            else:
                failed[f"{source}:{name}"] = "nothing_published"
    return got, failed

