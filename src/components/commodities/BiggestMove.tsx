import { HeadlineFigure } from '@/components/ScreenKit';
import { formatSessionDay, formatSignedPercent } from '@/lib/format';
import type { CommodityPrice } from '@/lib/world/commodity-prices';

export type Move = { name: string; dayPct: number; session: string; tied: number };

/**
 * The largest move among the recorded closes of the newest day, up or down. A move is the last recorded close against
 * the recorded close before it, which is the day before only when no day was missed: the card says "since the close
 * before" and never "on the day". A close from an earlier day, or one
 * with no usable move, never counts. Names tied on the size of the move come in the order given, and are counted.
 * Null when no close of the newest day has a move.
 */
export function biggestMove(names: string[], prices: Record<string, CommodityPrice>): Move | null {
  const session = Object.values(prices).map((price) => price.session).sort().pop();
  const moved = names.flatMap((name) => {
    const price = prices[name];
    return price && price.session === session && price.dayPct !== null && price.dayPct !== 0 ? [{ name, dayPct: price.dayPct, session: price.session }] : [];
  });
  const size = moved.reduce((most, move) => Math.max(most, Math.abs(move.dayPct)), 0);
  const top = moved.filter((move) => Math.abs(move.dayPct) === size);
  return top[0] ? { ...top[0], tied: top.length } : null;
}

/**
 * The finding that leads Commodities (v3 review, money screens, 5): the material that moved most at the last close,
 * with whose price it is and the day. It only formats the day's move the server already recorded. Nothing is drawn
 * when no close has a move. The day is written without "at the close", which the notice under it already says once.
 */
export function BiggestMove({ names, prices }: { names: string[]; prices: Record<string, CommodityPrice> }) {
  const move = biggestMove(names, prices);
  if (!move) return null;
  const who = move.tied > 1 ? `${move.name} and ${move.tied - 1} more` : move.name;
  return (
    <section data-biggest-move aria-label="Biggest move" className="terminal-panel rounded-panel p-[16px]">
      <HeadlineFigure
        label="Biggest move since the close before"
        value={formatSignedPercent(move.dayPct)}
        valueTone={move.dayPct > 0 ? 'up' : 'down'}
        note={`${who} · Yahoo Finance futures · ${formatSessionDay(move.session)}`}
      />
    </section>
  );
}
