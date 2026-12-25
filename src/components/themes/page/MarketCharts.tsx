/**
 * The theme page's pictures of a whole market over the years (semiconductors-third-2026-12-25.html): what it sells,
 * how sales rose and fell, and how far apart the guesses are. Red is only ever a fall or a loss; orange marks the
 * thing the words beside it name.
 */
import { ICON } from '@/components/ScreenKit';
import type { Chart } from '@/lib/theme-facts';
import { BG, HATCH, perHundred, TILE } from './chart-look';
import { FACT_ICONS } from './fact-icons';

type Of<K extends Chart['kind']> = Extract<Chart, { kind: K }>;
const signed = (pct: number) => `${pct < 0 ? '\u2212' : '+'}${Math.abs(pct)}%`;

/** A name too small to fit its block is in the rows under it, in the same colour. */
export function Shares({ chart, small }: { chart: Of<'shares'>; small: boolean }) {
  return (
    <div aria-hidden className={`flex gap-[2px] ${small ? TILE : 'h-[118px] lg:h-[180px]'}`}>
      {chart.columns.map((column) => (
        <span key={column[0]!.name} className="flex min-w-0 basis-0 flex-col gap-[2px]" style={{ flexGrow: column.reduce((sum, { share }) => sum + share, 0) }}>
          {column.map(({ name, share, icon, slot }) => {
            const Icon = FACT_ICONS[icon];
            return <span key={name} className={`grid min-h-0 basis-0 place-items-center overflow-hidden rounded-[3px] text-panel ${BG[slot]}`} style={{ flexGrow: share }}>{small || share < 10 ? null : <Icon size={ICON.body} strokeWidth={ICON.stroke} />}</span>;
          })}
        </span>
      ))}
    </div>
  );
}

const inWords = (value: number, unit: string) => (value === 0 ? '0' : unit === 'B' && value >= 1000 ? `${Number((value / 1000).toFixed(1))}T` : `${value}${unit}`);

export function Years({ chart, small }: { chart: Of<'years'>; small: boolean }) {
  const { rows, soFar, steps, unit } = chart;
  const top = steps[steps.length - 1]!;
  const tall = (value: number) => `${(value / top) * 100}%`;
  const fell = (at: number) => at > 0 && rows[at]![1] < rows[at - 1]![1];
  if (small) {
    return (
      <span aria-hidden className={`flex items-end gap-[3px] ${TILE}`}>
        {rows.map(([year, value], at) => <span key={year} className={`min-w-0 flex-1 ${at === rows.length - 1 ? 'bg-ink-3' : 'bg-line-strong'}`} style={{ height: tall(value) }} />)}
        {soFar ? <span className="min-w-0 flex-1 border border-series-1" style={{ height: tall(soFar.value) }} /> : null}
      </span>
    );
  }
  const said = rows.map(([year, value], at) => `${year}: ${inWords(value, unit)}${fell(at) ? ', down' : ''}`).join('. ');
  return (
    <div>
      <div role="img" aria-label={`${said}.${soFar ? ` ${soFar.year}, ${soFar.note}: ${inWords(soFar.value, unit)}.` : ''}`} className="relative mb-[24px] mr-[42px] mt-[8px] h-[160px] lg:h-[220px]">
        {steps.map((step) => (
          <span key={step} className="absolute inset-x-0 h-px bg-line" style={{ bottom: tall(step) }}>
            <span className="absolute left-full top-0 ml-[8px] -translate-y-1/2 whitespace-nowrap text-small tabular-nums text-ink-3">{inWords(step, unit)}</span>
          </span>
        ))}
        <span className="absolute inset-0 flex items-end gap-[5px] px-[2px]">
          {rows.map(([year, value], at) => (
            <span key={year} className={`relative min-w-0 flex-1 ${fell(at) ? 'bg-series-2' : 'bg-series-1'}`} style={{ height: tall(value) }}>
              {year % 5 === 0 ? <span className="absolute left-1/2 top-full mt-[6px] -translate-x-1/2 text-small text-ink-3">{year}</span> : null}
            </span>
          ))}
          {soFar ? (
            <span className="relative min-w-0 flex-1 border-2 border-series-1" style={{ ...HATCH, height: tall(soFar.value) }}>
              <span className="absolute right-full top-0 mr-[8px] whitespace-nowrap text-right text-small leading-[1.3] text-ink-2"><b className="block text-ink">{soFar.year} so far</b>{soFar.note}</span>
            </span>
          ) : null}
        </span>
      </div>
      <Key items={[['bg-series-1', 'Up'], ['bg-series-2', 'Down on the year before']]} />
    </div>
  );
}

function Key({ items }: { items: readonly (readonly [string, string])[] }) {
  return <ul className="flex flex-wrap gap-x-[14px] gap-y-[4px] text-small text-ink-2">{items.map(([colour, words]) => <li key={words} className="inline-flex items-center gap-[6px]"><span aria-hidden className={`h-[10px] w-[10px] shrink-0 rounded-full ${colour}`} />{words}</li>)}</ul>;
}

const SMALLER: Record<string, string> = { T: 'B', B: 'M', M: 'k' };
/** One decimal at most, and a figure too small for its unit in the next one down: 0.007M is "7k". */
const said1 = (value: number, unit: string) => (value > 0 && value < 0.1 && SMALLER[unit] ? `${Math.round(value * 1000)}${SMALLER[unit]}` : `${Number(value.toFixed(1))}${unit}`);

export function Guesses({ chart, small }: { chart: Of<'guesses'>; small: boolean }) {
  const { years: [from, to], at: guessed, top, unit, sold, ahead, guesses } = chart;
  const x = (year: number) => ((year - from) / (to - from)) * 100;
  const y = (value: number) => 100 - (value / top) * 100;
  const line = (points: readonly (readonly [number, number])[]) => `M${points.map(([year, value]) => `${x(year).toFixed(1)} ${y(value).toFixed(1)}`).join(' L')}`;
  const last = sold[sold.length - 1]!;
  const end = ahead[ahead.length - 1];
  const values = guesses.map(({ value }) => value);
  const said = `Sold ${said1(last[1], unit)} in ${last[0]}.${end ? ` Forecast ${said1(end[1], unit)} in ${end[0]}.` : ''} Guesses for ${guessed}: ${guesses.map(({ name, value }) => `${name} ${said1(value, unit)}`).join(', ')}.`;
  return (
    <div className={small ? `py-[5px] ${TILE}` : undefined}>
      <div role={small ? undefined : 'img'} aria-label={small ? undefined : `${said} No line after ${guessed}.`} aria-hidden={small || undefined} className={small ? 'relative h-full' : 'relative mb-[24px] mr-[32px] mt-[8px] h-[200px] lg:h-[240px]'}>
        <span className="absolute inset-y-0 right-0" style={{ ...HATCH, left: `calc(${x(guessed)}% + 4px)` }} />
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 h-full w-full overflow-visible" aria-hidden>
          {(small ? [0] : [0, 1, 2, 3].map((step) => (top / 3) * step)).map((value) => <path key={value} d={`M0 ${y(value)} H100`} className="stroke-line" strokeWidth={1} vectorEffect="non-scaling-stroke" fill="none" />)}
          <path d={`M${x(last[0])} ${y(last[1])} L${x(guessed)} ${y(Math.max(...values))} V${y(Math.min(...values))} Z`} className="fill-series-2" opacity={0.2} />
          <path d={line(sold)} className="stroke-series-1" strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" fill="none" />
          {ahead.length > 0 && !small ? <path d={line([last, ...ahead])} className="stroke-series-1" strokeWidth={2} strokeDasharray="4 4" vectorEffect="non-scaling-stroke" fill="none" /> : null}
        </svg>
        {sold.length === 1 && !small ? <span className="absolute h-[10px] w-[10px] -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-panel bg-series-1" style={{ left: `${x(last[0])}%`, top: `${y(last[1])}%` }} /> : null}
        {small ? null : ahead.map(([year, value]) => <span key={year} className="absolute h-[10px] w-[10px] -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-panel bg-series-1" style={{ left: `${x(year)}%`, top: `${y(value)}%` }} />)}
        {guesses.map(({ name, value, older }) => <span key={name} className={`absolute h-[10px] w-[10px] -translate-x-1/2 -translate-y-1/2 rounded-full ${older ? 'border-2 border-series-2 bg-panel' : 'bg-series-2'}`} style={{ left: `${x(guessed)}%`, top: `${y(value)}%` }} />)}
        {small ? null : (
          <>
            {guesses.map(({ name, short, value }) => <span key={name} className="absolute ml-[10px] -translate-y-1/2 whitespace-nowrap rounded-[4px] bg-panel px-[4px] py-px text-small text-ink-2" style={{ left: `${x(guessed)}%`, top: `${y(value)}%` }}><b className="text-ink">{said1(value, unit)}</b> {short ? <><span className="min-[375px]:hidden">{short}</span><span className="hidden min-[375px]:inline">{name}</span></> : name}</span>)}
            {end ? <span className="absolute -translate-x-full -translate-y-1/2 pr-[9px] text-right text-small leading-[1.25] text-ink-2" style={{ left: `${x(end[0])}%`, top: `${y(end[1])}%` }}><b className="block text-ink">{said1(end[1], unit)}</b>{end[0]}</span> : null}
            {[0, 1, 2, 3].map((step) => <span key={step} className="absolute left-full ml-[8px] -translate-y-1/2 text-small tabular-nums text-ink-3" style={{ top: `${y((top / 3) * step)}%` }}>{step === 0 ? '0' : `${(top / 3) * step}${unit}`}</span>)}
            <span className="absolute left-0 top-full mt-[6px] text-small text-ink-3">{from}</span>
            <span className="absolute top-full mt-[6px] -translate-x-1/2 text-small text-ink-3" style={{ left: `${x(guessed)}%` }}>{guessed}</span>
            <span className="absolute right-0 top-full mt-[6px] text-small text-ink-3">{to}</span>
          </>
        )}
      </div>
      {small ? null : <Key items={[['bg-series-1', end ? 'Sold, then forecast' : 'Sold'], ['bg-series-2', 'Guesses'], ...(guesses.some(({ older }) => older) ? [['border-2 border-series-2', "The same firm's older guess"] as const] : [])]} />}
    </div>
  );
}

/** Bars up and down from one line, each with its figure. 72px of the 120px is for the bars; the rest holds the figures. */
export function SignedBars({ rows, small = false }: { rows: readonly { name: string; value: number; look: string }[]; small?: boolean }) {
  const up = Math.max(0, ...rows.map(({ value }) => value));
  const down = Math.max(0, ...rows.map(({ value }) => -value));
  if (small) {
    return (
      <span aria-hidden className={`relative flex gap-[12%] px-[14%] ${TILE}`}>
        <span className="absolute inset-x-0 h-px bg-ink-3" style={{ top: `${(up / (up + down)) * 100}%` }} />
        {rows.map(({ name, value, look }) => <span key={name} className="relative flex-1"><span className={`absolute inset-x-0 ${look}`} style={{ top: `${((value < 0 ? up : up - value) / (up + down)) * 100}%`, height: `${(Math.abs(value) / (up + down)) * 100}%` }} /></span>)}
      </span>
    );
  }
  const scale = 72 / (up + down);
  return (
    <ul className="grid grid-cols-2 text-center">
      {rows.map(({ name, value, look }) => (
        <li key={name}>
          <span className="relative block h-[120px]">
            <span aria-hidden className="absolute inset-x-0 h-px bg-ink-3" style={{ top: `${24 + up * scale}px` }} />
            <span aria-hidden className={`absolute left-[28%] right-[28%] ${look} ${value < 0 ? 'rounded-b-[4px]' : 'rounded-t-[4px]'}`} style={{ top: `${24 + (value < 0 ? up : up - value) * scale}px`, height: `${Math.abs(value) * scale}px` }} />
            <b className="absolute inset-x-0 text-sub tabular-nums text-ink" style={{ top: `${value < 0 ? 26 + (up - value) * scale : 24 + (up - value) * scale - 22}px` }}>{perHundred(value)}</b>
          </span>
          <span className="block text-small leading-tight text-ink-3">{name}</span>
        </li>
      ))}
    </ul>
  );
}

export const Swing = ({ chart, small }: { chart: Of<'swing'>; small: boolean }) => <SignedBars small={small} rows={chart.rows.map((row) => ({ ...row, look: row.value < 0 ? 'bg-negative' : 'bg-series-2' }))} />;

/** Only a fall is written out: it is what the picture is there to show. */
export function Changes({ chart, small }: { chart: Of<'changes'>; small: boolean }) {
  const up = Math.max(0, ...chart.rows.map(([, pct]) => pct));
  const down = Math.max(0, ...chart.rows.map(([, pct]) => -pct));
  const share = (value: number) => (value / (up + down)) * 100;
  return (
    <div role={small ? undefined : 'img'} aria-label={small ? undefined : chart.rows.map(([year, pct]) => `${year} ${signed(pct)}`).join(', ')} aria-hidden={small || undefined}>
      <span className={`relative flex ${small ? `gap-[3px] ${TILE}` : 'mb-[18px] h-[120px] gap-[5px] lg:h-[180px]'}`}>
        <span className="absolute inset-x-0 h-px bg-ink-3" style={{ top: `${share(up)}%` }} />
        {chart.rows.map(([year, pct]) => (
          <span key={year} className="relative min-w-0 flex-1">
            <span className={`absolute inset-x-0 ${pct < 0 ? 'bg-negative' : 'bg-series-1'}`} style={{ top: `${share(pct < 0 ? up : up - pct)}%`, height: `${share(Math.abs(pct))}%` }} />
            {pct < 0 && !small ? <b className="absolute left-1/2 mt-[2px] -translate-x-1/2 whitespace-nowrap text-small tabular-nums text-ink" style={{ top: `${share(up - pct)}%` }}>{signed(pct)}</b> : null}
          </span>
        ))}
      </span>
      {small ? null : <span className="flex gap-[5px]">{chart.rows.map(([year]) => <span key={year} className="min-w-0 flex-1 text-center text-small text-ink-3">{`\u2019${String(year).slice(2)}`}</span>)}</span>}
    </div>
  );
}

export function Counts({ chart }: { chart: Of<'counts'> }) {
  return (
    <ul className="grid gap-[12px] text-sub">
      {chart.rows.map(({ name, count, slot }) => (
        <li key={name} className="grid grid-cols-[74px_minmax(0,1fr)_60px] items-center gap-[8px]">
          <b className="text-ink">{name}</b>
          <span aria-hidden className="flex max-w-[260px] gap-[3px]">{Array.from({ length: chart.of }, (_, at) => <span key={at} className={`h-[13px] min-w-0 flex-1 rounded-[3px] ${at < count ? BG[slot] : 'border border-line-strong'}`} />)}</span>
          <b className="whitespace-nowrap text-right tabular-nums text-ink">{count} of {chart.of}</b>
        </li>
      ))}
    </ul>
  );
}
