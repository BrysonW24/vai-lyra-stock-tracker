import 'server-only';
import { colourSymbols, goalColour, type GoalColour } from '@/lib/goal-colour';
import { readDailyCloses } from '@/lib/market/daily-closes';
import { convert, currencyOf, type FxRates } from '@/lib/portfolio-totals';
import type { PortfolioHolding } from '@/types/scanner';

/** Home waits this long for the closes and no longer. Past it there is no colour on this visit, and the next one reads what was kept. */
export const COLOUR_WAIT_MS = 3_000;
/** A book with more names than this is not read on Home's own time. */
const MOST_NAMES = 60;

/**
 * Whether the reader's shares have been going backwards, read before Home is drawn so the goal card holds still.
 * A year of public daily closes for each share held, by ticker alone: the same read the Portfolio lines make, kept
 * for hours once a day has finished. Null when it could not be read in time: no colour then, and never a guess.
 */
export async function readGoalColour(
  { holdings, fx, baseCurrency, today }: { holdings: PortfolioHolding[]; fx: FxRates | null; baseCurrency: string | null; today: string },
  read: typeof readDailyCloses = readDailyCloses,
  waitMs = COLOUR_WAIT_MS,
): Promise<GoalColour | null> {
  try {
    const symbols = colourSymbols(holdings);
    if (symbols.length === 0) return { state: 'neutral' };
    if (symbols.length > MOST_NAMES) return null;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const late = new Promise<null>((resolve) => {
      timer = setTimeout(() => resolve(null), waitMs);
    });
    const series = await Promise.race([Promise.all(symbols.map((symbol) => read(symbol, '1y').catch(() => null))), late]);
    clearTimeout(timer);
    if (!series) return null;
    const closes = Object.fromEntries(symbols.map((symbol, at) => [symbol, series[at]]));
    // One rate a currency into the reader's own, the same at both ends of a month. With no currency saved, the first share's.
    const into = baseCurrency ?? currencyOf(holdings.find((holding) => symbols.includes(holding.symbol))!);
    return goalColour(holdings, closes, (currency) => convert(1, currency, into, fx), today);
  } catch {
    return null;
  }
}
