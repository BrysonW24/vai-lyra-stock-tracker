'use client';

import { DataMark } from '@/components/phone/DataLabel';

import { ArrowUpRight } from 'lucide-react';
import type { DeltaDirection, MacroSnapshot, MacroStance } from '@/lib/macro-context';
import { TapeNote } from '@/components/TapeNote';
import { TapePause, useTapePause } from '@/components/TapePause';

const STANCE_COLOR: Record<MacroStance, { text: string; dot: string }> = {
  easing: { text: 'text-blue-focus', dot: 'bg-blue-focus' },
  hold: { text: 'text-ink-2', dot: 'bg-ink-2' },
  tightening: { text: 'text-negative', dot: 'bg-negative' },
};

const DIR_GLYPH: Record<DeltaDirection, string> = { up: '▲', down: '▼', flat: '-' };

/**
 * Local macro context as a ticker-tape (same UX as the Intel marquee): the
 * country/stance badge sits fixed on the left while the rates, inflation and jobs
 * series stream behind it. Every indicator is tappable and opens its primary
 * source (RBA / ABS release). It moves at every width, with a pause button; under
 * reduced motion it is a still list instead.
 *
 * Macro deltas stay muted (not green/red): a rise in GDP and a rise in
 * unemployment both point "up" but mean opposite things - direction, not sentiment.
 */
/** The tape's name: the country's, in words, as Home's revision 3 names it. */
const tapeName = (code: string) => (code === 'AU' ? 'Australia' : `${code} Macro`);

export function MacroContextStrip({ data }: { data: MacroSnapshot }) {
  const name = tapeName(data.countryCode);
  const { paused, toggle } = useTapePause();
  const items = [
    {
      key: 'read',
      label: 'Read',
      value: '',
      change: '',
      // No editorial judgement hardcoded here: the strip states the stance and lets each
      // indicator carry its own note - "a supportive backdrop for risk" was an authored
      // opinion that would survive any data change (2026-08-11 audit).
      implication: `${data.stanceLabel}. Each indicator carries its own read below.`,
    },
    ...data.indicators.map((indicator) => ({
      key: indicator.label,
      label: indicator.label,
      value: indicator.value,
      change: indicator.change ? `${indicator.direction ? `${DIR_GLYPH[indicator.direction]} ` : ''}${indicator.change}` : '',
      href: indicator.sourceUrl,
      source: indicator.source,
      implication: indicator.implication,
      // A seeded figure says so on itself, so a mixed strip never reads as all live.
      sample: data.isDemo && !(data.liveOverlay ?? []).includes(indicator.label),
    })),
    {
      key: 'chart-pack',
      label: data.chartPackLabel,
      value: '',
      change: '',
      href: data.chartPackUrl,
      source: 'RBA',
    },
  ] as { key: string; label: string; value: string; change: string; href?: string; source?: string; implication?: string; sample?: boolean }[];

  if (data.indicators.length === 0) {
    return <TapeNote label={name} text="Economy figures unavailable just now." />;
  }

  return (
    <div data-paused={paused || undefined} className="intel-marquee terminal-panel glass-hero relative flex items-center overflow-hidden rounded-panel">
      {/* Fixed feed title - same treatment as the Intel tape. Dot stays stance-coloured. */}
      <div className="z-20 flex shrink-0 items-center gap-1.5 border-r border-line bg-chrome px-3 py-1.5">
        <span className={`h-1.5 w-1.5 animate-pulse rounded-full ${STANCE_COLOR[data.stance].dot}`} />
        <span className="font-mono text-xs font-semibold uppercase tracking-[0.16em] text-pending">{name}</span>
        {/* Honesty chip. This strip was the ONLY sample surface in the app with no badge -
            a frozen cash rate read as live. 'Partly live' once the hourly snapshot overlays
            AUD/USD + ASX 200 (getMacroContextLive); fully seeded rows stay 'Sample'. */}
        {data.isDemo && !data.liveOverlay?.length && (
          <span title={`Seeded reference values as of ${data.asOf} - live RBA/ABS wiring lands next.`}>
            <DataMark kind="sample" />
          </span>
        )}
      </div>

      {/* Audit V5B-028: every figure can be read. Under reduced motion the figures stand still, each
          once; otherwise the tape moves and the pause button holds it. */}
      <ul className="hidden min-w-0 flex-1 flex-wrap items-center motion-reduce:flex" aria-label={`${name} figures`}>
        {items.map((item) => (
          <li key={item.key} className="inline-flex items-baseline gap-1.5 border-r border-line px-3 py-1.5 font-mono">
            <span className="text-xs uppercase tracking-[0.12em] text-ink-3">{item.label}</span>
            {item.value && <span className="text-xs font-semibold text-ink-title">{item.value}</span>}
            {item.sample && <DataMark kind="sample" />}
            {item.change && <span className="text-xs text-ink-3">{item.change}</span>}
            {item.implication && <span className="text-xs text-ink-2">- {item.implication}</span>}
            {item.href && (
              <a href={item.href} target="_blank" rel="noopener noreferrer" className="inline-flex h-11 w-11 items-center justify-center self-center text-ink-3 hover:text-ink-title" aria-label={`Open the ${item.label} source`}>
                <ArrowUpRight size={12} aria-hidden="true" />
              </a>
            )}
          </li>
        ))}
      </ul>

      {/* Scrolling track (items duplicated for a seamless loop) */}
      <div className="relative min-w-0 flex-1 overflow-hidden motion-reduce:hidden">
        <div className="macro-track flex w-max items-center">
          {[...items, ...items].map((item, i) =>
            item.href ? (
              <a
                key={`${item.key}-${i}`}
                href={item.href}
                aria-hidden={i >= items.length || undefined}
                tabIndex={i >= items.length ? -1 : undefined}
                target="_blank"
                rel="noopener noreferrer"
                title={item.source ? `Open ${item.source} source` : 'Open source'}
                className="inline-flex min-h-11 shrink-0 items-center gap-1.5 border-r border-line px-4 font-mono transition hover:bg-line/30"
              >
                <span className="text-xs uppercase tracking-[0.14em] text-ink-3">{item.label}</span>
                {item.value && <span className="text-xs font-semibold text-ink-title">{item.value}</span>}
                {item.sample && <DataMark kind="sample" />}
                {item.change && <span className="text-xs text-ink-3">{item.change}</span>}
                {item.implication && <span className="text-xs text-ink-dim">- {item.implication}</span>}
                {!item.value && !item.implication && <ArrowUpRight size={11} className="self-center text-ink-3" />}
              </a>
            ) : (
              <span
                key={`${item.key}-${i}`}
                aria-hidden={i >= items.length || undefined}
                className="inline-flex shrink-0 items-baseline gap-1.5 border-r border-line px-4 font-mono"
              >
                <span className="text-xs uppercase tracking-[0.14em] text-ink-3">{item.label}</span>
                {item.value && <span className="text-xs font-semibold text-ink-title">{item.value}</span>}
                {item.sample && <DataMark kind="sample" />}
                {item.change && <span className="text-xs text-ink-3">{item.change}</span>}
                {item.implication && <span className="text-xs text-ink-dim">- {item.implication}</span>}
              </span>
            ),
          )}
        </div>
        {/* Right edge fade */}
        <div className="pointer-events-none absolute inset-y-0 right-0 z-10 w-10 bg-gradient-to-l from-chrome to-transparent" />
      </div>
      <TapePause name={name} paused={paused} onToggle={toggle} />
    </div>
  );
}
