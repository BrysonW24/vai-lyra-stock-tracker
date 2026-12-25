'use client';

import type { ReactNode } from 'react';
import { BarChart3 } from 'lucide-react';
import { MoveBars, seriesSlots, type MoveBar } from '@/components/ScreenKitCharts';
import { SKELETON } from '@/components/phone/Figure';
import { bookMoveSources } from '@/components/simple/SimpleBook';
import { SimpleSection } from '@/components/simple/SimpleSection';
import { barsThatFit, holdingMoves, leftOutLine } from '@/components/simple/holding-moves';
import { useHomeBook } from '@/components/simple/use-home-book';
import { formatWholeCurrency } from '@/lib/format';
import { moveDayWords } from '@/lib/home-words';
import { RATES_CREDIT } from '@/lib/market/aud-per-usd';
import { bookOf, currencyOf, splitUnresolved } from '@/lib/portfolio-totals';
import { priceSources } from '@/lib/price-as-of';
import type { DashboardData } from '@/types/scanner';

/**
 * The card's room, the same in every state so nothing under it moves: five rows of bars (28px each, 4px between), then
 * four short lines for where the figures are from. A book of more than five names has its four largest moves and one
 * bar for the rest.
 */
export const MOVED_ROWS = 5;

/** "+A$410", "-A$115", and "A$0" with no sign for a move under half a dollar. */
function signedMoney(value: number, currency: string): string {
  const whole = Math.round(value);
  return `${whole > 0 ? '+' : whole < 0 ? '-' : ''}${formatWholeCurrency(Math.abs(value), currency)}`;
}

/**
 * The two lines the European Central Bank's terms ask for beside a figure that uses its rate: the bank named as the
 * source, with the rate's day, and that Lyra worked the rate out. "Rate of 24 Dec", or "Rate read 10 Dec" when only
 * the day it was read is known.
 */
export function rateCredit(asOf: string): string[] {
  return [`Rate ${asOf.startsWith('read ') ? asOf : `of ${asOf}`}: ${RATES_CREDIT.name}`, RATES_CREDIT.workedShort];
}

/** The card with its fixed room: one line under the name, the rows, the lines at the foot. */
function MovedCard({ day, foot, children }: { day: string; foot?: Array<string | null>; children: ReactNode }) {
  return (
    <SimpleSection title="What moved your portfolio" icon={BarChart3} sub={<span data-moved-day className="block truncate">{day}</span>}>
      <div className="grid gap-[8px] py-1">
        <div data-moved-rows className="h-[156px] overflow-hidden">{children}</div>
        <div data-moved-foot className="h-[64px] overflow-hidden text-xs leading-[16px] text-ink-3">
          {(foot ?? []).filter(Boolean).map((line) => <p key={line} className="truncate">{line}</p>)}
        </div>
      </div>
    </SimpleSection>
  );
}

/** Before the prices are in: the rows as grey bars, in the room the real ones take. */
function Reading({ words }: { words: string }) {
  return (
    <MovedCard day={words}>
      <div aria-busy="true" className="grid gap-[4px]">
        {Array.from({ length: MOVED_ROWS }, (_, row) => <span key={row} data-skeleton aria-hidden className={`block h-[28px] ${SKELETON}`} />)}
        <span className="sr-only">{words}</span>
      </div>
    </MovedCard>
  );
}

/**
 * "What moved your portfolio" on Home, as home-v3.html draws it (the founder approved it on 24 Dec 2026): one bar a
 * holding, in the total's own money, the largest lift first. The dot before a name is the colour the holding has on
 * Portfolio. Every bar comes from the same read and the same moves as the first card's own change, so they add up to it.
 *
 * The day is on the line under the name, not in it: it is not known until the prices are, and a name that changed
 * would move the card. That line says "Today", the session's day, or that each holding's own latest session is used
 * when they differ (Sydney and New York). The foot says where the prices are from; when an exchange rate was used, its
 * day, the bank it is from and that Lyra worked it out; and who has no bar and why. A holding with no move is never drawn as unmoved. A bar is grey when its
 * figure prints as nought, or when the holding's share count could not be checked against splits, which the foot says.
 *
 * Drawn for anyone who owns something, at one height. For someone who owns nothing there is no card. Where only this
 * browser knows what is owned, the card is sent with the page and the early script's word shows or hides it before
 * the first paint (see globals.css), so its room is there from the start.
 */
export function SimpleMoved({ data, now }: { data: DashboardData; /** The moment the day's words are worked out at. Left out, it is now. */ now?: Date }) {
  const { soloMode, local, localRead, visibleQuotes, holdings, deviceCurrency, reading } = useHomeBook(data);
  const serverIsTruth = !soloMode && data.generatedFrom === 'supabase';
  if (data.unavailable) return null;

  // Only this browser knows what is held: the early script's word decides before the first paint.
  if (!localRead) return <div data-setup-if="holds"><Reading words="Loading your portfolio" /></div>;
  // The reader's own holdings only: the server's for an account, else this browser's. Never a sample book.
  if (!serverIsTruth && !local?.length) return null;
  if (holdings.length === 0) return null;
  if (reading) return <Reading words="Reading prices" />;

  // The same total, in the same currency, as the first card works out.
  const own = { ...data, baseCurrency: data.baseCurrency ?? deviceCurrency };
  const counted = holdings.filter((holding) => !splitUnresolved(holding));
  const book = bookOf(own, counted);
  const quotes = soloMode ? visibleQuotes : {};
  const { moves, leftOut, names, doubted } = holdingMoves(own, holdings, quotes, book);
  const missing = leftOutLine(leftOut, doubted);
  if (moves.length === 0) {
    return (
      <MovedCard day="Latest session" foot={[missing]}>
        <p className="text-sm text-ink-2">No move was read for your holdings.</p>
      </MovedCard>
    );
  }

  const slots = seriesSlots(names);
  const { own: bars, rest } = barsThatFit(moves, MOVED_ROWS);
  // Grey, as the first card's figure is: a move that prints as nought, and one whose share count was not checked against splits.
  const plain = (money: number, symbols: string[]) => Math.round(money) === 0 || symbols.some((symbol) => doubted.includes(symbol));
  const rows: MoveBar[] = bars.map(({ symbol, money }) => ({ name: symbol, value: money, text: signedMoney(money, book.currency), slot: slots.get(symbol), plain: plain(money, [symbol]) }));
  if (rest) rows.push({ name: `${rest.count} others`, value: rest.money, text: signedMoney(rest.money, book.currency), slot: 'other', plain: plain(rest.money, rest.symbols) });

  const read = holdings.filter((holding) => moves.some((move) => move.symbol === holding.symbol));
  const when = moveDayWords(bookMoveSources(data, read, quotes), now);
  const day = when === 'today' ? 'Today' : when.startsWith('on ') ? `On ${when.slice(3)}` : "Each holding's latest session";
  // A rate was used when a bar is for a holding priced in another currency than the total.
  const converted = own.fx && read.some((holding) => currencyOf(holding) !== book.currency);

  return (
    <MovedCard day={day} foot={[`Prices: ${priceSources(read)}`, ...(converted ? rateCredit(own.fx!.asOf) : []), missing]}>
      <MoveBars rows={rows} label="What each holding added or took, in money" />
    </MovedCard>
  );
}
