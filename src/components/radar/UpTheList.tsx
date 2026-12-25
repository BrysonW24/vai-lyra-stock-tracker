'use client';

import { Suspense, use } from 'react';
import { ListCard, Notice, SourceLine } from '@/components/ScreenKit';
import { OpeningRow } from '@/components/ScreenKitForms';
import { SKELETON } from '@/components/phone/Figure';
import { dayNumber, spanWords, TOP, type ListName, type UpTheList } from '@/lib/market/up-the-list';

const ROW = 20;
const LOOK = {
  climbed: { stroke: 'stroke-series-1', fill: 'bg-series-1', edge: 'border-series-1' },
  new: { stroke: 'stroke-series-2', fill: 'bg-series-2', edge: 'border-series-2' },
  other: { stroke: 'stroke-ink-3 opacity-50', fill: 'bg-ink-3', edge: 'border-ink-3' },
} as const;

/** A dot is open where a name came into the eight or last stood in it; the first and last closes are neither. */
const open = ({ places }: ListName, i: number) => (i > 0 && places[i - 1] === null) || (i < places.length - 1 && places[i + 1] === null);

/**
 * The top eight at each close as lines that cross (chart-options-4-5-6, option 6): a column a close, a row a place, and
 * each line ends in its name and score. The one that climbed most and the highest new name have a colour; the words
 * under the chart say which is which.
 */
export function ListLines({ list }: { list: UpTheList }) {
  const { days, names, label } = list;
  const x = (i: number) => (i / (days.length - 1)) * 100;
  const y = (place: number) => ((place - 0.5) / TOP) * 100;
  // The two in colour are drawn last, over the grey.
  const drawn = [...names].sort((a, b) => Number(a.part !== 'other') - Number(b.part !== 'other'));
  return (
    <div role="img" aria-label={label} data-up-the-list className="grid grid-cols-[18px_minmax(0,1fr)_auto] text-small leading-[20px] tabular-nums text-ink-3">
      <span />
      <span className="relative mx-[6px] block h-[20px]">
        {days.map((day, i) => <span key={day} className="absolute -translate-x-1/2" style={{ left: `${x(i)}%` }}>{dayNumber(day)}</span>)}
      </span>
      <span />
      <span>{Array.from({ length: TOP }, (_, i) => <span key={i} className="block h-[20px]">{i + 1}</span>)}</span>
      <span className="relative mx-[6px] block" style={{ height: TOP * ROW }}>
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 h-full w-full overflow-visible">
          {drawn.map((name) => (
            <path
              key={name.symbol}
              data-line={name.symbol}
              d={name.places.map((place, i) => (place === null ? '' : `${i > 0 && name.places[i - 1] !== null ? 'L' : 'M'}${x(i)} ${y(place)}`)).filter(Boolean).join(' ')}
              fill="none"
              className={LOOK[name.part].stroke}
              strokeWidth={name.part === 'other' ? 1.5 : 2.5}
              strokeLinejoin="round"
              vectorEffect="non-scaling-stroke"
            />
          ))}
        </svg>
        {drawn.flatMap((name) => name.places.map((place, i) => (place === null ? null : (
          <span
            key={`${name.symbol}-${days[i]}`}
            data-dot-of={name.symbol}
            data-open={open(name, i) || undefined}
            className={`absolute h-[7px] w-[7px] -translate-x-1/2 -translate-y-1/2 rounded-full ${open(name, i) ? `border-[1.5px] bg-panel ${LOOK[name.part].edge}` : LOOK[name.part].fill}`}
            style={{ left: `${x(i)}%`, top: `${y(place)}%` }}
          />
        ))))}
      </span>
      <span className="pl-[3px]">
        {names.filter(({ score }) => score !== null).sort((a, b) => a.places.at(-1)! - b.places.at(-1)!).map((name) => (
          <span key={name.symbol} className={`block h-[20px] whitespace-nowrap ${name.part === 'other' ? 'text-ink-2' : 'font-semibold text-ink'}`}>{name.symbol} {name.score}</span>
        ))}
      </span>
    </div>
  );
}

function Key({ mark, children }: { mark: string; children: string }) {
  return (
    <li className="inline-flex min-h-[24px] items-center gap-[6px]">
      <span aria-hidden className={`h-[10px] w-[10px] shrink-0 rounded-full ${mark}`} />
      {children}
    </li>
  );
}

/** The chart with its answer first and its source last. `list` is null when five closes could not be read. */
export function UpTheListBody({ list, sample = false }: { list: UpTheList | null; sample?: boolean }) {
  if (!list) return <Notice headline="Not drawn" lines={['Lyra could not read five closes for enough names.']} />;
  const { days, names, answer, climbed, joined, leftOut } = list;
  const called = (part: ListName['part']) => names.find((name) => name.part === part)?.symbol;
  return (
    <div className="grid gap-[12px]">
      <p className="text-sub text-ink-2">{`The Radar's top eight by score, five closes, ${spanWords(days)}`}</p>
      <div className="text-body font-semibold text-ink">{answer.map((line) => <p key={line}>{line}</p>)}</div>
      <ListLines list={list} />
      <ul aria-label="What the lines mean" className="flex flex-wrap gap-x-[12px] gap-y-[4px] text-small text-ink-2">
        {climbed ? <Key mark="bg-series-1">{`${called('climbed')}: ${climbed}`}</Key> : null}
        {joined ? <Key mark="bg-series-2">{`${called('new')}: ${joined}`}</Key> : null}
        {names.some((name) => name.places.some((place, i) => place !== null && open(name, i))) ? <Key mark="border-2 border-ink-3">Joined or left</Key> : null}
      </ul>
      <div className="text-sub text-ink-2">
        <p>Rank hides how close two scores are, so each line ends in its score.</p>
        {leftOut.length ? <p>{`${leftOut.length} ${leftOut.length === 1 ? 'name' : 'names'} left out, with no score at one of the closes: ${leftOut.slice(0, 4).join(', ')}${leftOut.length > 4 ? ` and ${leftOut.length - 4} more` : ''}`}</p> : null}
      </div>
      <SourceLine words={`Scores: Lyra's Radar, five closes, ${spanWords(days, true)}${sample ? ' · Sample figures' : ''}`} />
    </div>
  );
}

const Arrived = ({ list }: { list: Promise<UpTheList | null> }) => <UpTheListBody list={use(list)} />;

/** The row under Today's scan that opens it. */
export function UpTheListRow({ list }: { list: Promise<UpTheList | null> }) {
  return (
    <ListCard label="Up the list">
      <OpeningRow name="Up the list" second="What changed in the top eight over five closes">
        <Suspense fallback={<div role="status" aria-label="Reading five closes" className={`h-[320px] ${SKELETON}`} />}>
          <Arrived list={list} />
        </Suspense>
      </OpeningRow>
    </ListCard>
  );
}
