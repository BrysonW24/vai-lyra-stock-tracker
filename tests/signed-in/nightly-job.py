"""
The nightly outcome job, run whole and as it is (workers/stock_scanner/outcome_job.py), for nightly-result.loop.ts.

Two things are put in its place and nothing else: the clock, which reads NIGHT, and the yfinance package, which answers
with the made-up days in nightly-prices.json. Its own code asks for the open trades, reads the days, works out the
results and writes them. So this does not show that Yahoo answers, or that the real database takes the write.

It talks to the stand-in for Supabase on this machine and refuses any other address.
"""
import json
import os
import sys
from datetime import datetime, timezone
from pathlib import Path
from types import SimpleNamespace

import pandas as pd

STAND_IN = "http://127.0.0.1:24399"
# Wed 6 Jan 2027, 5:05pm in New York: the time the job is set for (nightly-maintenance.yml), nine trading days after the buy.
NIGHT = datetime(2027, 1, 6, 22, 5, tzinfo=timezone.utc)
HERE = Path(__file__).resolve().parent
DAYS = json.loads((HERE / "nightly-prices.json").read_text())["days"]
NO_PRICE = (float("nan"),) * 3


class Ticker:
    def __init__(self, symbol: str) -> None:
        self.days = DAYS.get(symbol, {})

    def history(self, start: str | None = None, **_: object) -> pd.DataFrame:
        days = [day for day in sorted(self.days) if start is None or day >= start]
        bars = [self.days[day] or NO_PRICE for day in days]
        columns = {name: [float(bar[place]) for bar in bars] for place, name in enumerate(("Low", "High", "Close"))}
        index = pd.DatetimeIndex([pd.Timestamp(day, tz="America/New_York") for day in days])
        return pd.DataFrame({**columns, "Stock Splits": [0.0] * len(days)}, index=index)


class Night(datetime):
    @classmethod
    def now(cls, tz=None):
        return NIGHT.astimezone(tz)


def main() -> None:
    if os.environ.get("SUPABASE_URL") != STAND_IN:
        raise SystemExit(f"nightly-job.py writes to the stand-in only: SUPABASE_URL has to be {STAND_IN}")
    sys.path.insert(0, str(HERE.parents[1]))
    sys.modules["yfinance"] = SimpleNamespace(Ticker=Ticker)
    from workers.stock_scanner import call_outcomes, outcome_job, paper_idea_levels, paper_idea_outcomes

    for module in (outcome_job, call_outcomes, paper_idea_outcomes, paper_idea_levels):
        module.datetime = Night
    outcome_job.main()


if __name__ == "__main__":
    main()
