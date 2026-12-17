/** The book a Solo reader's browser sends with a question, cleaned before anything reads it. */
import type { SoloDeviceContext } from '@/lib/ai/chat-context';

const SYMBOL_RE = /^[A-Z0-9.-]{1,12}$/;
const SOLO_CURRENCIES = new Set(['AUD', 'USD', 'GBP', 'EUR', 'CAD', 'NZD']);

function boundedNumber(value: unknown, min: number, max: number): number | undefined {
  const number = Number(value);
  return Number.isFinite(number) && number >= min && number <= max ? number : undefined;
}

/** Treat browser-local context as hostile request input: whitelist fields, cap rows and ranges. */
export function sanitiseSoloContext(input: unknown): SoloDeviceContext | null {
  if (!input || typeof input !== 'object') return null;
  const raw = input as Record<string, unknown>;
  // The reader kept their book on the device for this question: nothing else in the object is read.
  if (raw.withheld === true) return { withheld: true, holdings: [], watchlist: [] };
  const holdings = Array.isArray(raw.holdings)
    ? raw.holdings
        .slice(0, 30)
        .map((item) => {
          if (!item || typeof item !== 'object') return null;
          const row = item as Record<string, unknown>;
          const symbol = String(row.symbol ?? '').toUpperCase().trim();
          const quantity = boundedNumber(row.quantity, 0.000001, 1_000_000_000);
          const averageBuyPrice = boundedNumber(row.averageBuyPrice, 0, 100_000_000);
          return SYMBOL_RE.test(symbol) && quantity !== undefined && averageBuyPrice !== undefined
            ? { symbol, quantity, averageBuyPrice, ...(row.split === 'unchecked' || row.split === 'unclear' ? { split: row.split } : {}) }
            : null;
        })
        .filter((item): item is SoloDeviceContext['holdings'][number] => item !== null)
    : [];
  const watchlist = Array.isArray(raw.watchlist)
    ? raw.watchlist
        .slice(0, 30)
        .map((item) => {
          if (!item || typeof item !== 'object') return null;
          const row = item as Record<string, unknown>;
          const symbol = String(row.symbol ?? '').toUpperCase().trim();
          const targetBuyPrice = boundedNumber(row.targetBuyPrice, 0.000001, 100_000_000);
          const level = row.level === 'adjusted' || row.level === 'before_split' || row.level === 'unavailable' ? row.level : null;
          return SYMBOL_RE.test(symbol) ? { symbol, ...(targetBuyPrice ? { targetBuyPrice } : {}), ...(level ? { level } : {}) } : null;
        })
        .filter((item): item is SoloDeviceContext['watchlist'][number] => item !== null)
    : [];

  let capital: SoloDeviceContext['capital'];
  if (raw.capital && typeof raw.capital === 'object') {
    const source = raw.capital as Record<string, unknown>;
    const currency = String(source.baseCurrency ?? '').toUpperCase().trim();
    const primaryOutcome = String(source.primaryOutcome ?? '').trim().slice(0, 80);
    capital = {
      ...(SOLO_CURRENCIES.has(currency) ? { baseCurrency: currency } : {}),
      ...(boundedNumber(source.cashAvailable, 0, 1_000_000_000_000) !== undefined
        ? { cashAvailable: boundedNumber(source.cashAvailable, 0, 1_000_000_000_000) }
        : {}),
      ...(boundedNumber(source.monthlyContribution, 0, 1_000_000_000) !== undefined
        ? { monthlyContribution: boundedNumber(source.monthlyContribution, 0, 1_000_000_000) }
        : {}),
      ...(boundedNumber(source.maxPositionSizePct, 0, 100) !== undefined
        ? { maxPositionSizePct: boundedNumber(source.maxPositionSizePct, 0, 100) }
        : {}),
      ...(primaryOutcome ? { primaryOutcome } : {}),
    };
  }

  return { holdings, watchlist, ...(capital ? { capital } : {}) };
}

/** The held and watched names in a device book the reader sent; none when they withheld it or sent nothing. */
export function deviceBookNames(context: SoloDeviceContext | null | undefined): string[] {
  if (!context || context.withheld) return [];
  return [...context.holdings.map((holding) => holding.symbol), ...context.watchlist.map((row) => row.symbol)];
}
