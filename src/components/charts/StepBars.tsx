import type { ReactNode } from 'react';
import { kitLabelClass } from '@/components/ScreenKit';
import { placeSteps, type StepRow } from '@/lib/steps';

/**
 * Bars that each begin where the last one stopped, joined by a thin line, down to a total (chart-waterfall-v3.html):
 * green adds, red takes away, ink is a total. Every row shares one set of columns, or the joins would not meet. The
 * figures say it all to a screen reader; the bars are left out for one.
 */
export function StepBars({ rows, label }: { rows: StepRow[]; label: string }) {
  if (rows.length === 0) return null;
  const { nought, bars } = placeSteps(rows);
  return (
    <ul aria-label={label} className="grid grid-cols-[minmax(72px,auto)_minmax(0,1fr)_minmax(64px,auto)] gap-x-[8px] gap-y-[4px] text-sub">
      {rows.map(({ name, value, text, total }, at) => {
        const { from, to } = bars[at]!;
        const [fill, tone] = total || value === 0 ? ['bg-ink', 'text-ink'] : value > 0 ? ['bg-positive', 'text-positive'] : ['bg-negative', 'text-negative-soft'];
        return (
          <li key={name} className="col-span-full grid min-h-[28px] grid-cols-subgrid items-center">
            <span className="max-w-[96px] truncate font-semibold text-ink" title={name}>{name}</span>
            <span aria-hidden data-track className="relative block h-[12px]">
              <span className="absolute bottom-[-6px] top-[-6px] w-px bg-line-strong" style={{ left: `${nought}%` }} />
              <span data-bar className={`absolute inset-y-0 min-w-[2px] rounded-[2px] ${fill}`} style={{ left: `${Math.min(from, to)}%`, width: `${Math.abs(to - from)}%` }} />
              {at < rows.length - 1 ? <span data-join className="absolute top-0 h-[32px] w-px bg-ink-3" style={{ left: `${to}%` }} /> : null}
            </span>
            <span className={`whitespace-nowrap text-right font-semibold tabular-nums ${tone}`}>{text}</span>
          </li>
        );
      })}
    </ul>
  );
}

const TONE = { up: 'text-positive', down: 'text-negative-soft', flat: 'text-ink' } as const;

/** The card around the steps: what the total is, its figure, then the steps. */
export function StepsCard({ label, figure, tone = 'flat', second, secondTone, notes = [], children }: { label: string; figure: string; tone?: keyof typeof TONE; second?: string; secondTone?: keyof typeof TONE; notes?: string[]; children?: ReactNode }) {
  return (
    <section aria-label={label} className="terminal-panel grid gap-[8px] rounded-panel p-[16px]">
      <div>
        <h2 className={kitLabelClass}>{label}</h2>
        <p className={`mt-[2px] break-words font-mono text-figure font-bold leading-[1.1] tracking-[-0.02em] tabular-nums ${TONE[tone]}`}>{figure}</p>
        {second ? <p className={`mt-[2px] text-body ${secondTone ? `font-mono font-semibold tabular-nums ${TONE[secondTone]}` : 'text-ink-2'}`}>{second}</p> : null}
        {notes.map((note) => <p key={note} className="mt-[2px] text-small text-ink-3">{note}</p>)}
      </div>
      {children}
    </section>
  );
}
