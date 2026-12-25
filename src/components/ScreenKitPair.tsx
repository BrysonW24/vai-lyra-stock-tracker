/**
 * One amount of money put two ways, as index-fund-or-stocks-b-v3.html draws it: yours, and the same money in a fund.
 * Neither side is ever green or red, larger or first to be read as the winner. Yours is solid ink; the other is hollow
 * or dashed, so the two are told apart by shape.
 */
import { AgainstIndexChart, PinKeys, type ChartPin, type PinKind } from '@/components/ScreenKitCharts';
import { LogoTile } from '@/components/LogoTile';
import { wholeMoneyNamed } from '@/lib/money-named';

export const signedWhole = (value: number, currency: string) => `${Math.round(value) > 0 ? '+' : ''}${wholeMoneyNamed(value, currency)}`;

const SOLID = 'bg-ink';
const HOLLOW = 'border-2 border-ink-3';
/** The other side's line, as `ChartKeys` marks an index, lifted to the middle of the letters beside it. */
const DASHED = 'relative bottom-[3px] w-[16px] border-t-2 border-dashed border-ink-3';
const DOT = 'h-[10px] w-[10px] rounded-full';

/** An amount short enough for a chart's edge: "A$0", "-A$500", "US$2.5k", "A$1.2m". */
export function axisMoney(value: number, currency: string): string {
  const size = Math.abs(value);
  const [divide, unit]: [number, string] = size >= 1_000_000 ? [1_000_000, 'm'] : size >= 1000 ? [1000, 'k'] : [1, ''];
  const sign = currency === 'USD' ? 'US$' : currency === 'AUD' ? 'A$' : '';
  return `${value < 0 ? '-' : ''}${sign}${Number((size / divide).toFixed(2))}${unit}`;
}

export interface PairSide {
  name: string;
  /** "+20.2%" */
  value: string;
  /** "+A$1,092" */
  money: string;
}

/**
 * The two figures, side by side at one size. Each has the mark it is drawn with under them: `drawn` is 'line' over
 * `MoneyPairChart`, whose other side is dashed, and 'bars' over `PairBars`, whose other side is hollow.
 */
export function PairFigures({ own, other, drawn }: { own: PairSide; other: PairSide; drawn: 'line' | 'bars' }) {
  return (
    <dl className="grid grid-cols-2 gap-[12px]" data-pair-figures>
      {[own, other].map((side, place) => (
        <div key={side.name} className="min-w-0">
          <dt className="flex items-baseline gap-[6px] text-small text-ink-2">
            <span aria-hidden data-mark={place === 0 ? 'solid' : drawn === 'line' ? 'dashed' : 'hollow'} className={`shrink-0 ${place === 0 ? `${DOT} ${SOLID}` : drawn === 'line' ? DASHED : `${DOT} ${HOLLOW}`}`} />
            <span className="min-w-0">{side.name}</span>
          </dt>
          <dd className="mt-[4px] text-title font-bold tabular-nums text-ink">{side.value}</dd>
          <dd className="text-sub tabular-nums text-ink-2 [overflow-wrap:anywhere]">{side.money}</dd>
        </div>
      ))}
    </dl>
  );
}

/** What the two bars are, under them. */
export function PairKeys({ own, other, label }: { own: string; other: string; label: string }) {
  return (
    <ul aria-label={label} className="flex flex-wrap gap-x-[12px] gap-y-[4px] text-small text-ink-2">
      {[own, other].map((name, place) => (
        <li key={name} className="inline-flex min-h-[24px] items-center gap-[6px]">
          <span aria-hidden className={`h-[10px] w-[16px] shrink-0 rounded-[2px] ${place === 0 ? SOLID : HOLLOW}`} />
          {name}
        </li>
      ))}
    </ul>
  );
}

/** Marks of one kind closer than this share of the chart would cover each other, so the first stands for them. */
const APART = 0.04;

/**
 * The two as lines of money on one scale, 112px, with the space between them bare. The scale's gridlines are round
 * amounts at any size. `label` is what a screen reader hears, both last figures included.
 */
export function MoneyPairChart({ own, other, days, label, currency, marks = [], marksLabel = 'Marks on your line' }: {
  own: number[];
  other: number[];
  /** The words along the foot, spread evenly: the first day and the last. */
  days: string[];
  label: string;
  currency: string;
  marks?: Array<{ at: number; kind: PinKind }>;
  marksLabel?: string;
}) {
  if (own.length < 2) return null;
  const every = [0, ...own, ...other];
  const span = Math.max(...every) - Math.min(...every);
  // The kit's scale has round steps up to 1,000, so a larger amount is drawn in a unit that brings it under that.
  const unit = span >= 1000 ? 10 ** (Math.floor(Math.log10(span)) - 2) : 1;
  const drawn: Array<{ at: number; kind: PinKind }> = [];
  for (const mark of [...marks].sort((a, b) => a.at - b.at)) {
    const before = drawn.filter(({ kind }) => kind === mark.kind).at(-1);
    if (!before || (mark.at - before.at) / (own.length - 1) >= APART) drawn.push(mark);
  }
  const pins: ChartPin[] = drawn.map(({ at, kind }) => ({ at, kind, title: kind }));
  return (
    <>
      <AgainstIndexChart wash={false} own={own.map((value) => value / unit)} index={other.map((value) => value / unit)} days={days} label={label} pins={pins} format={(mark) => axisMoney(mark * unit, currency)} />
      <PinKeys label={marksLabel} kinds={drawn.map(({ kind }) => kind)} />
    </>
  );
}

/** Where a bar from nought starts and how far it runs, in percent of the width every bar shares. */
function barsOn(values: number[]) {
  const low = Math.min(0, ...values);
  const high = Math.max(0, ...values);
  const at = (value: number) => (high === low ? 0 : ((value - low) / (high - low)) * 100);
  return { nought: at(0), bar: (value: number) => ({ left: `${Math.min(at(value), at(0)).toFixed(2)}%`, width: `${Math.abs(at(value) - at(0)).toFixed(2)}%` }) };
}

function TwoBars({ own, other, scale, tall = false }: { own: number; other: number; scale: ReturnType<typeof barsOn>; tall?: boolean }) {
  return (
    <span aria-hidden className="relative grid gap-[4px]">
      {[own, other].map((value, place) => (
        <span key={place} className={`relative block ${tall ? 'h-[16px]' : 'h-[11px]'}`}>
          <span data-bar={place === 0 ? 'own' : 'other'} className={`absolute inset-y-0 min-w-[2px] rounded-[2px] ${place === 0 ? SOLID : HOLLOW}`} style={scale.bar(value)} />
        </span>
      ))}
      <span className="absolute inset-y-[-2px] w-px bg-line-strong" style={{ left: `${scale.nought.toFixed(2)}%` }} />
    </span>
  );
}

/** The two totals as bars from one nought, where there is no line to draw. The figures stand over it, so it is silent but for `label`. */
export function PairBars({ own, other, label }: { own: number; other: number; label: string }) {
  return (
    <div role="img" aria-label={label} className="py-[8px]" data-pair-bars>
      <TwoBars tall own={own} other={other} scale={barsOn([own, other])} />
    </div>
  );
}

export interface PairRow {
  symbol: string;
  /** A small word under the name ("Sold"). */
  note?: string;
  own: number;
  other: number;
  /** The two as printed. */
  ownText: string;
  otherText: string;
}

/** A row a company: its two bars from the nought every row shares, and its two figures. Drawn in the order given. */
export function PairRows({ rows, own, other }: { rows: PairRow[]; own: string; other: string }) {
  const scale = barsOn(rows.flatMap((row) => [row.own, row.other]));
  // One width for the figures in every row, so the noughts line up down the card.
  const longest = Math.max(0, ...rows.flatMap((row) => [row.ownText.length, row.otherText.length]));
  return rows.map((row) => (
    <li
      key={row.symbol}
      data-pair-row={row.symbol}
      className="grid min-h-[48px] items-center gap-[8px] border-b border-line py-[8px] text-sub last:border-b-0"
      style={{ gridTemplateColumns: `92px minmax(0,1fr) max(64px,${longest}ch)` }}
    >
      <span className="flex min-w-0 items-center gap-[6px]">
        <LogoTile symbol={row.symbol} size="small" />
        <span className="min-w-0">
          <b className="block break-words font-semibold text-ink">{row.symbol}</b>
          {row.note ? <span className="block text-small text-ink-3">{row.note}</span> : null}
        </span>
      </span>
      <TwoBars own={row.own} other={row.other} scale={scale} />
      <span className="text-right tabular-nums">
        <span className="block text-ink"><span className="sr-only">{own}: </span>{row.ownText}</span>
        <span className="block text-ink-3"><span className="sr-only">{other}: </span>{row.otherText}</span>
      </span>
    </li>
  ));
}
