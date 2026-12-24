'use client';

import { BarChart3 } from 'lucide-react';
import { MoveBars, seriesSlots, type MoveBar } from '@/components/ScreenKitCharts';
import { SKELETON } from '@/components/phone/Figure';
import { Sentences } from '@/components/Sentences';
import { SimpleSection } from '@/components/simple/SimpleSection';
import { formatWholeCurrency } from '@/lib/format';
import { bookMoveSources, holdingMoves, type NoMove } from '@/lib/home-book';
import { moveDayWords } from '@/lib/home-words';
import { uniqueNames } from '@/lib/portfolio-totals';
import { useHomeBook } from '@/lib/use-home-book';
import type { DashboardData } from '@/types/scanner';

/** Past this many names the smallest moves share one bar, so the bars still add up to the day's figure. */
const BARS = 8;
/** Past this many names a sentence gives their count, not a list. */
const NAMED = 3;

const WHY: Record<NoMove, string> = { move: 'no move read', price: 'no price', rate: 'no exchange rate', split: 'share count unclear after a split' };

/** "+A$410", "-A$115", and "A$0" with no sign for a move under half a dollar. */
function signedMoney(value: number, currency: string): string {
  const whole = Math.round(value);
  return `${whole > 0 ? '+' : whole < 0 ? '-' : ''}${formatWholeCurrency(Math.abs(value), currency)}`;
}

/** "BHP.AX: no move read. TSLA: no price." One sentence a reason, a long list counted. */
function leftOutSentences(leftOut: Array<{ symbol: string; reason: NoMove }>): string[] {
  return (Object.keys(WHY) as NoMove[]).flatMap((reason) => {
    const names = leftOut.filter((row) => row.reason === reason).map((row) => row.symbol);
    if (names.length === 0) return [];
    return [`${names.length > NAMED ? `${names.length} holdings` : names.join(', ')}: ${WHY[reason]}.`];
  });
}

/**
 * "What moved your portfolio today", as home-v3.html draws it (the founder approved it on 24 Dec 2026): one bar a
 * holding, in the total's own money, the largest lift first. The dot before a name is the colour the holding has on
 * Portfolio. Every bar comes from the same moves as the total's own change (`holdingMoves`), so they add up to it.
 *
 * The second line names the session when it is not today's, or says each holding's own latest session is used
 * when they differ (Sydney and New York).
 *
 * Nothing is drawn for a portfolio of one name, whose bar would only repeat the figure above, nor when no move was
 * read: the first card says so. A holding with no move is named under the bars, never drawn as unmoved.
 */
export function SimpleMoved({ data }: { data: DashboardData }) {
  const { state, localRead, quotes, holdings, book, own: counted } = useHomeBook(data);
  const held = uniqueNames(holdings).length;
  if (state === 'unavailable' || state === 'empty' || !localRead || held < 2) return null;

  const card = (sub: string | undefined, children: React.ReactNode) => (
    <SimpleSection title="What moved your portfolio today" icon={BarChart3} sub={sub}>
      {children}
    </SimpleSection>
  );
  if (state === 'reading') {
    return card(undefined, (
      <div aria-busy="true" className="grid gap-[4px] py-1">
        {Array.from({ length: Math.min(held, BARS) }, (_, row) => (
          <span key={row} data-skeleton aria-hidden className={`block h-[28px] ${SKELETON}`} />
        ))}
        <span className="sr-only">Reading the prices of your holdings</span>
      </div>
    ));
  }

  const { moves, leftOut, names } = holdingMoves(counted, holdings, quotes, book);
  if (moves.length === 0) return null;

  const slots = seriesSlots(names);
  const bar = ({ symbol, money }: { symbol: string; money: number }): MoveBar => ({ name: symbol, value: money, text: signedMoney(money, book.currency), slot: slots.get(symbol) });
  // Every bar when they fit. Else the largest moves keep their own, and the rest are one bar at the foot.
  const own = moves.length <= BARS ? moves : [...moves].sort((a, b) => Math.abs(b.money) - Math.abs(a.money)).slice(0, BARS - 1);
  const rest = moves.filter((move) => !own.includes(move));
  const rows = moves.filter((move) => own.includes(move)).map(bar);
  if (rest.length > 0) {
    const money = rest.reduce((sum, move) => sum + move.money, 0);
    rows.push({ name: `${rest.length} others`, value: money, text: signedMoney(money, book.currency), slot: 'other' });
  }

  const read = holdings.filter((holding) => moves.some((move) => move.symbol === holding.symbol));
  const day = moveDayWords(bookMoveSources(data, read, quotes));
  const session = day === 'today' ? undefined : day.startsWith('on ') ? `${day.slice(3)}'s session` : "Each holding's latest session";
  const missing = leftOutSentences(leftOut);

  return card(session, (
    <div className="grid gap-[8px] py-1">
      <MoveBars rows={rows} label="What each holding added or took, in money" />
      {missing.length > 0 ? (
        <p className="text-xs text-ink-3">
          <Sentences plain headline={missing[0]!} lines={missing.slice(1)} />
        </p>
      ) : null}
    </div>
  ));
}
