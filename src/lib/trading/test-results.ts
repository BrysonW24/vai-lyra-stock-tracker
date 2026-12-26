/**
 * The pretend trades whose day 5, 20 or 60 result came in this week, for "Next for you" on Home. Pure.
 * Only a result the nightly job has saved is here: a check whose day has come and has no figure yet gives nothing.
 */
import { daysBetween } from '@/lib/goal';
import { localDayIso } from '@/lib/local-day';
import { FUND_NAMES } from '@/lib/loop/trades';
import type { PretendTrade, ResultDays } from './pretend-trades';

/** A result is news for the week after its day. The job saves it a night or more later, never on the day itself. */
const NEWS_DAYS = 7;

export interface TestResult {
  /** The trade's own id, for its page. The address names no stock. */
  id: string;
  symbol: string;
  days: ResultDays;
  /** The day the result is for, on the stock's own exchange (YYYY-MM-DD). */
  day: string;
  /** Percent, on the one decimal place the pages print. */
  pct: number;
  /** The fund over the same days, or null when its price could not be read. */
  fundPct: number | null;
  /** The fund it is measured against. Null when the trade kept none that has a name. */
  fund: string | null;
}

const oneDecimal = (value: number) => Number(value.toFixed(1)) || 0;

/** Newest first. A trade sold by the day of a check has none there: the share went on, and the pretend money did not. */
export function testResults(trades: readonly PretendTrade[], now: Date): TestResult[] {
  const today = localDayIso(now);
  return trades
    .flatMap((trade) =>
      trade.steps.flatMap(({ days, dueOn, move }): TestResult[] => {
        const since = dueOn === null ? null : daysBetween(dueOn, today);
        if (!move || dueOn === null || since === null || since < 0 || since > NEWS_DAYS || (trade.sold && trade.sold.on <= dueOn)) return [];
        return [{
          id: trade.id,
          symbol: trade.symbol,
          days,
          day: dueOn,
          pct: oneDecimal(move.pct),
          fundPct: move.indexPct === null ? null : oneDecimal(move.indexPct),
          fund: trade.indexSymbol ? (FUND_NAMES[trade.indexSymbol] ?? null) : null,
        }];
      }),
    )
    .sort((a, b) => b.day.localeCompare(a.day));
}
