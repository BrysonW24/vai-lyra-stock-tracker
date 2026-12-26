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
import type { DashboardData, PortfolioHolding } from '@/types/scanner';

/** The most rows the card draws. A book of more names has its four largest moves and one bar for the rest. */
export const MOVED_ROWS = 5;

/** A row of bars, the space between two, the space above the foot, and a line of the foot, in px. */
const ROW = 28;
const BETWEEN = 4;
const ABOVE_FOOT = 8;
const FOOT_LINE = 16;

/** How many rows of bars and lines at the foot a card is drawn with. */
type Room = { rows: number; lines: number };

/**
 * The room a book needs once every price is read, known from its names alone: a row for each, one line for where the
 * prices are from, and two more for the exchange rate when the shares are in more than one currency.
 */
export function roomFor(holdings: PortfolioHolding[]): Room {
  const names = new Set(holdings.map((holding) => holding.symbol)).size;
  const currencies = new Set(holdings.map(currencyOf)).size;
  return { rows: Math.min(names, MOVED_ROWS), lines: currencies > 1 ? 3 : 1 };
}

const heightOf = ({ rows, lines }: Room) => rows * (ROW + BETWEEN) - BETWEEN + ABOVE_FOOT + lines * FOOT_LINE;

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

/**
 * The card: one line under the name, the rows, the lines at the foot. It is as tall as what it holds. `kept` is the
 * room it had while the prices were read, which it never drops below when they arrive, so nothing under it moves.
 */
function MovedCard({ day, foot, kept, children }: { day: string; foot: ReactNode; kept?: Room; children: ReactNode }) {
  return (
    <SimpleSection title="What moved your portfolio" icon={BarChart3} sub={<span data-moved-day className="block truncate">{day}</span>}>
      <div className="py-1">
        <div data-moved-body className="grid content-start gap-[8px]" style={kept ? { minHeight: heightOf(kept) } : undefined}>
          <div data-moved-rows>{children}</div>
          <div data-moved-foot className="text-xs leading-[16px] text-ink-3">{foot}</div>
        </div>
      </div>
    </SimpleSection>
  );
}

const footLines = (lines: Array<string | null>) => lines.filter(Boolean).map((line) => <p key={line} className="truncate">{line}</p>);

/**
 * Before the prices are in: a grey bar for each row, and an empty line for each line at the foot, in the room the real
 * ones take. With no `room` this browser has not been read, so every row is sent, and the early script's words
 * (lib/setup-first-draw) show as many as there are names, before the first paint.
 */
function Reading({ words, room }: { words: string; room?: Room }) {
  const { rows, lines } = room ?? { rows: MOVED_ROWS, lines: 3 };
  return (
    <MovedCard day={words} foot={Array.from({ length: lines }, (_, line) => <div key={line} data-foot-line aria-hidden className="h-[16px]" data-setup-if={!room && line > 0 ? 'holds-mixed' : undefined} />)}>
      <div aria-busy="true">
        <div className="grid gap-[4px]">
          {Array.from({ length: rows }, (_, row) => <span key={row} data-skeleton aria-hidden className={`block h-[28px] ${SKELETON}`} data-setup-if={!room && row > 0 ? `row-${row + 1}` : undefined} />)}
        </div>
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
 * Drawn for anyone who owns something, as tall as its rows. For someone who owns nothing there is no card. Where only
 * this browser knows what is owned, the card is sent with the page and the early script's words show it, and as many
 * rows as there are names, before the first paint (see globals.css). So its room is there from the start, and is the
 * same when the figures arrive. When no move at all could be read it is as short as the line that says so.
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
  const room = roomFor(holdings);
  if (reading) return <Reading words="Reading prices" room={room} />;

  // The same total, in the same currency, as the first card works out.
  const own = { ...data, baseCurrency: data.baseCurrency ?? deviceCurrency };
  const counted = holdings.filter((holding) => !splitUnresolved(holding));
  const book = bookOf(own, counted);
  const quotes = soloMode ? visibleQuotes : {};
  const { moves, leftOut, names, doubted } = holdingMoves(own, holdings, quotes, book);
  const missing = leftOutLine(leftOut, doubted);
  if (moves.length === 0) {
    return (
      <MovedCard day="Latest session" foot={footLines([missing])}>
        <p className="text-sm text-ink-2">No move was read for your holdings.</p>
      </MovedCard>
    );
  }

  const slots = seriesSlots(names);
  // In a book of more names than rows, the line that says who has no bar takes the last row's room, so the card stays as
  // tall as it waited. An account waited for nothing and has all its rows.
  const oneFewer = !serverIsTruth && missing !== null && names.length > MOVED_ROWS;
  const { own: bars, rest } = barsThatFit(moves, oneFewer ? MOVED_ROWS - 1 : MOVED_ROWS);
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
    // An account's book comes with its prices, so nothing was waited for and no room is kept.
    <MovedCard day={day} kept={serverIsTruth ? undefined : room} foot={footLines([`Prices: ${priceSources(read)}`, ...(converted ? rateCredit(own.fx!.asOf) : []), missing])}>
      <MoveBars rows={rows} label="What each holding added or took, in money" />
    </MovedCard>
  );
}
