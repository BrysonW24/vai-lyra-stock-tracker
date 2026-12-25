"""One-off: the saved results that were read one trading day late, and their correction.

Until the day fix, outcome_job.py read a result by counting hourly prices, seven to a day. A day that closed early
(27 November and 24 December 2026) has about four, so a result that ran across one was read some hours late, and for
a setup flagged late in the day that was the next trading day. outcome_days.py now reads by the exchange's calendar,
but the nightly job leaves every figure that is already saved as it is. This is the step that changes saved ones.

Run by hand from .github/workflows/outcome-day-fix.yml, never by a schedule. Every share's prices are the ones
Lyra has stored. The index fund's hourly prices are not stored, so each run makes ONE request for them: the same
request the nightly job makes every night (the same fund, the same reach back, through load_index), and nothing
further back. The report makes it too, or its number would not be the write's.

    python -m workers.stock_scanner.outcome_day_fix report
        Reads only. For each result length: how many saved results are for the wrong day, how many of those the
        write would correct, and how many it would leave and why. Nothing is written, not even a run row.

    python -m workers.stock_scanner.outcome_day_fix write --expect N
        Needs migration 145, and N: the number of results the report said the write would change. If this run
        would change another number, it stops. For each row it changes, it first keeps the row's figures as they
        were in `before_day_fix`, once: a row that already has them is never kept again. Then it changes ONLY the
        results that were for the wrong day, each with its two yardsticks over the same hours, and names them in
        the row's marker as read by the calendar. No row is deleted or added. A second run finds nothing to change.

What it leaves alone, and counts:
  * a result on the right day but another hour;
  * a result whose index price for the right hours is not in that one request (an older result, or a failed
    request), or whose scan average cannot be measured ("No index price"): it is not corrected without its
    yardsticks, never given 0, no index figure is emptied, and nothing more is fetched for it;
  * a result whose right day has no stored price at all;
  * a saved figure the old way of counting does not reproduce from the stored prices.

To put every figure back exactly as it was:

    update signal_outcomes o set
      return_1d = (f->>'return_1d')::numeric, return_5d = (f->>'return_5d')::numeric,
      return_20d = (f->>'return_20d')::numeric, return_60d = (f->>'return_60d')::numeric,
      scan_return_1d = (f->>'scan_return_1d')::numeric, scan_return_5d = (f->>'scan_return_5d')::numeric,
      scan_return_20d = (f->>'scan_return_20d')::numeric, scan_return_60d = (f->>'scan_return_60d')::numeric,
      index_return_1d = (f->>'index_return_1d')::numeric, index_return_5d = (f->>'index_return_5d')::numeric,
      index_return_20d = (f->>'index_return_20d')::numeric, index_return_60d = (f->>'index_return_60d')::numeric,
      sample_horizon_bars = f->'sample_horizon_bars'
    from (select id, before_day_fix->'figures' as f from signal_outcomes where before_day_fix is not null) b
    where o.id = b.id;
"""

from __future__ import annotations

import argparse
import csv
from bisect import bisect_left
from collections import Counter
from dataclasses import dataclass, replace
from datetime import datetime, timedelta, timezone
from statistics import median
from typing import Any, Iterable, Mapping, Sequence

from workers.stock_scanner.config import load_settings
from workers.stock_scanner.log_safety import describe_error
from workers.stock_scanner.logger import get_logger
from workers.stock_scanner.market_data import MarketDataProvider, create_provider
from workers.stock_scanner.outcome_baseline import INDEX_SYMBOL, CloseSeries, Yardsticks, is_us_name
from workers.stock_scanner.outcome_days import HORIZON_DAYS, exchange_day, marked, price_time_on_day, read_by_day
from workers.stock_scanner.outcome_job import LOOKBACK_DAYS, load_index, parse_ts
from workers.stock_scanner.supabase_repo import SupabaseRepository, _every_row

LOGGER = get_logger("stock_scanner.outcome_day_fix")

# How the results were read before the fix: this many hourly bars after the setup's own.
BARS_BEFORE = {"1d": 7, "5d": 35, "20d": 140, "60d": 420}
# Points. A saved figure this close to a recomputed one is the same figure: stored prices are revised a little.
SAME_FIGURE = 0.02
BACKUP_COLUMN = "before_day_fix"
FIGURES = tuple(f"{kind}_{h}" for h in HORIZON_DAYS for kind in ("return", "scan_return", "index_return"))
KEYS = ("id", "symbol", "signal_candle_time", "signal_type", "signal_status")

# What a saved result turned out to be.
LATE_DAY = "late_day"  # read from the next trading day: the only kind the write changes
NO_INDEX = "no_index_price"  # also from the next trading day, but its yardsticks cannot be measured from stored prices
LATE_HOURS = "late_hours"  # the right day, another hour
NO_PRICE = "no_price"  # the right day has no stored price, so the calendar gives no figure
UNEXPLAINED = "unexplained"  # the old count does not reproduce it from the stored prices

Bars = Sequence[tuple[datetime, float | None]]


@dataclass(frozen=True)
class Finding:
    """One saved result that the calendar reads differently."""

    row: Mapping[str, Any]
    horizon: str
    kind: str
    saved: float
    corrected: float | None
    saved_from: datetime | None
    corrected_from: datetime | None


@dataclass(frozen=True)
class Stored:
    """One share's stored bars, sorted once: every bar as the old count took them, and the priced ones."""

    ordered: list[tuple[datetime, float | None]]
    every: list[datetime]
    times: list[datetime]
    closes: list[float]

    @classmethod
    def of(cls, bars: Bars) -> "Stored":
        ordered = sorted(bars, key=lambda bar: bar[0])
        priced = [(at, close) for at, close in ordered if close is not None and close > 0]
        return cls(ordered, [at for at, _ in ordered], [at for at, _ in priced], [close for _, close in priced])


def judge(symbol: str, start: datetime, saved: Mapping[str, Any], bars: Bars | Stored) -> dict[str, tuple[str, float | None, datetime | None, datetime | None]]:
    """For each result length with a saved figure: its kind, the calendar's figure, and when each was read from."""
    stored = bars if isinstance(bars, Stored) else Stored.of(bars)
    ordered, every, times, closes = stored.ordered, stored.every, stored.times, stored.closes
    at_start = bisect_left(times, start)
    entry = closes[at_start] if at_start < len(times) and times[at_start] == start else None
    by_day = read_by_day(saved.get("sample_horizon_bars"))
    verdicts: dict[str, tuple[str, float | None, datetime | None, datetime | None]] = {}
    for horizon, days in HORIZON_DAYS.items():
        figure = saved.get(f"return_{horizon}")
        if figure is None or horizon in by_day:
            continue  # nothing saved (the nightly job reads it when its day comes), or read by the calendar already
        figure = float(figure)
        if entry is None:
            verdicts[horizon] = (UNEXPLAINED, None, None, None)
            continue
        new_at = price_time_on_day(times, symbol, start, days)
        new = None if new_at is None else (closes[bisect_left(times, new_at)] - entry) / entry * 100
        if new is not None and abs(figure - new) <= SAME_FIGURE:
            continue
        # The old count took every bar, priced or not, and gave nothing when that bar had no price.
        old_index = bisect_left(every, start) + BARS_BEFORE[horizon]
        old_at, old_close = ordered[old_index] if old_index < len(ordered) else (None, None)
        old = None if old_close is None or old_close <= 0 else (old_close - entry) / entry * 100
        if old is None or abs(figure - old) > SAME_FIGURE:
            verdicts[horizon] = (UNEXPLAINED, new, old_at, new_at)
        elif new_at is None:
            verdicts[horizon] = (NO_PRICE, None, old_at, None)
        elif exchange_day(symbol, old_at) != exchange_day(symbol, new_at):
            verdicts[horizon] = (LATE_DAY, new, old_at, new_at)
        else:
            verdicts[horizon] = (LATE_HOURS, new, old_at, new_at)
    return verdicts


def findings(rows: Iterable[Mapping[str, Any]], bars_by_symbol: Mapping[str, Bars]) -> list[Finding]:
    found: list[Finding] = []
    stored: dict[str, Stored] = {}
    for row in rows:
        symbol = str(row["symbol"])
        if symbol not in stored:
            stored[symbol] = Stored.of(bars_by_symbol.get(symbol) or [])
        verdicts = judge(symbol, parse_ts(row["signal_candle_time"]), row, stored[symbol])
        for horizon, (kind, corrected, saved_from, corrected_from) in verdicts.items():
            found.append(Finding(row, horizon, kind, float(row[f"return_{horizon}"]), corrected, saved_from, corrected_from))
    return found


def settle(
    found: Sequence[Finding], yardsticks: Yardsticks | None, bars_by_symbol: Mapping[str, Bars]
) -> tuple[list[Finding], dict[str, dict[str, Any]]]:
    """The findings, and by row id the figures to write.

    Only a result read from the wrong day is written, and only with its two yardsticks over the same hours. One
    whose index price or scan average cannot be measured from the stored prices becomes NO_INDEX and is left. A
    share on another market has no yardsticks by design, so its result is corrected alone.
    """
    own: dict[str, CloseSeries] = {}
    settled: list[Finding] = []
    by_row: dict[str, dict[str, Any]] = {}
    for finding in found:
        if finding.kind != LATE_DAY:
            settled.append(finding)
            continue
        row, horizon, symbol = finding.row, finding.horizon, str(finding.row["symbol"])
        scan = held = None
        if is_us_name(symbol):
            if symbol not in own:
                own[symbol] = CloseSeries.build(bars_by_symbol.get(symbol) or [])
            measured = yardsticks.fields(symbol, parse_ts(row["signal_candle_time"]), own[symbol]) if yardsticks else {}
            scan, held = measured.get(f"scan_return_{horizon}"), measured.get(f"index_return_{horizon}")
            if held is None or (scan is None and row.get(f"scan_return_{horizon}") is not None):
                settled.append(replace(finding, kind=NO_INDEX))
                continue
        settled.append(finding)
        change = by_row.setdefault(str(row["id"]), {"sample_horizon_bars": row.get("sample_horizon_bars")})
        change.update({f"return_{horizon}": finding.corrected, f"scan_return_{horizon}": scan, f"index_return_{horizon}": held})
        change["sample_horizon_bars"] = marked(change["sample_horizon_bars"], read_by_day(change["sample_horizon_bars"]) | {horizon}, BARS_BEFORE)
    return settled, by_row


def kept(row: Mapping[str, Any], now: datetime) -> dict[str, Any]:
    """A row's figures as they stand, for `before_day_fix`."""
    return {
        "kept_at": now.isoformat(),
        "figures": {**{name: row.get(name) for name in FIGURES}, "sample_horizon_bars": row.get("sample_horizon_bars")},
    }


def totals(rows: Sequence[Mapping[str, Any]], found: Sequence[Finding]) -> list[str]:
    """The lines of the report: for each result length, how many are saved and what became of them."""
    lines = []
    for horizon in HORIZON_DAYS:
        saved = sum(1 for row in rows if row.get(f"return_{horizon}") is not None)
        mine = [f for f in found if f.horizon == horizon]
        counts = Counter(f.kind for f in mine)
        wrong_day = counts[LATE_DAY] + counts[NO_INDEX]
        late = sorted(abs(f.saved - f.corrected) for f in mine if f.kind in (LATE_DAY, NO_INDEX) and f.corrected is not None)
        share = f"{100 * wrong_day / saved:.1f}%" if saved else "n/a"
        size = f", typical error {median(late):.2f} points, largest {late[-1]:.1f}" if late else ""
        lines.append(
            f"{horizon}: {saved:,} saved. Wrong day: {wrong_day:,} ({share}){size}. "
            f"The write would correct {counts[LATE_DAY]:,} and leave {counts[NO_INDEX]:,} with No index price. "
            f"Also left: right day, other hour {counts[LATE_HOURS]:,}; that day has no price {counts[NO_PRICE]:,}; "
            f"not reproduced {counts[UNEXPLAINED]:,}."
        )
    return lines


def write_rows(path: str, found: Sequence[Finding], changes: Mapping[str, Mapping[str, float | None]]) -> None:
    with open(path, "w", newline="", encoding="utf-8") as handle:
        out = csv.writer(handle)
        out.writerow([
            "symbol", "signal_candle_time", "signal_status", "result", "kind", "changed_by_write", "saved", "corrected",
            "saved_read_from", "corrected_read_from", "scan_saved", "scan_corrected", "index_saved", "index_corrected",
        ])
        for f in found:
            change = changes.get(str(f.row["id"]), {}) if f.kind == LATE_DAY else {}
            out.writerow([
                f.row["symbol"], f.row["signal_candle_time"], f.row["signal_status"], f.horizon, f.kind,
                "yes" if f.kind == LATE_DAY else "no", f.saved, f.corrected,
                f.saved_from.isoformat() if f.saved_from else "", f.corrected_from.isoformat() if f.corrected_from else "",
                f.row.get(f"scan_return_{f.horizon}"), change.get(f"scan_return_{f.horizon}", ""),
                f.row.get(f"index_return_{f.horizon}"), change.get(f"index_return_{f.horizon}", ""),
            ])


def load_rows(repo: SupabaseRepository, with_backup: bool) -> list[dict[str, Any]]:
    columns = ", ".join((*KEYS, *FIGURES, "sample_horizon_bars", *((BACKUP_COLUMN,) if with_backup else ())))
    return _every_row(
        lambda: repo.client.table("signal_outcomes").select(columns).order("signal_candle_time", desc=False).order("id", desc=False)
    )


def load_bars(repo: SupabaseRepository, timeframe: str, rows: Sequence[Mapping[str, Any]]) -> dict[str, Bars]:
    earliest: dict[str, datetime] = {}
    for row in rows:
        symbol, at = str(row["symbol"]), parse_ts(row["signal_candle_time"])
        earliest[symbol] = min(at, earliest.get(symbol, at))
    return {symbol: repo.load_closes_from(symbol, timeframe, start) for symbol, start in earliest.items()}


def yardsticks_for(repo: SupabaseRepository, timeframe: str, provider: MarketDataProvider, start: datetime, now: datetime) -> Yardsticks:
    """The scanned names' closes from stored prices, and the index as the nightly job reads it: one request, as far
    back as the nightly window and no further. With no index read, no US result can be corrected."""
    scanned = {
        ticker.symbol: CloseSeries.build(repo.load_closes_from(ticker.symbol, timeframe, start))
        for ticker in repo.load_active_tickers()
        if is_us_name(ticker.symbol)
    }
    return Yardsticks(scanned, load_index(provider, timeframe, now - timedelta(days=LOOKBACK_DAYS), now), HORIZON_DAYS)


def apply(repo: SupabaseRepository, rows: Sequence[Mapping[str, Any]], changes: Mapping[str, Mapping[str, Any]], now: datetime) -> tuple[int, int]:
    """Keep, then change, the rows in `changes` and no other. Returns (rows kept this run, rows changed this run)."""
    by_id = {str(row["id"]): row for row in rows}
    to_keep = sorted(row_id for row_id in changes if by_id[row_id].get(BACKUP_COLUMN) is None)
    for row_id in to_keep:
        # `is null` again in the write itself: a row kept by an earlier or a parallel run is never kept twice.
        repo.client.table("signal_outcomes").update({BACKUP_COLUMN: kept(by_id[row_id], now)}).eq("id", row_id).is_(BACKUP_COLUMN, "null").execute()
    for row_id, figures in changes.items():
        # Only a row whose figures are kept is changed.
        repo.client.table("signal_outcomes").update(dict(figures)).eq("id", row_id).not_.is_(BACKUP_COLUMN, "null").execute()
    return len(to_keep), len(changes)


def main(argv: Sequence[str] | None = None) -> None:
    parser = argparse.ArgumentParser(description="Report or correct saved results that were read one trading day late.")
    parser.add_argument("step", choices=("report", "write"))
    parser.add_argument("--expect", type=int, help="write only, required: the number of results the report said the write would change")
    parser.add_argument("--out", help="report only: a CSV file for every result found, one a line. Not for a public log.")
    args = parser.parse_args(argv)
    writing = args.step == "write"
    if writing and args.expect is None:
        raise SystemExit("The write step needs --expect N, the number of results the report said it would change. Nothing written.")

    settings = load_settings()
    repo = SupabaseRepository(settings)
    if not repo.enabled:
        raise SystemExit("Supabase is not configured: nothing to read")
    try:
        rows = load_rows(repo, with_backup=writing)
    except Exception as exc:  # noqa: BLE001 - the one expected failure is the missing column
        raise SystemExit(f"Could not read signal_outcomes ({describe_error(exc)}). The write step needs migration 145 applied first.") from None
    bars = load_bars(repo, settings.default_timeframe, rows)
    found = findings(rows, bars)
    late = [f for f in found if f.kind == LATE_DAY]
    now = datetime.now(timezone.utc)
    yardsticks = (
        yardsticks_for(repo, settings.default_timeframe, create_provider(settings.market_data_provider), min(parse_ts(f.row["signal_candle_time"]) for f in late), now)
        if late else None
    )
    found, changes = settle(found, yardsticks, bars)

    for line in totals(rows, found):
        print(line)
    if yardsticks is not None and not yardsticks.has_index:
        print(f"{INDEX_SYMBOL}'s prices were not read this run, so no index figure can be measured again: every US result that was for the wrong day is left as it is.")
    would_change = sum(1 for f in found if f.kind == LATE_DAY)
    wrong_day = would_change + sum(1 for f in found if f.kind == NO_INDEX)
    left = f"{100 * (wrong_day - would_change) / wrong_day:.1f}%" if wrong_day else "none"
    print(f"Of {wrong_day:,} results for the wrong day, the write would change {would_change:,} in {len(changes):,} rows and leave {left} of them.")

    if not writing:
        if args.out:
            write_rows(args.out, found, changes)
            print(f"{len(found):,} results written to {args.out}")
        print(f"Report only: nothing was written. To write, pass --expect {would_change}.")
        return
    if args.expect != would_change:
        raise SystemExit(f"The report said {args.expect:,} results and this run would change {would_change:,}. Nothing written: run the report again.")
    kept_now, changed = apply(repo, rows, changes, now)
    print(f"Kept the figures of {kept_now:,} rows as they were. Changed {would_change:,} results in {changed:,} rows.")


def run() -> None:
    """main(), with no traceback: the log is public."""
    try:
        main()
    except SystemExit:
        raise
    except Exception as exc:  # noqa: BLE001 - said in one line, without the request it failed on
        raise SystemExit(f"Outcome day fix failed: {describe_error(exc)}") from None


if __name__ == "__main__":
    run()
