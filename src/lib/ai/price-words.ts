/** One scanned name's price, its move and the day of each, in the words every answer in Ask draws them with. Pure. */
import { formatSignedPercent } from '@/lib/format';
import { tradingCurrency } from '@/lib/fx';
import { dayOfMove, moveWithDay } from '@/lib/home-words';
import { dayInWords } from '@/lib/local-day';
import { markPrice } from '@/lib/mark-price';
import { moneyNamed } from '@/lib/money-named';
import { priceDayOf, priceSources } from '@/lib/price-as-of';
import type { SignalRow } from '@/types/scanner';

export interface PriceWords {
  price: string;
  move: { text: string; tone: 'up' | 'down' | 'flat' };
  /** "Yahoo Finance, Wed 23 Dec". Left out when there is no price. */
  from?: string;
}

/** "on Wednesday" as a row has room for it beside a name at 320: "Wed". An older day is its date alone, "11 Dec". */
const shortDay = (when: string | null) => when?.replace(/^on /, '').replace(/^(\w{3})\w*day$/, '$1').replace(/^\w{3} (?=\d)/, '') ?? null;

export function priceWords(signal: SignalRow, now?: Date): PriceWords {
  const move = signal.priceChange1d;
  const price = markPrice(signal);
  if (!(price > 0)) return { price: 'No price', move: { text: 'Not read today', tone: 'flat' } };
  const known = Number.isFinite(move) ? moveWithDay(formatSignedPercent(move), shortDay(dayOfMove(signal, now))) : null;
  const day = priceDayOf(signal);
  return {
    price: moneyNamed(price, tradingCurrency(signal.symbol)),
    move: known ? { text: known.text, tone: !known.known ? 'flat' : move > 0 ? 'up' : move < 0 ? 'down' : 'flat' } : { text: 'Move not read', tone: 'flat' },
    from: `${priceSources([{}])}, ${day ? dayInWords(day) : 'its day was not read'}`,
  };
}
