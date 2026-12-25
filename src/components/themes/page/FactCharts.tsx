/**
 * The pictures of the ten-part theme page (cybersecurity-third-2026-12-25.html). Each draws figures from the
 * theme's facts file and nothing else. `small` is the copy on a part's tile: the same figures with no words,
 * because the tile's own line says it. A colour here is a name, except red, which is money lost or harm done.
 */
import type { CSSProperties } from 'react';
import { ICON } from '@/components/ScreenKit';
import type { Chart, FactFund, Slot } from '@/lib/theme-facts';
import { BG, FILL, STROKE, TILE } from './chart-look';
import { FACT_ICONS } from './fact-icons';
import { Areas, Coins, Double, Falls, LostSold, Marks, Tally } from './ResultCharts';
import { RentedMachine } from './pictures';

/** The years nobody credible draws. */
const HATCH: CSSProperties = { backgroundImage: 'repeating-linear-gradient(135deg, rgb(var(--lyra-line-strong-rgb)) 0 1px, transparent 1px 8px)' };
/** A figure per $100 of sales, in words the page and a screen reader share: "$31", "−$6". */
export const perHundred = (value: number) => `${value < 0 ? '\u2212' : ''}$${Math.abs(value)}`;

export function KeyDot({ slot }: { slot: Slot | 'bad' }) {
  return <span aria-hidden className={`inline-block h-[10px] w-[10px] shrink-0 rounded-full ${slot === 'bad' ? 'bg-negative' : BG[slot]}`} />;
}

export function FactChart({ chart, small = false }: { chart: Chart; small?: boolean }) {
  switch (chart.kind) {
    case 'split': return <Split chart={chart} small={small} />;
    case 'bars': return small ? <Columns rows={chart.rows.flatMap((row) => (row.value === null ? [] : [{ ...row, value: row.value }]))} small /> : <Bars rows={chart.rows} />;
    case 'columns': return <Columns rows={chart.rows} small={small} />;
    case 'forecast': return <Forecast chart={chart} small={small} />;
    case 'pair': return <Pair chart={chart} />;
    case 'bubbles': return <Bubbles chart={chart} small={small} />;
    case 'squares': return <Squares chart={chart} small={small} />;
    case 'areas': return <Areas chart={chart} small={small} />;
    case 'marks': return <Marks chart={chart} small={small} />;
    case 'coins': return <Coins lost={chart.lost} />;
    case 'double': return <Double chart={chart} />;
    case 'lost-sold': return <LostSold chart={chart} small={small} />;
    case 'tally': return <Tally chart={chart} />;
    case 'falls': return <Falls chart={chart} small={small} />;
    case 'drawing': return <RentedMachine small={small} />;
    case 'beats': return (
      <div role="img" aria-label={chart.words} className="flex gap-[6px]">
        {Array.from({ length: chart.count }, (_, index) => <span key={index} className="h-[20px] flex-1 rounded-[4px] bg-negative" />)}
      </div>
    );
  }
}

function Split({ chart, small }: { chart: Extract<Chart, { kind: 'split' }>; small: boolean }) {
  const bar = (
    <div aria-hidden className={`flex gap-[3px] ${small ? 'h-[34px] lg:h-[74px]' : 'h-[64px] lg:h-[96px]'}`}>
      {chart.parts.map(({ name, share, icon, slot }) => {
        const Icon = FACT_ICONS[icon];
        return (
          <span key={name} className={`grid min-w-0 basis-0 place-items-center overflow-hidden rounded-[4px] text-panel ${BG[slot]}`} style={{ flexGrow: share }}>
            {small ? null : <Icon size={ICON.body} strokeWidth={ICON.stroke} />}
          </span>
        );
      })}
    </div>
  );
  if (small) return bar;
  return (
    <div>
      {bar}
      <ul className="mt-[8px] flex flex-wrap gap-x-[12px] gap-y-[4px] text-small text-ink-2">
        {chart.parts.map(({ name, share, slot }) => <li key={name} className="inline-flex min-h-[24px] items-center gap-[6px]"><KeyDot slot={slot} />{`${name} ${share}%`}</li>)}
      </ul>
    </div>
  );
}

type Row = { name: string; value: number; text: string; slot: Slot };

/** Names, bars from one left edge on one scale, and the figure at the end of each. */
function Bars({ rows }: { rows: Extract<Chart, { kind: 'bars' }>['rows'] }) {
  const most = Math.max(...rows.map((row) => row.value ?? 0));
  return (
    <ul className="grid gap-[8px] text-sub">
      {rows.map(({ name, value, text, slot }) => (
        <li key={name} className="grid grid-cols-[108px_minmax(0,1fr)_80px] items-center gap-[8px] leading-tight">
          <span className="text-ink">{name}</span>
          {value === null ? <span aria-hidden className="block h-[12px] border border-dashed border-line-strong" /> : <span aria-hidden className={`block h-[12px] min-w-[2px] rounded-r-[4px] ${BG[slot]}`} style={{ width: `${(value / most) * 100}%` }} />}
          <b className="whitespace-nowrap text-right tabular-nums text-ink">{text}</b>
        </li>
      ))}
    </ul>
  );
}

function Columns({ rows, small }: { rows: readonly Row[]; small: boolean }) {
  const most = Math.max(...rows.map((row) => row.value));
  if (small) {
    return (
      <div aria-hidden className={`flex items-end gap-[8%] px-[6%] ${TILE}`}>
        {rows.map(({ name, value, slot }) => <span key={name} className={`flex-1 ${BG[slot]}`} style={{ height: `${(value / most) * 97}%` }} />)}
      </div>
    );
  }
  return (
    <ul className="grid auto-cols-fr grid-flow-col gap-[24px] px-[16px]">
      {rows.map(({ name, value, text, slot }) => (
        <li key={name} className="flex flex-col text-center">
          <span className="flex h-[132px] flex-col justify-end border-b-2 border-ink-3">
            <b className="text-sub tabular-nums text-ink">{text}</b>
            <span aria-hidden className={`mt-[2px] block rounded-t-[4px] ${BG[slot]}`} style={{ height: `${(value / most) * 78}%` }} />
          </span>
          <span className="mt-[6px] text-small text-ink-3">{name}</span>
        </li>
      ))}
    </ul>
  );
}

function Forecast({ chart, small }: { chart: Extract<Chart, { kind: 'forecast' }>; small: boolean }) {
  const [from, to] = chart.years;
  const x = (year: number) => ((year - from) / (to - from)) * 100;
  const y = (value: number) => 100 - (value / chart.top) * 100;
  const steps = [0, 1, 2, 3].map((step) => (chart.top / 3) * step);
  const { range } = chart;
  const said = [...chart.lines.map((line) => `${line.name}: ${line.points.map(([year, value]) => `${Math.round(value)}${chart.unit} in ${year}`).join(', ')}.`), ...(range ? [`${range.name}: ${range.low}${chart.unit} to ${range.high}${chart.unit} in ${chart.drawnTo}.`] : [])].join(' ');
  return (
    <div role="img" aria-label={small ? undefined : `${said} No line after ${chart.drawnTo}.`} aria-hidden={small || undefined} className={small ? `relative ${TILE}` : 'relative mb-[24px] mr-[44px] mt-[8px] h-[180px]'}>
      <span className="absolute inset-y-0 right-0" style={{ ...HATCH, left: `calc(${x(chart.drawnTo)}% + 4px)` }} />
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 h-full w-full overflow-visible" aria-hidden>
        {(small ? [0] : steps).map((value) => <path key={value} d={`M0 ${y(value)} H100`} className="stroke-line" strokeWidth={1} vectorEffect="non-scaling-stroke" fill="none" />)}
        {range ? <path d={`M${x(range.from[0])} ${y(range.from[1])} L${x(chart.drawnTo)} ${y(range.high)} V${y(range.low)} Z`} className={FILL[range.slot]} opacity={0.2} /> : null}
        {chart.lines.map((line) => (
          <path key={line.name} d={`M${line.points.map(([year, value]) => `${x(year).toFixed(1)} ${y(value).toFixed(1)}`).join(' L')}`} className={STROKE[line.slot]} strokeWidth={small ? 2.5 : 2} strokeDasharray={small ? undefined : '4 4'} strokeLinecap="round" vectorEffect="non-scaling-stroke" fill="none" />
        ))}
      </svg>
      {chart.lines.flatMap((line) => (small ? line.points.slice(-1) : line.points).map(([year, value]) => (
        <span key={`${line.name}-${year}`} className={`absolute h-[10px] w-[10px] -translate-x-1/2 -translate-y-1/2 rounded-full ${small ? '' : 'border-2 border-panel'} ${BG[line.slot]}`} style={{ left: `${x(year)}%`, top: `${y(value)}%` }} />
      )))}
      {range ? [range.high, range.low].map((value) => <span key={value} className={`absolute h-[10px] w-[10px] -translate-x-1/2 -translate-y-1/2 rounded-full ${small ? '' : 'border-2 border-panel'} ${BG[range.slot]}`} style={{ left: `${x(chart.drawnTo)}%`, top: `${y(value)}%` }} />) : null}
      {small ? null : (
        <>
          {range ? [range.high, range.low].map((value) => <span key={value} className="absolute ml-[10px] -translate-y-1/2 whitespace-nowrap rounded-[4px] bg-panel px-[5px] py-px text-small text-ink-2" style={{ left: `${x(chart.drawnTo)}%`, top: `${y(value)}%` }}><b className="text-ink">{`${value}${chart.unit}`}</b>{value === range.high ? ` ${range.name}` : ''}</span>) : null}
          {chart.lines.map((line) => {
            const [year, value] = line.points[line.points.length - 1]!;
            return <span key={line.name} className="absolute ml-[10px] -translate-y-1/2 whitespace-nowrap rounded-[4px] bg-panel px-[5px] py-px text-small text-ink-2" style={{ left: `${x(year)}%`, top: `${y(value)}%` }}><b className="text-ink">{`${value}${chart.unit}`}</b> {line.name}</span>;
          })}
          {steps.map((value) => <span key={value} className="absolute left-full ml-[8px] -translate-y-1/2 text-small tabular-nums text-ink-3" style={{ top: `${y(value)}%` }}>{value === 0 ? '0' : `${value}${chart.unit}`}</span>)}
          <span className="absolute left-0 top-full mt-[6px] text-small text-ink-3">{from}</span>
          <span className="absolute top-full mt-[6px] -translate-x-1/2 text-small text-ink-3" style={{ left: `${x(chart.drawnTo)}%` }}>{chart.drawnTo}</span>
          <span className="absolute right-0 top-full mt-[6px] text-small text-ink-3">{to}</span>
        </>
      )}
    </div>
  );
}

/** Full accounts as a solid bar, the company's own figure as a dashed outline beside it: never two solid bars. */
function Pair({ chart }: { chart: Extract<Chart, { kind: 'pair' }> }) {
  const both = [{ ...chart.full, own: false }, { ...chart.own, own: true }];
  const up = Math.max(0, ...both.map(({ value }) => value));
  const down = Math.max(0, ...both.map(({ value }) => -value));
  // 72px of the 120px is for the bars; the rest holds the figures above and below them.
  const scale = 72 / (up + down);
  return (
    <ul className="grid grid-cols-2 text-center">
      {both.map(({ name, value, own }) => (
        <li key={name}>
          <span className="relative block h-[120px]">
            <span aria-hidden className="absolute inset-x-0 h-px bg-ink-3" style={{ top: `${24 + up * scale}px` }} />
            <span aria-hidden className={`absolute left-[28%] right-[28%] ${own ? 'border-2 border-dashed border-ink-3' : value < 0 ? 'bg-negative' : 'bg-ink-3'} ${value < 0 ? 'rounded-b-[4px]' : 'rounded-t-[4px]'}`} style={{ top: `${24 + (value < 0 ? up : up - value) * scale}px`, height: `${Math.abs(value) * scale}px` }} />
            <b className="absolute inset-x-0 text-sub tabular-nums text-ink" style={{ top: `${value < 0 ? 26 + (up - value) * scale : 24 + (up - value) * scale - 22}px` }}>{perHundred(value)}</b>
          </span>
          <span className="block text-small leading-tight text-ink-3">{name}</span>
        </li>
      ))}
    </ul>
  );
}

function Bubbles({ chart, small }: { chart: Extract<Chart, { kind: 'bubbles' }>; small: boolean }) {
  const all = chart.groups.flatMap((group) => group.items.map((item) => ({ ...item, finished: group.finished })));
  const most = Math.max(...all.map((item) => item.value));
  // The circle's area is the money, so its width goes by the square root.
  const wide = (value: number, largest: number) => Math.round(Math.sqrt(value / most) * largest);
  const look = (finished: boolean) => (finished ? 'bg-series-1' : 'border-2 border-dashed border-series-2');
  if (small) {
    return (
      <div aria-hidden className="flex items-center gap-[3px]">
        {all.sort((a, b) => b.value - a.value).map((item) => <span key={item.name} className={`aspect-square shrink rounded-full ${look(item.finished)}`} style={{ flexBasis: `${wide(item.value, 34)}%` }} />)}
      </div>
    );
  }
  return (
    <div className="grid gap-[16px]">
      {chart.groups.map((group) => (
        <div key={group.name}>
          <h3 className="mb-[6px] flex items-center gap-[8px] text-sub font-semibold text-ink-2"><span aria-hidden className={`h-[12px] w-[12px] shrink-0 rounded-full ${look(group.finished)}`} />{group.name}</h3>
          <ul className="flex flex-wrap items-end gap-x-[14px] gap-y-[8px]">
            {group.items.map((item) => (
              <li key={item.name} style={{ width: `${Math.max(82, wide(item.value, 86))}px` }}>
                <span aria-hidden className={`block rounded-full ${look(group.finished)}`} style={{ width: `${wide(item.value, 86)}px`, height: `${wide(item.value, 86)}px` }} />
                <b className="mt-[4px] block whitespace-nowrap text-sub tabular-nums text-ink">{item.text}</b>
                <span className="block text-small leading-tight text-ink-2">{item.name}</span>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </div>
  );
}

function Squares({ chart, small }: { chart: Extract<Chart, { kind: 'squares' }>; small: boolean }) {
  const grid = (
    <div role={small ? undefined : 'img'} aria-label={small ? undefined : `${chart.count} squares. ${chart.each}`} aria-hidden={small || undefined} className={`grid ${small ? 'gap-px' : 'max-w-[420px] gap-[2px]'}`} style={{ gridTemplateColumns: `repeat(${chart.across}, minmax(0, 1fr))` }}>
      {Array.from({ length: chart.count }, (_, index) => <span key={index} className={`aspect-square bg-negative ${small ? 'rounded-[2px]' : 'rounded-[4px]'}`} />)}
    </div>
  );
  return small ? grid : <div>{grid}<p className="mt-[12px] text-small text-ink-3">{chart.each}</p></div>;
}

export function SpreadLine({ dots, reach }: { dots: readonly { company: string; kept: number }[]; reach: number }) {
  return (
    <span aria-hidden className="relative mx-[7px] mt-[2px] block h-[16px]">
      <span className="absolute inset-x-0 top-1/2 h-[2px] -translate-y-1/2 bg-line" />
      <span className="absolute inset-y-0 left-1/2 w-px bg-ink-3" />
      {dots.map(({ company, kept }) => <span key={company} data-dot={kept < 0 ? 'lost' : 'kept'} className={`absolute top-1/2 h-[12px] w-[12px] -translate-x-1/2 -translate-y-1/2 rounded-full ring-2 ring-panel ${kept < 0 ? 'bg-negative' : 'bg-ink-3'}`} style={{ left: `${50 + (kept / reach) * 50}%` }} />)}
    </span>
  );
}

/** The tile's copy of the spread: a line a kind, a dot a company, red for a loss. */
export function SpreadSmall({ rows, reach }: { rows: readonly { name: string; dots: readonly { company: string; kept: number }[] }[]; reach: number }) {
  return (
    <span aria-hidden className={`relative flex flex-col justify-between py-[3px] ${TILE}`}>
      <span className="absolute inset-y-0 left-1/2 w-px bg-line-strong" />
      {rows.map(({ name, dots }) => (
        <span key={name} className="relative block h-[5px]">
          <span className="absolute inset-x-0 top-1/2 h-px bg-line" />
          {dots.map(({ company, kept }) => <span key={company} className={`absolute top-1/2 h-[5px] w-[5px] -translate-x-1/2 -translate-y-1/2 rounded-full ${kept < 0 ? 'bg-negative' : 'bg-ink-3'}`} style={{ left: `${50 + (kept / reach) * 50}%` }} />)}
        </span>
      ))}
    </span>
  );
}

/** Two funds as two bars: each one's five largest holdings, and the rest in grey. Where Lyra has added up how much of a fund is the theme, a bar a fund of that instead. */
export function FundsSmall({ funds }: { funds: readonly FactFund<string>[] }) {
  if (funds.some(({ mainly }) => mainly)) {
    return (
      <span aria-hidden className="grid gap-[4px] lg:gap-[12px]">
        {funds.slice(0, 4).map((fund) => <span key={`${fund.code}-${fund.exchange}`} className="block h-[9px] overflow-hidden rounded-[3px] bg-line lg:h-[18px]"><span className="block h-full bg-series-7" style={{ width: `${fund.mainly?.pct ?? 0}%` }} /></span>)}
      </span>
    );
  }
  return (
    <span aria-hidden className="grid gap-[10px] lg:gap-[28px]">
      {funds.slice(0, 2).map((fund) => (
        <span key={`${fund.code}-${fund.exchange}`} className="flex h-[15px] gap-px overflow-hidden rounded-[4px] bg-line lg:h-[34px]">
          {fund.largest.map(({ name, pct }, index) => <span key={name} className={BG[(index + 1) as Slot]} style={{ width: `${pct}%` }} />)}
        </span>
      ))}
    </span>
  );
}

/** Attacks stopped at a shield, with a computer and its cloud behind it. Lyra's own drawing. */
export function Shield({ small = false }: { small?: boolean }) {
  const hits = [[14, 40, 6, 52], [34, 70, 7, 71], [10, 100, 5, 91], [58, 46, 5, 55], [62, 98, 6, 89]] as const;
  return (
    <svg viewBox="0 0 300 142" aria-hidden className={`block w-full ${small ? TILE : 'h-[180px]'}`}>
      <g transform={small ? undefined : 'translate(0 10)'}>
        {hits.map(([cx, cy, r, end]) => (
          <g key={`${cx}-${cy}`}>
            <path d={`M${cx + 9} ${cy} L104 ${end}`} className="stroke-negative" strokeWidth={1.6} strokeDasharray="3 5" strokeLinecap="round" fill="none" opacity={0.7} />
            <circle cx={cx} cy={cy} r={r} className="fill-negative" />
            <path d={`M${cx - r * 0.4} ${cy - r * 0.4} L${cx + r * 0.4} ${cy + r * 0.4} M${cx + r * 0.4} ${cy - r * 0.4} L${cx - r * 0.4} ${cy + r * 0.4}`} className="stroke-panel" strokeWidth={1.6} strokeLinecap="round" />
          </g>
        ))}
        <path d="M142 16 L106 30 V72 C106 104 124 120 142 129 C160 120 178 104 178 72 V30 Z" className="fill-series-1" />
        <rect x={126} y={66} width={32} height={27} rx={5} className="fill-panel" />
        <path d="M132 66 V57 a10 10 0 0 1 20 0 V66" className="stroke-panel" strokeWidth={5} strokeLinecap="round" fill="none" />
        <circle cx={142} cy={78} r={3.5} className="fill-series-1" />
        <rect x={140.6} y={79} width={2.8} height={8} rx={1} className="fill-series-1" />
        <rect x={206} y={62} width={72} height={46} rx={5} className="fill-ink" />
        <rect x={210} y={66} width={64} height={38} rx={2} className="fill-series-3" />
        <rect x={198} y={110} width={88} height={6} rx={3} className="fill-line-strong" />
        {[[72, 34], [80, 48], [88, 26], [96, 42]].map(([top, width]) => <rect key={top} x={216} y={top} width={width} height={4} rx={2} className="fill-panel" opacity={0.85} />)}
        <path d="M222 48 a11 11 0 0 1 2 -21.5 a15 15 0 0 1 28.5 3 a9.5 9.5 0 0 1 1.5 18.5 Z" className="fill-series-7" />
      </g>
    </svg>
  );
}
