import { Fragment } from 'react';
import { formatCompactCurrency, formatCurrency, formatNumber, formatSignedPercent, relativeTime } from '@/lib/format';

/**
 * Typed figures (phone standard sections 6 and 3b). The pieces format the number themselves, through
 * the shared formatters, so a caller cannot hand-build "$0.00" or forget the sign. A figure is never
 * truncated: it steps down one type size when long, then wraps after a comma. A missing value reads
 * as a dash plus the caller's reason. A raw node is possible only through a separately named escape
 * hatch (`rawValue` / `rawTrailing`).
 */
export type Figure =
  | { kind: 'currency'; value: number | null; currency: string; /** Tight tiles only; USD. The full figure stays the accessible name. */ compact?: boolean; /** A change, not a balance: explicit + or - and an up/down mark. */ change?: boolean }
  | { kind: 'percent'; value: number | null; digits?: number }
  | { kind: 'count'; value: number | null; unit?: string }
  | { kind: 'date'; value: string | null };

export type Direction = 'up' | 'down' | null;
export interface Formatted {
  text: string;
  /** The full figure when `text` is the compact form. */
  full: string | null;
  direction: Direction;
  missing: boolean;
}

const WEEK_MS = 7 * 86_400_000;

function formatDate(iso: string): string {
  const at = new Date(iso);
  if (Number.isNaN(at.getTime())) return '-';
  if (Math.abs(Date.now() - at.getTime()) < WEEK_MS) return relativeTime(iso);
  const sameYear = at.getFullYear() === new Date().getFullYear();
  return at.toLocaleDateString('en-AU', { day: 'numeric', month: 'short', ...(sameYear ? {} : { year: 'numeric' }) });
}

function directionOf(value: number): Direction {
  if (value > 0) return 'up';
  if (value < 0) return 'down';
  return null;
}

export function formatFigure(figure: Figure): Formatted {
  const none: Formatted = { text: '-', full: null, direction: null, missing: true };
  switch (figure.kind) {
    case 'currency': {
      const v = figure.value;
      if (v == null || !Number.isFinite(v)) return none;
      const money = (n: number) => formatCurrency(n, figure.currency);
      if (figure.change) {
        const text = `${v >= 0 ? '+' : '-'}${money(Math.abs(v))}`;
        return { text, full: null, direction: directionOf(v), missing: false };
      }
      if (figure.compact && figure.currency === 'USD') {
        return { text: formatCompactCurrency(v), full: money(v), direction: null, missing: false };
      }
      return { text: money(v), full: null, direction: null, missing: false };
    }
    case 'percent': {
      const v = figure.value;
      if (v == null || !Number.isFinite(v)) return none;
      return { text: formatSignedPercent(v, figure.digits ?? 1), full: null, direction: directionOf(v), missing: false };
    }
    case 'count': {
      const v = figure.value;
      if (v == null || !Number.isFinite(v)) return none;
      return { text: `${formatNumber(v, 0)}${figure.unit ? ` ${figure.unit}` : ''}`, full: null, direction: null, missing: false };
    }
    case 'date': {
      if (figure.value == null) return none;
      const text = formatDate(figure.value);
      return text === '-' ? none : { text, full: null, direction: null, missing: false };
    }
  }
}

/** Type size steps down with length so a figure fits without losing a digit (never below 13px). */
function sizeClass(length: number, size: 'hero' | 'row'): string {
  if (size === 'hero') return length <= 9 ? 'text-xl' : length <= 12 ? 'text-base' : 'text-sm';
  return length <= 12 ? 'text-base' : 'text-sm';
}

export const TONE_CLASS = { neutral: 'text-ink', positive: 'text-positive', negative: 'text-negative', accent: 'text-accent' } as const;
export type Tone = keyof typeof TONE_CLASS;

/** A break opportunity after each comma, so a long figure wraps at a safe place. */
function withBreaks(text: string) {
  const parts = text.split(',');
  return parts.map((part, i) => (
    <Fragment key={i}>
      {part}
      {i < parts.length - 1 ? (
        <>
          ,<wbr />
        </>
      ) : null}
    </Fragment>
  ));
}

export function FigureText({ figure, missing, size = 'row', tone }: { figure: Figure; missing: string; size?: 'hero' | 'row'; tone?: Tone }) {
  const f = formatFigure(figure);
  if (f.missing) {
    return (
      <span data-figure="missing" className="font-mono text-base text-ink-3">
        -<span className="ml-1.5 font-sans text-xs text-ink-3">{missing}</span>
      </span>
    );
  }
  const colour = TONE_CLASS[tone ?? (f.direction === 'up' ? 'positive' : f.direction === 'down' ? 'negative' : 'neutral')];
  return (
    <span data-figure="value" title={f.full ?? undefined} className={`font-mono font-semibold tabular-nums ${sizeClass(f.text.length, size)} ${colour} [overflow-wrap:anywhere]`}>
      {f.direction && (
        <>
          <span aria-hidden>{f.direction === 'up' ? '▲' : '▼'} </span>
          <span className="sr-only">{f.direction === 'up' ? 'Up ' : 'Down '}</span>
        </>
      )}
      {f.full ? (
        <>
          <span aria-hidden>{f.text}</span>
          <span className="sr-only">{f.full}</span>
        </>
      ) : (
        withBreaks(f.text)
      )}
    </span>
  );
}

/** Skeleton block with enough contrast on the dark ground (ink-3 at 25% reads on both themes). */
/** Grey bars pulse twice and then hold still, and never move when motion is reduced (system-states.html, motion.html). */
export const PULSE_TWICE = 'motion-safe:animate-[pulse_2s_cubic-bezier(0.4,0,0.6,1)_2]';
export const SKELETON = `rounded bg-ink-3/25 ${PULSE_TWICE}`;
