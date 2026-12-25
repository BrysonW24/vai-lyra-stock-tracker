/**
 * The theme page's pictures of what came of something (quantum-second-2026-12-25.html): dates met or missed,
 * money lost beside money sold, falls, and how many of a number are done. Red is only ever a loss, a fall or a miss.
 */
import { Check, Clock, Undo2, X, type LucideIcon } from 'lucide-react';
import { ICON } from '@/components/ScreenKit';
import type { Chart } from '@/lib/theme-facts';
import { TILE } from './chart-look';

type Of<K extends Chart['kind']> = Extract<Chart, { kind: K }>;

/** Both areas on one scale: a side goes by the square root of its value. */
export function Areas({ chart, small }: { chart: Of<'areas'>; small: boolean }) {
  const { big, small: little } = chart;
  const wide = small ? 92 : 210;
  const high = small ? 50 : 118;
  const side = Math.sqrt((little.value / big.value) * wide * high);
  // On a narrow phone the big box is narrower than it would like. Both sizes come from this one width, so they always share a scale.
  const base = `min(${wide}px, 52vw)`;
  if (small) return <span aria-hidden className="flex items-end gap-[14px]"><span className="block rounded-[2px] bg-line-strong" style={{ width: wide, height: high }} /><span className="mb-[4px] grid h-[14px] w-[14px] place-items-center rounded-full border border-series-7"><span className="block bg-series-7" style={{ width: side, height: side }} /></span></span>;
  return (
    <div className="flex items-end gap-[8px]">
      <span className="grid shrink-0 place-items-center rounded-[4px] bg-line-strong text-small font-semibold text-ink" style={{ width: base, aspectRatio: `${wide} / ${high}` }}><span className="rounded-full bg-panel px-[8px] py-[2px]">{big.name}</span></span>
      <span className="grid shrink-0 justify-items-center gap-[4px] text-small font-semibold text-ink">{little.name}<span aria-hidden className="block aspect-square bg-series-7" style={{ width: `calc(${base} * ${(side / wide).toFixed(5)})` }} /></span>
    </div>
  );
}

const MARK: Record<Of<'marks'>['marks'][number]['result'], { icon: LucideIcon; box: string; words: string }> = {
  Met: { icon: Check, box: 'bg-positive text-panel', words: 'text-positive' },
  Missed: { icon: X, box: 'bg-negative text-panel', words: 'text-negative-soft' },
  'Not shown': { icon: Clock, box: 'border-2 border-dashed border-ink-3 text-ink-3', words: 'text-ink-2' },
  Changed: { icon: Undo2, box: 'border-2 border-dashed border-ink-3 text-ink-3', words: 'text-ink-2' },
};

export function Marks({ chart, small }: { chart: Of<'marks'>; small: boolean }) {
  if (small) {
    return (
      <span aria-hidden className="flex w-full min-w-0 gap-[3px]">
        {chart.marks.map(({ name, result }, at) => {
          const { icon: Icon, box } = MARK[result];
          return <span key={`${name}-${at}`} className={`grid aspect-square w-0 min-w-0 max-w-[44px] flex-1 place-items-center rounded-[6px] ${box}`}><Icon strokeWidth={ICON.stroke} className="h-auto w-[60%] max-w-[14px]" /></span>;
        })}
      </span>
    );
  }
  return (
    <ul className="-mx-[8px] grid auto-cols-fr grid-flow-col gap-[2px] text-center text-small leading-tight">
      {chart.marks.map(({ name, year, result }, at) => {
        const { icon: Icon, box, words } = MARK[result];
        return (
          <li key={`${name}-${at}`} className="min-w-0">
            <span aria-hidden className={`mx-auto mb-[6px] grid h-[44px] w-[44px] place-items-center rounded-cell ${box}`}><Icon size={ICON.body} strokeWidth={ICON.stroke} /></span>
            <b className="block text-ink">{name}</b>
            <span className="block text-ink-3">{year}</span>
            <b className={`block ${words}`}>{result}</b>
          </li>
        );
      })}
    </ul>
  );
}

const COIN = 'grid h-[36px] w-[36px] shrink-0 place-items-center rounded-full text-body font-bold text-panel';

export function Coins({ lost }: { lost: number }) {
  const coins = Math.ceil(lost);
  return (
    <div className="grid gap-[8px] text-body font-semibold text-ink">
      <p className="flex items-center gap-[8px]"><span aria-hidden className={`${COIN} bg-series-3`}>$</span>sold</p>
      <p className="flex flex-wrap items-center gap-[4px]">
        {Array.from({ length: coins }, (_, at) => <span key={at} aria-hidden className={`${COIN} bg-negative`} style={at === coins - 1 && lost < coins ? { clipPath: `inset(0 ${Math.round((coins - lost) * 100)}% 0 0)` } : undefined}>$</span>)}
        <span className="ml-[4px]">lost</span>
      </p>
    </div>
  );
}

export function Double({ chart }: { chart: Of<'double'> }) {
  const most = (pick: 'a' | 'b') => Math.max(...chart.rows.map((row) => { const figure = row[pick]; return typeof figure === 'string' ? 0 : figure.value; }));
  const [a, b] = [most('a'), most('b')];
  return (
    <table className="w-full table-fixed text-left text-sub">
      <thead>
        <tr className="align-bottom text-small text-ink-2">
          <th scope="col" className="w-[36%] pb-[6px]"><span className="sr-only">Company</span></th>
          <th scope="col" className="pb-[6px] pr-[8px] font-semibold text-negative-soft">{chart.heads[0]}</th>
          <th scope="col" className="pb-[6px] font-semibold">{chart.heads[1]}</th>
        </tr>
      </thead>
      <tbody>
        {chart.rows.map((row) => (
          <tr key={row.name}>
            <th scope="row" className="py-[6px] pr-[8px] font-normal leading-tight text-ink">{row.name}</th>
            {([['a', row.a, a, 'bg-negative'], ['b', row.b, b, 'bg-series-2']] as const).map(([key, figure, largest, colour]) => (
              <td key={key} className={`py-[6px] ${key === 'a' ? 'pr-[8px]' : ''}`}>
                {typeof figure === 'string' ? <span className="text-small text-ink-3">{figure}</span> : (
                  <>
                    <b className="block tabular-nums text-ink">{figure.text}</b>
                    <span aria-hidden className={`mt-[2px] block h-[8px] min-w-[2px] rounded-r-[4px] ${colour}`} style={{ width: `${(figure.value / largest) * 100}%` }} />
                  </>
                )}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** 0.7 stays 0.7; everything larger is a whole number. */
const whole = (value: number) => (value < 1 ? String(value) : String(Math.round(value)));

export function LostSold({ chart, small }: { chart: Of<'lost-sold'>; small: boolean }) {
  const lost = Math.max(...chart.rows.map((row) => row.lost));
  const sold = Math.max(...chart.rows.map((row) => row.sold));
  const line = (lost / (lost + sold)) * 100;
  const bar = (row: Of<'lost-sold'>['rows'][number], high: string) => (
    <span aria-hidden className={`relative block ${high}`}>
      <span className="absolute inset-y-0 min-w-[2px] rounded-l-[3px] bg-negative" style={{ right: `${100 - line}%`, width: `${(row.lost / (lost + sold)) * 100}%` }} />
      <span className="absolute inset-y-0 min-w-[2px] rounded-r-[3px] bg-series-3" style={{ left: `${line}%`, width: `${(row.sold / (lost + sold)) * 100}%` }} />
    </span>
  );
  if (small) return <span aria-hidden className={`grid content-between ${TILE}`}>{chart.rows.map((row) => <span key={row.name}>{bar(row, 'h-[6px] lg:h-[14px]')}</span>)}</span>;
  return (
    <table className="w-full table-fixed text-sub">
      <thead>
        <tr className="text-small">
          <th scope="col" className="w-[34%] pb-[6px] text-left font-normal text-ink-3">{chart.unit}</th>
          <th scope="col" className="w-[14%] pb-[6px] text-right font-semibold text-negative-soft">Lost</th>
          <td />
          <th scope="col" className="w-[16%] pb-[6px] text-right font-semibold text-ink-2">Sold</th>
        </tr>
      </thead>
      <tbody>
        {chart.rows.map((row) => (
          <tr key={row.name}>
            <th scope="row" className="py-[5px] pr-[4px] text-left font-normal leading-tight text-ink">{row.name}</th>
            <td className="text-right font-semibold tabular-nums text-ink">{whole(row.lost)}</td>
            <td className="px-[8px]">{bar(row, 'h-[14px]')}</td>
            <td className="text-right font-semibold tabular-nums text-ink">{whole(row.sold)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export function Tally({ chart }: { chart: Of<'tally'> }) {
  return (
    <div>
      <div aria-hidden className="flex max-w-[420px] gap-[4px]">{Array.from({ length: chart.count }, (_, at) => <span key={at} className={`aspect-square min-w-0 flex-1 rounded-[6px] ${at < chart.done ? 'bg-series-3' : 'border border-dashed border-ink-3'}`} />)}</div>
      <ul className="mt-[12px] grid gap-[4px] text-small text-ink-2">
        <li className="flex items-center gap-[8px]"><span aria-hidden className="h-[10px] w-[10px] shrink-0 rounded-full bg-series-3" />{chart.doneWords}</li>
        <li className="flex items-center gap-[8px]"><span aria-hidden className="h-[10px] w-[10px] shrink-0 rounded-full border border-dashed border-ink-3" />{chart.restWords}</li>
      </ul>
    </div>
  );
}

export function Falls({ chart, small }: { chart: Of<'falls'>; small: boolean }) {
  if (small) {
    return (
      <span aria-hidden className={`flex items-start gap-[10%] border-t border-ink-3 px-[6%] ${TILE}`}>
        {chart.rows.map(({ name, when, pct }) => <span key={`${name}-${when}`} className="flex-1 rounded-b-[3px] bg-negative" style={{ height: `${pct}%` }} />)}
      </span>
    );
  }
  return (
    <ul className="grid auto-cols-fr grid-flow-col border-t-2 border-ink-3 text-center">
      {chart.rows.map(({ name, when, pct }) => (
        <li key={`${name}-${when}`} className="flex min-w-0 flex-col">
          <span className="block h-[150px]">
            <span aria-hidden className="mx-auto block w-[64%] rounded-b-[4px] bg-negative" style={{ height: `${pct * 1.25}px` }} />
            <b className="mt-[2px] block text-sub tabular-nums text-ink">{`\u2212${pct}%`}</b>
          </span>
          <span className="text-small leading-tight text-ink-3">{name}<br />{when}</span>
        </li>
      ))}
    </ul>
  );
}
