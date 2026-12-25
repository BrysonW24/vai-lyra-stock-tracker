/**
 * Made-up holdings with made-up prices, for measuring "How your holdings move together" in a browser and for its tests.
 * The two falls of the index are set where the approved drawing has them; nothing here is a real share's price.
 */
import type { TogetherRead } from '@/components/portfolio/TogetherCards';
import type { ClosesBySymbol } from '@/lib/portfolio-lines';
import type { PortfolioHolding } from '@/types/scanner';

const LAST = '2026-12-23';
/** Every weekday from Friday 24 December 2021 to the last one. */
export const DAYS: string[] = [];
for (let at = Date.parse('2021-12-24'); at <= Date.parse(LAST); at += 86_400_000) {
  const day = new Date(at);
  if (day.getUTCDay() % 6 !== 0) DAYS.push(day.toISOString().slice(0, 10));
}
/** The index at a few days, and a straight run between them: down 25% in 2022 and 19% in 2025. */
const KNOTS: Array<[string, number]> = [['2021-12-24', 4700], ['2022-01-03', 4796], ['2022-10-12', 3577], ['2024-01-19', 4839], ['2025-02-19', 6144], ['2025-04-08', 4983], ['2025-06-27', 6173], [LAST, 7000]];
const levelOn = (day: string): number => {
  const next = Math.max(1, KNOTS.findIndex(([knot]) => knot >= day));
  const [[from, low], [to, high]] = [KNOTS[next - 1]!, KNOTS[next]!];
  return low * (high / low) ** ((Date.parse(day) - Date.parse(from)) / (Date.parse(to) - Date.parse(from)));
};
export const INDEX = { dates: DAYS, closes: DAYS.map(levelOn) };
/** One with no fall in it. */
const RISING = { dates: DAYS, closes: DAYS.map((_, at) => 4000 + at) };

/** Ten bad days in New York in the past year, and how far a share that moves with the market fell on each. */
const SHOCKS: Record<string, number> = {
  '2026-02-06': -2.4, '2026-03-12': -3.2, '2026-04-21': -2.1, '2026-05-14': -1.9, '2026-06-03': -2.5, '2026-06-24': -1.8, '2026-07-13': -4.2, '2026-08-17': -2.8, '2026-09-16': -2.6, '2026-10-23': -1.7,
};

export interface Made {
  symbol: string;
  aud: number;
  /** How much of the index's moves it takes. */
  beta: number;
  /** Prices are held from here. */
  from?: string;
  /** The last day there is a price for. */
  until?: string;
  /** No worth today, or closes that could not be read. */
  worth?: null;
  read?: null;
}

function closesOf({ symbol, beta, from = '', until = LAST, read }: Made, place: number): ClosesBySymbol[string] {
  if (read === null) return null;
  const asx = symbol.endsWith('.AX');
  let own = 0;
  const all = DAYS.map((day, at) => {
    // The ASX has New York's day the next morning.
    const shock = SHOCKS[asx ? (DAYS[at - 1] ?? '') : day] ?? 0;
    const small = ((at * 7 + place * 5) % 11) / 20 - 0.25;
    own += day >= '2025-12-23' ? (shock ? shock * beta * (1 + ((at + place) % 5) / 10) : small) : 0;
    return [day, 50 * (levelOn(day) / 4700) ** beta * Math.exp(own / 100)] as const;
  }).filter(([day]) => day >= from && day <= until);
  return { dates: all.map(([day]) => day), closes: all.map(([, close]) => close), lastDayFinished: true };
}

const RATE = 1.5;
export function made(names: Made[], index: TogetherRead['market']['indices']['USD'] = INDEX): { holdings: PortfolioHolding[]; read: TogetherRead } {
  return {
    holdings: names.map(({ symbol, aud, worth }) => {
      const currency = symbol.endsWith('.AX') ? 'AUD' : 'USD';
      return { symbol, companyName: symbol, quantity: 10, averageBuyPrice: 50, currentPrice: worth === null ? null : 50, marketValue: worth === null ? null : currency === 'AUD' ? aud : aud / RATE, currency } as unknown as PortfolioHolding;
    }),
    read: {
      closes: Object.fromEntries(names.map((name, place) => [name.symbol, closesOf(name, place)])),
      market: { audPerUsd: RATE, indices: { USD: index, AUD: { dates: DAYS, closes: DAYS.map(() => 8000) } } },
    },
  };
}

export const FOUR: Made[] = [
  { symbol: 'HLA.AX', aud: 32_830, beta: 0.4 },
  { symbol: 'NWRQ', aud: 23_330, beta: 1.6 },
  { symbol: 'KTE.AX', aud: 17_280, beta: 0.2 },
  { symbol: 'WMW.AX', aud: 12_960, beta: 0.6 },
];
const FIVE_MORE: Made[] = [
  { symbol: 'OAKQ', aud: 12_300, beta: 1.2 },
  { symbol: 'BRN.AX', aud: 7_300, beta: 0.5 },
  // As long as an ASX name comes, for the first column.
  { symbol: 'VHDQ.AX', aud: 6_200, beta: 0.9 },
  { symbol: 'MWM.AX', aud: 4_100, beta: 0.3 },
  { symbol: 'TRR.AX', aud: 2_300, beta: 0.2 },
];
export const NEW_SHARE: Made = { symbol: 'VGQ.AX', aud: 4_100, beta: 0.8, from: '2026-11-03' };
export const QUIET: Made = { symbol: 'WBQ', aud: 2_300, beta: 0.8, until: '2025-08-27' };

/** One of each state the drawing has. `read` is undefined while it loads and null when it failed. */
export const STATES: Array<{ name: string; names: Made[]; read?: 'loading' | 'failed'; index?: TogetherRead['market']['indices']['USD']; limitPct?: number }> = [
  { name: 'drawn', names: FOUR, limitPct: 20 },
  { name: 'one', names: FOUR.slice(0, 1), limitPct: 20 },
  { name: 'nine', names: [...FOUR, ...FIVE_MORE], limitPct: 20 },
  { name: 'left out', names: [...FOUR, ...FIVE_MORE.slice(0, 3), NEW_SHARE, QUIET] },
  { name: 'late', names: FOUR.map((name, at) => (at > 1 ? { ...name, until: '2026-12-16' } : name)) },
  { name: 'one left', names: [FOUR[0]!, NEW_SHARE] },
  { name: 'too few days', names: [{ ...NEW_SHARE, aud: 9_000 }, { ...NEW_SHARE, symbol: 'GYQ.AX', from: '2026-11-17' }] },
  { name: 'too little money', names: [FOUR[0]!, { ...NEW_SHARE, aud: 41_760 }] },
  { name: 'no fall', names: FOUR, index: RISING },
  { name: 'thirty', names: Array.from({ length: 30 }, (_, at) => ({ symbol: `${String.fromCharCode(65 + (at % 26))}${at < 26 ? 'QX' : 'QZ'}.AX`, aud: 9_000 - at * 250, beta: 0.2 + (at % 7) / 5 })) },
  { name: 'loading', names: FOUR, read: 'loading' },
  { name: 'failed', names: FOUR, read: 'failed' },
];
