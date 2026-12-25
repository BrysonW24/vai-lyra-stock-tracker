import type { ReactNode } from 'react';
import { TextAction } from '@/components/ScreenKit';
import { MoverPair, type Mover } from '@/components/ScreenKitCards';
import { UpdateRow } from '@/components/updates/UpdateRow';
import { formatMove } from '@/lib/updates/flat-band';
import type { SessionView, ViewName } from '@/lib/updates/session-view';
import { panelClass } from '@/lib/ui';

const tickerHref = (symbol: string) => `/tickers/${encodeURIComponent(symbol)}`;
const card = `${panelClass} px-[16px] [&>li>a]:py-[2px]`;

const mover = (name: ViewName & { move: number }): Mover => ({
  ...name,
  move: formatMove(name.move),
  tone: name.move > 0 ? 'up' : 'down',
  href: tickerHref(name.symbol),
});

function BiggestMoves({ view }: { view: SessionView }) {
  const [best] = view.rises;
  const [worst] = view.falls;
  if (!best && !worst) return null;
  return (
    <UpdateRow
      name="Biggest moves"
      second={[best ? `Up to ${formatMove(best.move)}` : '', worst ? `down to ${formatMove(worst.move)}` : ''].filter(Boolean).join(' · ')}
    >
      <TextAction label={`Among ${view.names} names`} ariaLabel={`Among ${view.names} names, open Radar`} href="/radar" />
      <div className="-mx-[16px]">
        <MoverPair up={view.rises.map(mover)} down={view.falls.map(mover)} />
      </div>
    </UpdateRow>
  );
}

/**
 * The rows kept from the earlier Updates, further down the one read (updates-one-read-b-v3.html):
 * Biggest moves, then the streamed world board and the evening briefing. The pulse, the reader's
 * names, Worth a look and By group are drawn above them (OneRead.tsx).
 */
export function SessionRows({ view, children }: { view?: SessionView | null; children?: ReactNode }) {
  return (
    <ul className={`${card} empty:hidden`}>
      {view && <BiggestMoves view={view} />}
      {children}
    </ul>
  );
}
