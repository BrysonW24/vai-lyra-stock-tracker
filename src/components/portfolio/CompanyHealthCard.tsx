'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { ChevronRight } from 'lucide-react';
import { LogoTile } from '@/components/LogoTile';
import { Action, ListCard } from '@/components/ScreenKit';
import { CheckDots } from '@/components/ScreenKitCharts';
import type { HealthBySymbol, HoldingHealth } from '@/lib/sec/holding-health';

/** Rows shown before the rest are asked for. */
const SHOWN = 5;
/** The route's limit for one request. */
const BATCH = 30;

async function read(symbols: string[]): Promise<HealthBySymbol | null> {
  const parts = await Promise.all(
    Array.from({ length: Math.ceil(symbols.length / BATCH) }, async (_, i) => {
      const response = await fetch('/api/holdings/health', {
        method: 'POST',
        credentials: 'omit',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ symbols: symbols.slice(i * BATCH, (i + 1) * BATCH) }),
      });
      return response.ok ? ((await response.json()) as { health?: HealthBySymbol }).health ?? null : null;
    }),
  ).catch(() => [null]);
  return parts.every(Boolean) ? (Object.assign({}, ...parts) as HealthBySymbol) : null;
}

/**
 * Company health (portfolio-v3.html, frame 1f): a row a holding, with a dot a check. Only ticker symbols leave the
 * device, in the body of the request. Every row is there from the start, so nothing moves when the answer comes.
 */
export function CompanyHealthCard({ holdings, hrefOf }: { holdings: ReadonlyArray<{ symbol: string; retired?: boolean }>; hrefOf: (symbol: string) => string }) {
  const key = [...new Set(holdings.filter((holding) => !holding.retired).map((holding) => holding.symbol))].join(',');
  const [health, setHealth] = useState<HealthBySymbol | null | 'reading'>('reading');
  const [all, setAll] = useState(false);
  useEffect(() => {
    if (!key) return;
    let here = true;
    setHealth('reading');
    void read(key.split(',')).then((next) => here && setHealth(next));
    return () => {
      here = false;
    };
  }, [key]);
  if (!key) return null;
  const symbols = key.split(',');
  return (
    <ListCard
      title="Company health"
      foot={['A hollow dot is a check that did not pass.', 'Checks: Lyra, on yearly accounts filed with the SEC.']}
      actions={symbols.length > SHOWN ? <Action quiet wide onClick={() => setAll(!all)}>{all ? 'Show fewer' : `Show all ${symbols.length}`}</Action> : undefined}
    >
      {(all ? symbols : symbols.slice(0, SHOWN)).map((symbol) => {
        const row: HoldingHealth = health === 'reading' ? { words: 'Reading its checks' } : health?.[symbol] ?? { words: 'Not read just now' };
        return (
          <li key={symbol} className="border-b border-line last:border-b-0">
            <Link href={hrefOf(symbol)} prefetch={false} className="flex min-h-[60px] items-center gap-[12px] py-[8px] transition hover:bg-panel">
              <LogoTile symbol={symbol} />
              {/* On the narrowest phones the dots share the symbol's line, so the words keep the row's width. */}
              <span className="grid min-w-0 flex-1 grid-cols-[minmax(0,1fr)_auto] items-center gap-x-[12px]">
                <span className="break-words text-body font-semibold text-ink">{symbol}</span>
                <span className="min-[360px]:row-span-2">
                  {row.passed !== undefined && row.known !== undefined ? <CheckDots quiet passed={row.passed} total={row.known} /> : null}
                </span>
                {/* Two lines are kept from the start: the year comes with the answer. */}
                <span className="col-span-2 min-h-[2lh] text-xs text-ink-3 min-[360px]:col-span-1">
                  <span className="block">{row.words}</span>
                  {row.year ? <span className="block">{row.year}</span> : null}
                </span>
              </span>
              <ChevronRight aria-hidden size={18} className="shrink-0 text-ink-3" />
            </Link>
          </li>
        );
      })}
    </ListCard>
  );
}
