'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { Action, EmptyState, HeadlineFigure, ListCard, NOTICE_LINK, Notice, PlainRow, TextAction } from '@/components/ScreenKit';
import { MoveBars } from '@/components/ScreenKitCharts';
import { Segmented, SpanSwitch } from '@/components/ScreenKitForms';
import { LevelChart } from '@/components/ScreenKitLevel';
import { writtenDay } from '@/lib/local-day';
import type { LeadSide, LeadSpan, LeadView } from './ahead-or-behind';

/** Where a stock's sector came from: Wikipedia's list, the industry code in its SEC filings, or set by hand. */
export type SectorCredit = { from: 'wikipedia'; page: string; licence: string } | { from: 'sec' | 'hand' };

/**
 * The stock against its sector or its index (mockups/chart-relative-strength-v3.html). One line, starting level: above
 * the middle it has done better. The card is named by its result. A tap down, and always open on a laptop, are the
 * months one by one and each line on its own. Every figure arrives worked out; this holds only what is chosen.
 */
export function AheadOrBehindCard({ sides, credit }: { sides: LeadSide[]; credit: SectorCredit | null }) {
  const [chosen, setChosen] = useState<LeadSide['id']>(sides[0]?.id ?? 'index');
  const [span, setSpan] = useState<LeadSpan>('6M');
  const [open, setOpen] = useState(false);
  const side = sides.find((candidate) => candidate.id === chosen) ?? sides[0];
  if (!side) return null;
  // A stock listed four months ago has only the shorter span, so that is the one shown.
  const view = side.views.find((candidate) => candidate.span === span) ?? side.views[side.views.length - 1];
  const spans = side.views.flatMap((option) => (option.span ? [{ value: option.span, label: option.span }] : []));
  return (
    <>
      <section aria-label="Ahead or behind" data-testid="ticker-lead" className="terminal-panel grid gap-[12px] rounded-panel p-[16px]">
        {sides.length > 1 ? <Segmented label="Set it against" value={side.id} onChange={setChosen} options={sides.map(({ id, tab }) => ({ value: id, label: tab }))} /> : null}
        {side.unread ? <Unread what={side.id === 'sector' ? 'Sector' : side.tab} /> : view ? (
          <>
            <div>
              <HeadlineFigure label={view.label} value={view.figure} valueTone={view.tone} />
              <p className="mt-[2px] text-body text-ink-2">{view.over}</p>
              {view.better ? <p className="text-small text-ink-3">{view.better}</p> : null}
            </div>
            {spans.length > 1 && view.span ? <SpanSwitch label="How far back to compare" value={view.span} onChange={setSpan} options={spans} /> : null}
            <LevelChart points={view.points} days={view.days} label={view.heard} />
            <p className="text-sub text-ink-2">Line rising: it is doing better.</p>
            {credit ? null : <p className="text-sub text-ink-2">No sector is on file for this name, so only the index is shown.</p>}
            <div className="lg:hidden">
              <TextAction label={open ? 'Hide the details' : view.months.length > 0 ? 'Month by month' : 'Each on its own'} onClick={() => setOpen(!open)} />
            </div>
            <p className="text-small text-ink-3">
              Yahoo Finance daily closes, to {writtenDay(view.through)}
              {credit ? <Credit credit={credit} /> : null}
            </p>
          </>
        ) : (
          <EmptyState line="No prices to compare yet" action={<Action href="/radar">Find another name</Action>} />
        )}
        {credit && (side.unread || !view) ? <p className="text-small text-ink-3"><Credit credit={credit} /></p> : null}
      </section>
      {view && !side.unread ? <Details view={view} open={open} /> : null}
    </>
  );
}

/** Beside every view of this card with a sector, the index's too: the switch and the list below still name the sector. */
function Credit({ credit }: { credit: SectorCredit }) {
  if (credit.from !== 'wikipedia') return <span className="block">{credit.from === 'sec' ? 'Sector: its SEC industry code' : 'Sector: set by Lyra'}</span>;
  return (
    <span className="block">
      {'Sectors: '}
      <a href={credit.page} target="_blank" rel="noopener noreferrer" className={NOTICE_LINK}>Wikipedia</a>
      {', '}
      <a href={credit.licence} target="_blank" rel="noopener noreferrer" className={NOTICE_LINK}>CC BY-SA 4.0</a>
    </span>
  );
}

/** Under the chart: the months, and each line on its own. Side by side on a laptop, where they are always open. */
function Details({ view, open }: { view: LeadView; open: boolean }) {
  return (
    <div data-testid="ticker-lead-details" className={`gap-[12px] lg:items-start ${view.months.length > 0 ? 'lg:grid-cols-2' : ''} ${open ? 'grid' : 'hidden lg:grid'}`}>
      {view.months.length > 0 ? (
        <section aria-label="Ahead or behind, month by month" className="terminal-panel grid min-w-0 gap-[4px] rounded-panel px-[16px] pb-[16px] pt-[12px]">
          <h2 className="text-body font-[650] text-ink">Ahead or behind, month by month</h2>
          <MoveBars label="Ahead or behind in each month" rows={view.months} />
        </section>
      ) : null}
      <div className="min-w-0">
        <ListCard title={view.eachTitle}>
          {view.each.map((row) => <PlainRow key={row.name} tall strong={!row.missing} name={row.name} second={row.missing} value={row.text} tone={row.tone} />)}
        </ListCard>
      </div>
    </div>
  );
}

/**
 * One line's prices did not come back. No answer is never kept, so asking again reads it again; an answer that stopped
 * short is kept with the other closes for up to six hours, so asking again helps only after that.
 */
function Unread({ what }: { what: string }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  return (
    <>
      <Notice kind="trouble" headline={`${what} prices did not load.`} lines={['Nothing is shown in its place.']} />
      <Action quiet block disabled={pending} onClick={() => startTransition(() => router.refresh())}>{pending ? 'Trying again' : 'Try again'}</Action>
    </>
  );
}
