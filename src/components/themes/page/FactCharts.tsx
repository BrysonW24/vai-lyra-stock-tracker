/**
 * The pictures of the ten-part theme page (cybersecurity-third-2026-12-25.html). Each draws figures from the
 * theme's facts file and nothing else. `small` is the copy on a part's tile: the same figures with no words,
 * because the tile's own line says it. A colour here is a name, except red, which is money lost or harm done.
 */
import { ICON } from '@/components/ScreenKit';
import type { Chart, FactFund, Slot, SpreadDot } from '@/lib/theme-facts';
import { BG, FILL, HATCH, perHundred, STROKE, TILE } from './chart-look';
import { FACT_ICONS } from './fact-icons';
import { Areas, Coins, Double, Falls, LostSold, Marks, Tally } from './ResultCharts';
import { Changes, Counts, Guesses, Shares, SignedBars, Swing, Years } from './MarketCharts';
import { Crowd, Growth, Timeline } from './MoneyCharts';
import { RentedMachine } from './pictures';

export function KeyDot({ slot }: { slot: Slot | 'bad' | 'ink' }) {
  return <span aria-hidden className={`inline-block h-[10px] w-[10px] shrink-0 rounded-full ${slot === 'bad' ? 'bg-negative' : slot === 'ink' ? 'bg-ink' : BG[slot]}`} />;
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
    case 'shares': return <Shares chart={chart} small={small} />;
    case 'years': return <Years chart={chart} small={small} />;
    case 'guesses': return <Guesses chart={chart} small={small} />;
    case 'swing': return <Swing chart={chart} small={small} />;
    case 'changes': return <Changes chart={chart} small={small} />;
    case 'counts': return <Counts chart={chart} />;
    case 'crowd': return <Crowd chart={chart} small={small} />;
    case 'timeline': return <Timeline chart={chart} small={small} />;
    case 'growth': return <Growth chart={chart} small={small} />;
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
        <li key={name} className="grid grid-cols-[108px_minmax(0,1fr)_72px] items-center gap-[8px] leading-tight">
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
  const { full, own } = chart;
  return <SignedBars rows={[{ ...full, look: full.value < 0 ? 'bg-negative' : 'bg-ink-3' }, { ...own, look: 'border-2 border-dashed border-ink-3' }]} />;
}

function Bubbles({ chart, small }: { chart: Extract<Chart, { kind: 'bubbles' }>; small: boolean }) {
  const all = chart.groups.flatMap((group) => group.items.map((item) => ({ ...item, group })));
  const most = Math.max(...all.map((item) => item.value));
  // The circle's area is the money, so its width goes by the square root.
  const wide = (value: number, largest: number) => Math.round(Math.sqrt(value / most) * largest);
  const look = ({ finished, slot }: (typeof chart.groups)[number]) => (slot ? BG[slot] : finished ? 'bg-series-1' : 'border-2 border-dashed border-series-2');
  if (small) {
    return (
      <div aria-hidden className="flex items-center gap-[3px]">
        {all.sort((a, b) => b.value - a.value).map((item) => <span key={item.name} className={`aspect-square shrink rounded-full ${look(item.group)}`} style={{ flexBasis: `${wide(item.value, 34)}%` }} />)}
      </div>
    );
  }
  return (
    <div className="grid gap-[16px]">
      {chart.groups.map((group) => (
        <div key={group.name}>
          <h3 className="mb-[6px] flex items-center gap-[8px] text-sub font-semibold text-ink-2"><span aria-hidden className={`h-[12px] w-[12px] shrink-0 rounded-full ${look(group)}`} />{group.name}</h3>
          <ul className="flex flex-wrap items-end gap-x-[14px] gap-y-[8px]">
            {group.items.map((item) => (
              <li key={item.name} style={{ width: `${Math.max(82, wide(item.value, 86))}px` }}>
                <span aria-hidden className={`block rounded-full ${look(group)}`} style={{ width: `${wide(item.value, 86)}px`, height: `${wide(item.value, 86)}px` }} />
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

type Dot = Pick<SpreadDot<string>, 'company' | 'kept' | 'was' | 'whole'>;
/** Red is a loss, a ring is an earlier year or a whole company that does much more, and the row's own colour is only given where the page talks about that row. */
const dotLook = ({ kept, was, whole }: Dot, slot: Slot | undefined) => (was || (whole && kept >= 0) ? `border-2 bg-panel ${kept < 0 ? 'border-negative' : 'border-ink-3'}` : kept < 0 ? 'bg-negative' : slot ? BG[slot] : 'bg-ink-3');

/** Nought is in the middle, or near the left where every loss sits together at the edge. */
const EDGE = 12;
const along = (kept: number, reach: number, losses?: 'edge') => (losses ? (kept < 0 ? 0 : EDGE + (kept / reach) * (100 - EDGE)) : 50 + (kept / reach) * 50);
export const spreadMarks = (reach: number, losses?: 'edge') => (losses ? [[0, 'Loss'] as const, ...[1, 2, 3].map((step) => [along((reach / 3) * step, reach, losses), perHundred((reach / 3) * step)] as const)] : [-1, -0.5, 0, 0.5, 1].map((share) => [50 + share * 50, share === 0 ? '0' : perHundred(reach * share)] as const));

export function SpreadLine({ dots, reach, slot, losses }: { dots: readonly Dot[]; reach: number; slot?: Slot; losses?: 'edge' }) {
  return (
    <span aria-hidden className="relative mx-[7px] mt-[2px] block h-[16px]">
      <span className="absolute right-0 top-1/2 h-[2px] -translate-y-1/2 bg-line" style={{ left: losses ? `${EDGE}%` : 0 }} />
      <span className="absolute inset-y-0 w-px bg-ink-3" style={{ left: `${along(0, reach, losses)}%` }} />
      {dots.map((dot) => <span key={`${dot.company}${dot.was ?? ''}`} data-dot={dot.kept < 0 ? 'lost' : 'kept'} className={`absolute top-1/2 h-[12px] w-[12px] -translate-x-1/2 -translate-y-1/2 rounded-full ring-2 ring-panel ${dotLook(dot, slot)}`} style={{ left: `${along(dot.kept, reach, losses)}%` }} />)}
    </span>
  );
}

/** The tile's copy of the spread: a line a kind, a dot a company, red for a loss. */
export function SpreadSmall({ rows, reach, losses }: { rows: readonly { name: string; slot?: Slot; dots: readonly Dot[] }[]; reach: number; losses?: 'edge' }) {
  return (
    <span aria-hidden className={`relative flex flex-col justify-between py-[3px] ${TILE}`}>
      <span className="absolute inset-x-[3px] inset-y-0"><span className="absolute inset-y-0 w-px bg-line-strong" style={{ left: `${along(0, reach, losses)}%` }} /></span>
      {rows.map(({ name, slot, dots }) => (
        <span key={name} className="relative mx-[3px] block h-[5px]">
          <span className="absolute inset-x-0 top-1/2 h-px bg-line" />
          {dots.filter(({ was }) => !was).map((dot) => <span key={dot.company} className={`absolute top-1/2 h-[5px] w-[5px] -translate-x-1/2 -translate-y-1/2 rounded-full ${dot.whole ? 'border border-ink-3 bg-panel' : dotLook(dot, slot)}`} style={{ left: `${along(dot.kept, reach, losses)}%` }} />)}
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
