"""
Emerging Winner outcome-maturation job - the loop-closer the shadow-live design has been waiting
for. Nightly it walks the immutable predictions ledger, fetches each name's daily bars since the
prediction date, and writes the matured 12-month first-touch outcome (with the option-4 conjuncts,
still_listed + liquidity_grew) into `emerging_winner_outcomes`.

Why this is the single most important standing worker for the model family: every matured pair is
a REAL training row and a REAL calibration point. At >= 200 matured outcomes
`dataset.load_training_dataset` auto-upgrades training from the historical backtest corpus to live
point-in-time ledger rows; at >= 20, `monitor.model_health` starts scoring live calibration - the
evidence the founder-gated surfacing promotion actually requires. Until this job had shipped, both
gates were structurally unreachable.

Label discipline is identical to the backtest corpus (history_source.label_forward): first-touch
+100%/-80% over 252 trading days from the entry bar's close, ruin checked before win on the same
bar, immature windows are NOT labels, a series that goes dark mid-window is the delisting proxy.
Barrier-resolved rows are written immediately; unresolved rows wait (upsert refines nothing until
there is something honest to write).

Taking turns: reading a company's price history takes over half a second and the ledger names about 300
more companies a night, so reading all of them every night outgrew the job's 30 minutes (Dec 2026). Each
night reads the next NAMES_A_NIGHT companies in ticker order, from where the last run stopped, so the ones
unchecked longest always come first. Outcomes and the place reached are saved every SAVE_EVERY companies.
Waiting a turn loses nothing: the label is worked out from the whole price path, whenever it is read.

Run: python -m workers.emerging_winner.outcome_job (scheduled by nightly-maintenance.yml).
Demo-safe: no Supabase configured = clean no-op.
"""
from __future__ import annotations

import datetime as dt
import logging
import os
import sys
import time
from typing import Callable

from . import history_source as hs
from .dataset import HORIZON_TRADING_DAYS
from .repo import EmergingWinnerRepo

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s %(message)s")
logger = logging.getLogger("emerging_winner.outcome_job")

# Ledger predictions younger than this cannot possibly have a resolved window worth checking daily
# bars for - skip the fetch entirely (a +100% first touch CAN resolve any time, so keep it short).
MIN_AGE_DAYS_TO_CHECK = 7
# About 6 minutes at the 0.6 seconds a company measured on 24 and 25 Dec 2026, and twice the 300 companies a
# night adds, so every company's turn comes round.
NAMES_A_NIGHT = 600
SAVE_EVERY = 50
# Never past the job's 26th minute of 30 (EW_JOB_STARTED, set by nightly-maintenance.yml), however long scoring
# took, nor longer than 10 minutes in all.
MARK_SECONDS = 10 * 60
JOB_SECONDS = 26 * 60
# This many companies in a row that Yahoo would not answer for: it is refusing, so stop for the night.
REFUSALS_IN_A_ROW = 10


def mature_prediction(predicted_at: str, bars: list, *, data_end: str) -> dict | None:
    """Pure: one prediction + its daily bars -> the outcome row fields, or None while immature.

    Entry = the close of the last bar on/before the prediction date (the price the market printed
    when the prediction was logged); forward path = closes after it. Delegates the whole label to
    history_source.label_forward so live maturation and the backtest corpus can never use different
    label maths."""
    day = str(predicted_at)[:10]
    idx = hs.bar_index_at(bars, day)
    if idx is None or not bars[idx].close:
        return None
    outcome = hs.label_forward(bars, idx, horizon=HORIZON_TRADING_DAYS, data_end=data_end)
    if outcome is None or outcome.get("immature"):
        return None
    # An unresolved-but-not-dark window (barrier 'neither', window incomplete) is also immature.
    if outcome["barrier_hit"] == "neither" and outcome["fwd_bars"] < HORIZON_TRADING_DAYS \
            and outcome["still_listed"] is not False:
        return None
    entry = bars[idx].close
    forward = [b.close for b in bars[idx + 1: idx + 1 + HORIZON_TRADING_DAYS] if b.close]
    fwd_ret = round((forward[-1] / entry - 1.0) * 100.0, 2) if forward else None
    return {
        "horizon_days": HORIZON_TRADING_DAYS,
        "entry_price": round(entry, 6),
        "forward_return_pct": fwd_ret,
        "barrier_hit": outcome["barrier_hit"],
        "still_listed": outcome["still_listed"],
        "liquidity_grew": outcome["liquidity_grew"],
        "matured_at": data_end,
    }


def tonights_names(names: list[str], after: str) -> list[str]:
    """The companies to read tonight: those after the last one read, in ticker order, then round to the start."""
    ordered = sorted(names)
    return ([n for n in ordered if n > after] + [n for n in ordered if n <= after])[:NAMES_A_NIGHT]


def seconds_left(job_started: str, now: float) -> float:
    """How long marking may take, given when the whole job started (seconds since 1970, or empty by hand)."""
    try:
        return min(MARK_SECONDS, float(job_started) + JOB_SECONDS - now)
    except ValueError:
        return MARK_SECONDS


def mark(
    repo: EmergingWinnerRepo,
    todo: dict[str, list[dict]],
    after: str,
    today: str,
    keep_place: Callable[[str], None],
    stop_at: float,
    clock: Callable[[], float] = time.monotonic,
) -> tuple[int, int]:
    """Read tonight's companies and save what has matured. Returns (companies read, outcomes written).

    `keep_place` is told the last company dealt with, only once its outcomes are saved. One that Yahoo has
    nothing for, or whose prices cannot be labelled, waits for its next turn: it never holds up the rest."""
    names = tonights_names(list(todo), after)
    rows: list[dict] = []
    read = written = refused = 0
    for position, symbol in enumerate(names, start=1):
        if clock() >= stop_at:
            logger.warning("outcomes: out of time after %d of tonight's %d companies; the next run goes on from there", read, len(names))
            break
        bars = hs.fetch_yfinance_history(symbol)
        hs.polite_sleep(0.2)
        read = position
        refused = refused + 1 if bars is None else 0
        try:
            for prediction in todo[symbol] if bars else []:
                outcome = mature_prediction(str(prediction.get("predicted_at")), bars, data_end=today)
                if outcome is not None:
                    rows.append({"prediction_id": prediction.get("id"), "symbol": symbol, **outcome})
        except Exception as exc:  # noqa: BLE001 - one company's odd prices must not stop the night
            logger.warning("outcomes: %s could not be labelled (%s)", symbol, type(exc).__name__)
        if position % SAVE_EVERY == 0:
            written += repo.save_outcomes(rows)
            rows = []
            keep_place(symbol)
        if refused == REFUSALS_IN_A_ROW:
            print(f"::warning::Yahoo gave no prices for {refused} companies in a row, so marking past picks stopped early.")
            break
    if read % SAVE_EVERY:
        written += repo.save_outcomes(rows)
        keep_place(names[read - 1])
    return read, written


def main() -> int:
    repo = EmergingWinnerRepo()
    if not repo.enabled:
        logger.info("Supabase not configured - demo mode, nothing to mature.")
        return 0

    # Not set up is not broken: until the ledger exists and someone has turned the engine on, there
    # is nothing to mature. The schema-drift job still reports the missing tables.
    if os.environ.get("EW_REAL_UNIVERSE") != "1" and repo.ledger_missing():
        print("::notice::Emerging Winner outcomes skipped: the ledger tables are not applied (migrations 056 + 057).")
        return 0

    today = dt.datetime.now(dt.timezone.utc).date()
    # The whole ledger, not the newest 1000: matured rows are the OLD ones.
    cutoff = (today - dt.timedelta(days=MIN_AGE_DAYS_TO_CHECK)).isoformat() + "T23:59:59Z"
    predictions = repo.fetch_predictions_before(cutoff)
    have_outcome = {str(o.get("prediction_id")) for o in repo.fetch_outcomes(limit=1_000_000)}
    todo = [p for p in predictions
            if str(p.get("id")) not in have_outcome
            and (today - dt.date.fromisoformat(str(p.get("predicted_at"))[:10])).days >= MIN_AGE_DAYS_TO_CHECK]
    if not todo:
        logger.info("outcomes: nothing to mature (%d predictions, %d already matured)",
                    len(predictions), len(have_outcome))
        return 0

    by_symbol: dict[str, list[dict]] = {}
    for p in todo:
        symbol = str(p.get("symbol") or "").upper()
        if symbol:
            by_symbol.setdefault(symbol, []).append(p)

    after = repo.marking_place()
    run_id = repo.start_marking()
    try:
        stop_at = time.monotonic() + seconds_left(os.environ.get("EW_JOB_STARTED", ""), time.time())
        read, written = mark(repo, by_symbol, after, today.isoformat(), lambda last: repo.keep_marking_place(run_id, last), stop_at)
    except Exception:
        repo.finish_marking(run_id, "failed")
        raise
    repo.finish_marking(run_id, "success")
    logger.info("outcomes: read %d of %d companies with a pick still open -> %d matured rows written",
                read, len(by_symbol), written)
    return 0


if __name__ == "__main__":
    sys.exit(main())
