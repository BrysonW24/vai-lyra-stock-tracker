import type { ReactNode } from 'react';
import { Inbox } from 'lucide-react';
import { DataMark, DATA_MARK_CLASS, type DataLabelKind } from '@/components/phone/DataLabel';
import { EmptyState } from '@/components/phone/EmptyState';
import { type Figure, FigureText } from '@/components/phone/Figure';
import { StatTile } from '@/components/phone/StatTile';
import { formatCurrency, formatSharePrice } from '@/lib/format';

export type VisualState =
  | { kind: 'ready' }
  | { kind: DataLabelKind; updatedAt?: string }
  | { kind: 'loading' }
  | { kind: 'empty'; message: string; action: { label: string; href: string } }
  /** Row 522: the read failed. The frame says so in words; what the page can still show stays below. */
  | { kind: 'unavailable'; message: string };

/** One position and shape for provenance and non-ready states. Empty always gives a next step. */
export function StateMark({ state }: { state: VisualState }) {
  if (state.kind === 'ready') return null;
  if (state.kind === 'loading' || state.kind === 'empty' || state.kind === 'unavailable') {
    return <span className={DATA_MARK_CLASS} data-mark={state.kind}>{state.kind}</span>;
  }
  return <DataMark kind={state.kind} />;
}

export function StateFrame({ title, state, children, headingLevel = 2, className = '', headerClassName = '', loadingMessage }: {
  title: string; state: VisualState; children: ReactNode; headingLevel?: 1 | 2;
  className?: string; headerClassName?: string; loadingMessage?: string;
}) {
  const heading = headingLevel === 1
    ? <h1 className="text-lg font-semibold text-ink">{title}</h1>
    : <h2 className="text-sm font-semibold text-ink">{title}</h2>;
  return (
    <section className={`terminal-panel min-w-0 rounded-panel p-3 ${className}`} aria-busy={state.kind === 'loading' || undefined}>
      <div className={`flex items-center justify-between gap-2 ${headerClassName || 'mb-2'}`}>{heading}<StateMark state={state} /></div>
      {state.kind === 'empty' ? <EmptyState icon={Inbox} message={state.message} action={state.action} /> :
        state.kind === 'loading' ? <p role="status" className="animate-pulse text-sm text-ink-2">{loadingMessage ?? `Loading ${title.toLowerCase()}…`}</p> :
        <>
          {state.kind === 'unavailable' && <p role="status" className={`text-sm text-ink ${headerClassName ? 'px-3 pt-2' : 'mb-2'}`}>{state.message}</p>}
          <div className={state.kind === 'stale' ? 'opacity-70' : undefined}>{children}</div>
        </>}
      {state.kind === 'stale' && <p className="mt-2 text-xs text-ink-2">Last read {state.updatedAt ? new Date(state.updatedAt).toLocaleString('en-AU') : 'date unavailable'}</p>}
    </section>
  );
}

/** Neutral status words; the separate fact keeps its unit and time. */
export function StatusLine({ name, status, fact, asOf }: { name: string; status: string; fact: string; asOf: string }) {
  return <p className="flex min-w-0 items-baseline gap-x-2 overflow-x-auto whitespace-nowrap text-sm text-ink"><strong className="font-semibold">{name}</strong><span>{status}</span><span className="text-ink-2">{fact}</span><time className="text-xs text-ink-3">{asOf}</time></p>;
}

export function FigureTile({ label, figure, missing, asOf, source }: { label: string; figure: Figure; missing: string; asOf: string; source: string }) {
  return <StatTile eyebrow={label} figure={figure} missing={missing} sub={<>{asOf} · {source}</>} />;
}

const pct = (n: number) => `${Math.max(0, Math.min(100, n)).toFixed(1)}%`;
/**
 * Where a price sits against the reader's level. `distance` is the engine's own percent gap when the
 * screen has one (row 522: a page shows the figure the backend worked out, never a second sum); the
 * bar works it out only where no engine figure exists, as in the component gallery.
 *
 * `short` is the Watchlist render's .lvl, with its 10px above for a row: an 8px track, the level as a
 * 2px mark, the price as a 12px blue dot, and one line, "2% above your $430 level", with no price and no date on it (the label
 * keeps both). Whole percents from 1% up, one decimal under it; a whole-dollar level drops its cents.
 */
export function LevelBar({ current, level, currency, asOf, distance: given, short = false }: { current: number | null; level: number | null; currency: string; asOf: string; distance?: number | null; short?: boolean }) {
  if (current == null || level == null || !Number.isFinite(current) || !Number.isFinite(level) || level <= 0) return <p className="text-sm text-ink-2">Set a level and read a price to see the distance.</p>;
  const low = Math.min(current, level) * 0.9;
  const high = Math.max(current, level) * 1.1;
  const place = (value: number) => pct(((value - low) / (high - low || 1)) * 100);
  const distance = given != null && Number.isFinite(given) ? given : ((current - level) / level) * 100;
  const near = Math.abs(distance) <= 5;
  const relation = Math.abs(distance) < 0.05 ? 'at' : distance < 0 ? 'below' : 'above';
  const label = `${formatSharePrice(current, currency)} is ${Math.abs(distance).toFixed(1)} percent ${relation} your ${formatSharePrice(level, currency)} level, as of ${asOf}`;
  if (short) {
    const gap = Math.abs(distance);
    const words = relation === 'at' ? 'At' : `${gap >= 1 ? Math.round(gap) : gap.toFixed(1)}% ${relation}`;
    return <div className="mt-[10px]" aria-label={label}>
      <div className="relative h-[8px] rounded-full bg-well" aria-hidden>
        <span className="absolute -top-[3px] h-[14px] w-[2px] rounded-[2px] bg-ink" style={{ left: place(level) }} />
        <span className="absolute -top-[2px] -ml-[6px] h-[12px] w-[12px] rounded-full border-2 border-panel bg-blue" style={{ left: place(current) }} />
      </div>
      <p className="mt-[8px] text-sub text-ink-2"><b className="text-ink">{words}</b> your {formatSharePrice(level, currency).replace(/\.00$/, '')} level</p>
    </div>;
  }
  return <div className="space-y-2" aria-label={label}>
    <div className="relative h-5 rounded bg-line" aria-hidden>
      <span className="absolute top-0 h-5 w-0.5 bg-ink" style={{ left: place(level) }} />
      <span className={`absolute top-0 h-5 w-1 ${near ? 'bg-accent' : 'bg-blue-info'}`} style={{ left: place(current) }} />
    </div>
    <p className={`text-sm ${near ? 'text-accent' : 'text-ink'}`}>{formatSharePrice(current, currency)} is {Math.abs(distance).toFixed(1)}% {relation} your {formatSharePrice(level, currency)} level · {asOf}</p>
  </div>;
}

export interface PricePoint { date: string; value: number }
export function PriceLine({ points, currency, level }: { points: PricePoint[]; currency: string; level?: number }) {
  const valid = points.filter((point) => Number.isFinite(point.value));
  if (valid.length < 2) return <p className="text-sm text-ink-2">No price history available yet.</p>;
  const values = valid.map((point) => point.value);
  const lo = Math.min(...values);
  const hi = Math.max(...values);
  const watchLevel = level != null && Number.isFinite(level) && level > 0 ? level : null;
  const axisLow = watchLevel == null ? lo : Math.min(lo, watchLevel);
  const axisHigh = watchLevel == null ? hi : Math.max(hi, watchLevel);
  const pad = Math.max((axisHigh - axisLow) * 0.08, axisHigh * 0.01, 0.01);
  const min = axisLow - pad;
  const max = axisHigh + pad;
  const y = (value: number) => 92 - ((value - min) / (max - min)) * 76;
  // The prices down the side have the room the longest needs: at 13px a letter or a figure takes up to 8.
  const ticks = [max, (min + max) / 2, min].map((value) => ({ value, words: formatSharePrice(value, currency) }));
  const left = Math.max(42, ...ticks.map(({ words }) => words.length * 8 + 4));
  const x = (index: number) => left + (index / (valid.length - 1)) * (340 - left);
  const path = valid.map((point, index) => `${index ? 'L' : 'M'} ${x(index).toFixed(1)} ${y(point.value).toFixed(1)}`).join(' ');
  const first = valid[0]!;
  const last = valid[valid.length - 1]!;
  const move = ((last.value - first.value) / first.value) * 100;
  const levelLabel = watchLevel == null ? '' : `Watch level ${formatSharePrice(watchLevel, currency)}.`;
  return <div className="space-y-2">
    <svg viewBox="0 0 360 120" role="img" aria-label={`${move < 0 ? 'Down' : 'Up'} ${Math.abs(move).toFixed(1)}% from ${first.date} to ${last.date}; between ${formatSharePrice(lo, currency)} and ${formatSharePrice(hi, currency)}. Axis starts at ${formatSharePrice(min, currency)}, not zero.${levelLabel ? ` ${levelLabel}` : ''}`} className="w-full">
      {ticks.map(({ value, words }) => <g key={value}><text x="0" y={y(value) + 3} className="fill-ink-2 text-[13px]">{words}</text><line x1={left} x2="340" y1={y(value)} y2={y(value)} className="stroke-line" /></g>)}
      {watchLevel != null && <line x1={left} x2="340" y1={y(watchLevel)} y2={y(watchLevel)} className="stroke-accent" strokeDasharray="4 3" />}
      <path d={path} fill="none" className={move < 0 ? 'stroke-negative' : 'stroke-positive'} strokeWidth="2" />
      <text x={left} y="114" className="fill-ink-2 text-[13px]">{first.date}</text><text x="286" y="114" className="fill-ink-2 text-[13px]">{last.date}</text>
    </svg>
    <p className="text-xs text-ink-2">{move < 0 ? 'Down' : 'Up'} {Math.abs(move).toFixed(1)}% over this period, between {formatSharePrice(lo, currency)} and {formatSharePrice(hi, currency)}. The price axis starts at {formatSharePrice(min, currency)}, not zero.</p>
    {levelLabel && <p className="text-xs font-semibold text-ink-2">{levelLabel} Shown as a dashed line.</p>}
    <details className="text-xs text-ink-2"><summary className="inline-flex min-h-11 cursor-pointer items-center text-blue-info">Show as table</summary><table className="w-full"><thead><tr><th className="text-left">Date</th><th className="text-right">Price ({currency})</th></tr></thead><tbody>{valid.map((point) => <tr key={point.date}><td>{point.date}</td><td className="text-right">{formatSharePrice(point.value, currency)}</td></tr>)}</tbody></table></details>
  </div>;
}

export interface ScorePart { label: string; value: number; points?: string; metric?: string; band?: string }
export function ScoreBar({ score, parts }: { score: number | null; parts: readonly ScorePart[] }) {
  if (score == null || !Number.isFinite(score)) return <p className="text-sm text-ink-2">No score available yet.</p>;
  const band = score >= 75 ? 'Strong setup' : score >= 60 ? 'Worth watching' : 'Below watch level';
  return <div className="space-y-2"><p className="text-sm font-semibold text-ink">{score.toFixed(0)}/100 · {band}</p><div className="relative h-3 rounded bg-line" role="img" aria-label={`Score ${score.toFixed(0)} of 100; watch mark 60 and strong mark 75`}><span className="absolute inset-y-0 left-0 rounded bg-blue-info" style={{ width: pct(score) }} /><span className="absolute inset-y-0 w-px bg-ink" style={{ left: '60%' }} /><span className="absolute inset-y-0 w-px bg-ink" style={{ left: '75%' }} /></div><p className="flex justify-between text-xs text-ink-2"><span>0</span><span>Watch 60</span><span>Strong 75</span><span>100</span></p><ul className="space-y-1">{parts.map((part) => <li key={part.label} className="grid grid-cols-[minmax(0,1fr)_4rem] gap-1 text-xs text-ink"><span>{part.label}</span><span className="text-right tabular-nums">{part.points ?? `${part.value.toFixed(0)}/100`}</span><span className="col-span-2 h-1.5 rounded bg-line"><span className="block h-full rounded bg-blue-info" style={{ width: pct(part.value) }} /></span>{(part.metric || part.band) && <p className="col-span-2 flex flex-wrap justify-between gap-x-2 text-ink-2"><span>{part.metric}</span><span>{part.band}</span></p>}</li>)}</ul></div>;
}

export interface WholePart { label: string; value: number }
export function PartOfWholeBar({ parts, currency }: { parts: readonly WholePart[]; currency: string }) {
  const valid = parts.filter((part) => Number.isFinite(part.value) && part.value > 0);
  const total = valid.reduce((sum, part) => sum + part.value, 0);
  if (!total) return <p className="text-sm text-ink-2">No priced allocation in {currency} yet.</p>;
  return <div className="space-y-2"><div role="img" aria-label={valid.map((part) => `${part.label} ${((part.value / total) * 100).toFixed(1)} percent`).join(', ')} className="flex h-4 overflow-hidden rounded bg-line">{valid.map((part, index) => <span key={part.label} style={{ width: pct((part.value / total) * 100), backgroundColor: `var(--lyra-${['blue', 'blue-deep', 'blue-info', 'ink-3', 'ink-dim'][index % 5]})` }} />)}</div><ul className="space-y-1">{valid.map((part) => <li key={part.label} className="flex justify-between gap-2 text-xs text-ink"><span>{part.label}</span><span className="tabular-nums">{((part.value / total) * 100).toFixed(1)}% · {formatCurrency(part.value, currency)}</span></li>)}</ul></div>;
}

export function ChangeList({ items }: { items: readonly { name: string; changePct: number | null; asOf: string }[] }) {
  if (!items.length) return <p className="text-sm text-ink-2">No changes to show yet.</p>;
  return <ul className="divide-y divide-line">{items.map((item) => <li key={item.name} className="flex min-h-11 items-center justify-between gap-3 text-sm"><span className="text-ink">{item.name}</span><span className="text-right"><FigureText figure={{ kind: 'percent', value: item.changePct }} missing="No move read" /><span className="ml-2 text-xs text-ink-2">{item.changePct == null ? '' : item.changePct < 0 ? 'down' : 'up'}</span><time className="block text-xs text-ink-3">{item.asOf}</time></span></li>)}</ul>;
}

export function DateRow({ date, event, names, source, sourceHref }: { date: string; event: string; names: string[]; source: string; sourceHref: string }) {
  return <div className="flex min-h-11 flex-wrap items-center gap-x-3 gap-y-1 border-b border-line py-2 text-sm"><time className="font-mono text-ink">{date}</time><span className="min-w-0 flex-1 text-ink">{event}</span><span className="text-ink-2">{names.length ? names.join(', ') : 'No names in your book'}</span><a href={sourceHref} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center text-blue-info underline-offset-2 hover:underline">{source}</a></div>;
}

export function EvidenceDrawer({ source, sourceHref, readAt, computation, children }: { source: string; sourceHref?: string; readAt: string; computation: string; children?: ReactNode }) {
  return <details className="rounded-cell border border-line p-2 text-sm text-ink-2"><summary className="inline-flex min-h-11 cursor-pointer items-center text-blue-info">Source and method</summary><div className="space-y-1 pt-2"><p>Source: {sourceHref ? <a href={sourceHref} target="_blank" rel="noopener noreferrer" className="underline">{source}</a> : source}</p><p>Read: <time>{readAt}</time></p><p>How computed: {computation}</p>{children}</div></details>;
}
