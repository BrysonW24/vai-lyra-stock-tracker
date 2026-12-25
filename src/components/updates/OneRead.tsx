import type { ReactNode } from 'react';
import { kitLabelClass, ListCard, PlainRow, TickerRow } from '@/components/ScreenKit';
import { MoveBars, Spark, SplitBar } from '@/components/ScreenKitCharts';
import type { DatedClose } from '@/lib/live-signals';
import { formatMove } from '@/lib/updates/flat-band';
import { pulseLines, setupRisk, shortGroup } from '@/lib/updates/pulse';
import type { SessionView } from '@/lib/updates/session-view';
import type { NameQuote } from '@/lib/updates/your-names';
import { panelClass } from '@/lib/ui';

/**
 * Updates as one read (updates-one-read-b-v3.html, the founder's yes on 25 Dec 2026): the pulse, the
 * reader's names, one setup worth a look with what could go wrong, then the market by group. Every
 * figure here is from the session's stored figures (session-view.ts); nothing is written by a model.
 */

const tone = (move: number | null): 'up' | 'down' | 'flat' => (move === null || move === 0 ? 'flat' : move > 0 ? 'up' : 'down');

/** The day in a sentence or two, the split of names that rose and fell, and the three figures under it. */
export function PulseCard({ view }: { view: SessionView }) {
  const lines = pulseLines(view);
  if (view.middle === null || lines.length === 0) return null;
  const keys = [
    { figure: String(view.up), label: 'higher' },
    { figure: String(view.down), label: 'lower' },
    { figure: formatMove(view.middle), label: 'Middle move' },
  ];
  return (
    <section aria-label="Pulse" className={`${panelClass} p-[16px]`}>
      <h2 className={kitLabelClass}>Pulse</h2>
      <p className="mt-[4px] text-body font-[650] leading-snug text-ink">
        {lines.map((line) => (
          <span key={line} className="block text-pretty">{line}</span>
        ))}
      </p>
      <div className="mt-[12px]">
        <SplitBar
          label={`${view.up} higher, ${view.down} lower`}
          parts={[
            { name: 'Higher', share: view.up, tone: 'positive' },
            { name: 'Lower', share: view.down, tone: 'off' },
          ]}
        />
      </div>
      <dl className="mt-[12px] grid grid-cols-3 gap-[8px]">
        {keys.map(({ figure, label }) => (
          <div key={label} className="flex flex-col-reverse">
            <dt className="text-xs text-ink-3">{label}</dt>
            <dd className="text-body font-semibold tabular-nums text-ink">{figure}</dd>
          </div>
        ))}
      </dl>
      <p className="mt-[8px] text-xs text-ink-3">{`${view.names} ${view.names === 1 ? 'name' : 'names'} read`}</p>
    </section>
  );
}

/** Each group's average move as a bar, best to worst, on one scale. */
export function GroupBars({ view }: { view: SessionView }) {
  if (view.groups.length === 0) return null;
  return (
    <section aria-label="By group" className={`${panelClass} px-[16px] pb-[12px]`}>
      <h2 className="pb-[2px] pt-[12px] text-body font-[650] text-ink">By group</h2>
      <p className="pb-[8px] text-xs text-ink-3">Average move</p>
      <MoveBars words label="Average move by group" rows={view.groups.map((group) => ({ name: shortGroup(group.name), value: group.mean, text: formatMove(group.mean) }))} />
    </section>
  );
}

interface WorthALookProps {
  view: SessionView;
  /** The setup's price and day move, where the scan has them. */
  quote?: NameQuote;
  /** Its daily closes: `undefined` while they are being read, `null` when they could not be. */
  closes?: readonly DatedClose[] | null;
  /** What a Strong setup is worth so far (`ScoreLabel`), said before the name. */
  label?: ReactNode;
}

/**
 * One setup, not the list: the highest-scored name that became strong at this close, with one fact
 * that could go wrong beside it. Radar holds every strong name. A close with no new one says so.
 */
export function WorthALook({ view, quote, closes, label }: WorthALookProps) {
  const fresh = view.strong.filter((name) => name.isNew);
  const pick = fresh[0];
  const line = (closes ?? []).map(({ close }) => close);
  const risk = pick && closes !== undefined ? setupRisk(closes) : null;
  return (
    <ListCard title="Worth a look">
      <li className="pb-[6px] text-xs text-ink-3">{`${fresh.length} new strong ${fresh.length === 1 ? 'setup' : 'setups'}`}</li>
      {label ? <li className="pb-[6px]">{label}</li> : null}
      {pick ? (
        <TickerRow
          symbol={pick.symbol}
          company={[pick.company, pick.group].filter(Boolean).join(' · ')}
          value={quote?.price}
          sub={quote?.moveText}
          subTone={quote ? tone(quote.move) : undefined}
          spark={line.filter((close) => close !== null).length > 1 ? <Spark values={line} /> : undefined}
          href={`/tickers/${encodeURIComponent(pick.symbol)}`}
          prefetch={false}
        />
      ) : (
        <li className="border-t border-line py-[10px] text-sub text-ink-2">No name became a strong setup at this close.</li>
      )}
      {risk ? (
        <li className="border-t border-line py-[10px]">
          <p className={kitLabelClass}>What could go wrong</p>
          <p className="mt-[2px] text-sub text-ink">{risk.fact}</p>
          <p className="text-xs text-ink-3">{risk.from}</p>
        </li>
      ) : null}
      <PlainRow tall chevron name="Open radar" second={`All ${view.strong.length} strong ${view.strong.length === 1 ? 'setup' : 'setups'}`} href="/radar" />
    </ListCard>
  );
}
