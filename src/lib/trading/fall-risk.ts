import { tradingCurrency } from '@/lib/fx';
import { recentCloses } from '@/lib/live-signals';
import { riskLine, type PaperRisk } from './paper-risk';

/** The prices behind a score are already kept, so this is short. It only stops Home waiting on a source that is slow. */
const WAIT_MS = 1_500;
const YEAR = 365;

/**
 * "What could go wrong" for a card that can't wait on every source: the biggest fall in the past year, in the words
 * the pretend trade's sheet uses. It comes from the closes the name was scored on, so nothing new is asked for. The
 * sheet may name something nearer, such as results due. When the closes can't be read it says so, never that all is clear.
 */
export async function readFallRisk(symbol: string, today: string): Promise<PaperRisk> {
  const currency = tradingCurrency(symbol);
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<null>((done) => { timer = setTimeout(() => done(null), WAIT_MS); });
  const closes = currency ? await Promise.race([recentCloses(symbol, YEAR).catch(() => null), late]) : null;
  clearTimeout(timer);
  const points = (closes ?? []).flatMap(({ day, close }) => (close === null ? [] : [{ date: day, value: close }]));
  return riskLine({ results: null, today, checkDay: null, year: null, sale: null, prices: currency && points.length > 1 ? { currency, points } : null });
}
