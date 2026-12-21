'use client';

import Link from 'next/link';
import { IndicatorChart } from '@/components/economy/IndicatorCharts';
import { amount, available, labelOf, when } from '@/components/economy/figure-words';
import type { EconomyIndicator } from '@/lib/economy/types';

const MORE = ['gdpPerCapita', 'unemployment', 'cpi', 'cashRate'];

/**
 * The Economy tab on Production and Solo: one chart leads, drawn from the stored ABS series (growth
 * over the year), with its own range switch; the other economy charts follow as rows that open the
 * Economy page. Every line is a stored series: nothing here is an example. Renders nothing when the
 * lead series could not be read, so the tab falls back to saying where the figures are.
 */
export function hasEconomyCharts(indicators: EconomyIndicator[] | undefined): indicators is EconomyIndicator[] {
  return Boolean(indicators?.some((i) => i.id === 'gdp' && available(i)));
}

export function EconomyCharts({ indicators }: { indicators: EconomyIndicator[] }) {
  const lead = indicators.find((i) => i.id === 'gdp');
  if (!lead || !available(lead)) return null;
  const rows = MORE.map((id) => indicators.find((i) => i.id === id)).filter(available);
  return (
    <div className="space-y-3" data-testid="economy-charts">
      <section className="terminal-panel space-y-2 rounded-panel p-3">
        <p className="text-xs font-semibold uppercase tracking-[0.16em] text-ink-3">Growth over the year</p>
        <p className="text-2xl font-semibold tabular-nums text-ink-title">{amount(lead)}</p>
        <p className="text-sub text-ink-3">{when(lead)}</p>
        <IndicatorChart indicator={lead} />
      </section>

      {rows.length > 0 && (
        <section className="terminal-panel rounded-panel p-3">
          <p className="mb-1 text-xs font-semibold uppercase tracking-[0.16em] text-ink-3">More economy charts</p>
          <ul className="divide-y divide-line">
            {rows.map((i) => (
              <li key={i.id}>
                <Link href="/economy" className="flex min-h-11 items-center justify-between gap-3 py-2">
                  <span className="min-w-0">
                    <span className="block truncate text-body font-semibold text-ink">{labelOf(i)}</span>
                    <span className="block text-xs text-ink-3">{when(i)}</span>
                  </span>
                  <span className="flex shrink-0 items-center gap-3">
                    <span className="w-16"><IndicatorChart indicator={i} tiny /></span>
                    <span className="font-mono text-sub tabular-nums text-ink">{amount(i)}</span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      <p className="text-xs text-ink-3">
        Figures: ABS and RBA, as stored ·{' '}
        {/* The same tap as ChartsTabs' Economy links: 15px of padding on an inline box makes it about 44px
            tall without moving the line, at every width and with a mouse or touch. */}
        <Link href="/economy" className="inline py-[15px] font-semibold text-accent underline underline-offset-2 [box-decoration-break:clone]">
          Open the Economy page
        </Link>
      </p>
    </div>
  );
}
