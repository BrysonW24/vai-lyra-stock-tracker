import type { ReactNode } from 'react';
import { Target } from 'lucide-react';
import { HeadlineFigure, PlainRow, TextAction, TickerRow } from '@/components/ScreenKit';
import { MoverPair, type Mover } from '@/components/ScreenKitCards';
import { UpdateRow } from '@/components/updates/UpdateRow';
import { formatMove } from '@/lib/updates/flat-band';
import type { SessionView, ViewName } from '@/lib/updates/session-view';
import { panelClass } from '@/lib/ui';
import { ScoreLabel } from '@/components/track-record/ScoreLabel';

const tickerHref = (symbol: string) => `/tickers/${encodeURIComponent(symbol)}`;
const card = `${panelClass} px-[16px] [&>li>a]:py-[2px]`;

// The closed row uses the short labels in the phone design. The open list keeps each full group.
const shortGroup: Record<string, string> = { Semiconductors: 'Chips', 'Cloud and data': 'Cloud' };

const mover = (name: ViewName & { move: number }): Mover => ({
  ...name,
  move: formatMove(name.move),
  tone: name.move > 0 ? 'up' : 'down',
  href: tickerHref(name.symbol),
});

function MovesAndGroups({ view }: { view: SessionView }) {
  const [best] = view.rises;
  const [worst] = view.falls;
  const top = view.groups[0];
  const bottom = view.groups.length > 1 ? view.groups[view.groups.length - 1] : undefined;
  return (
    <>
      {(best || worst) && (
        <UpdateRow
          name="Biggest moves"
          second={[best ? `Up to ${formatMove(best.move)}` : '', worst ? `down to ${formatMove(worst.move)}` : ''].filter(Boolean).join(' · ')}
        >
          <TextAction label={`Among ${view.names} names`} ariaLabel={`Among ${view.names} names, open Radar`} href="/radar" />
          <div className="-mx-[16px]">
            <MoverPair up={view.rises.map(mover)} down={view.falls.map(mover)} />
          </div>
        </UpdateRow>
      )}
      {top && (
        <UpdateRow name="By group" second={[top, bottom].map((group) => (group ? `${shortGroup[group.name] ?? group.name} ${formatMove(group.mean)}` : '')).filter(Boolean).join(' · ')}>
          <p className="text-xs text-ink-3">Average move</p>
          <ul className="divide-y divide-line">
            {view.groups.map((group) => (
              <PlainRow key={group.name} name={group.name} value={formatMove(group.mean)} tone={group.mean > 0 ? 'up' : group.mean < 0 ? 'down' : 'flat'} />
            ))}
          </ul>
        </UpdateRow>
      )}
    </>
  );
}

/** Only changes at this close belong here. Radar still opens the full list, including names that stayed strong. */
function SetupChanges({ view, closed }: { view: SessionView; closed: boolean }) {
  const fresh = view.strong.filter((name) => name.isNew);
  const changes = [fresh.length ? `${fresh.length} new` : '', view.left.length ? `${view.left.length} left` : ''].filter(Boolean).join(' · ') || 'No changes';
  const names = [
    ...fresh.map((name) => ({ name, mark: 'New' })),
    ...view.left.map((name) => ({ name, mark: 'Left' })),
  ].map(({ name, mark }) => (
    <TickerRow
      key={name.symbol}
      symbol={name.symbol}
      company={[name.company, name.group].filter(Boolean).join(' · ')}
      score={name.score}
      word={mark === 'New' && name.score >= 75}
      sub={mark}
      prefetch={false}
      href={tickerHref(name.symbol)}
    />
  ));
  return closed && names.length ? (
    <UpdateRow name="Strong setups" second={changes}>
      <ul>{names}</ul>
      <ScoreLabel />
      <TextAction label="Open Radar" href="/radar" />
    </UpdateRow>
  ) : (
    <>
      <PlainRow name="Strong setups" icon={Target} group="research" second={changes} href="/radar" chevron />
      {names}
      {names.length > 0 && <li><ScoreLabel /></li>}
    </>
  );
}

/** The weekend layout condenses the same rows into one card. The streamed world board sits before the briefing. */
export function SessionRows({ view, closed, readRow, children }: { view?: SessionView | null; closed: boolean; readRow?: ReactNode; children?: ReactNode }) {
  const changes = view && <SetupChanges view={view} closed={closed} />;
  return (
    <>
      {view && view.middle !== null && (
        <div className={`${panelClass} p-[16px]`}>
          <HeadlineFigure
            label="Middle move"
            value={formatMove(view.middle)}
            change={`${view.up} higher · ${view.down} lower`}
            note={`${view.names} ${view.names === 1 ? 'name' : 'names'} read`}
          />
        </div>
      )}
      {!closed && readRow && <ul className={card}>{readRow}</ul>}
      {!closed && changes && <ul className={card}>{changes}</ul>}
      <ul className={`${card} empty:hidden`}>
        {closed && readRow}
        {closed && changes}
        {view && <MovesAndGroups view={view} />}
        {children}
      </ul>
    </>
  );
}
