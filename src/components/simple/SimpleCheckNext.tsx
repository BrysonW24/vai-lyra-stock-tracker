'use client';

import { useEffect, useMemo, useState } from 'react';
import { ListChecks } from 'lucide-react';
import { TickerRow } from '@/components/ScreenKit';
import { SimpleSection } from '@/components/simple/SimpleSection';
import { loadOnboardingSummary } from '@/lib/onboarding-summary';
import { reportNextActions } from '@/lib/today';
import { computeNextBestActions, type NbaHolding, type NbaProfile, type NbaSignal, type NbaWatch, type NextAction } from '@/lib/next-best-actions';

/** Home shows this many. */
const SHOWN = 3;

/** One short fact for the row's right side. Each states what happened; none says what to do. */
function rowFact(action: NextAction): { value?: string; sub?: string; tone?: 'down' } {
  if (action.kind === 'review_position') {
    const pct = action.title.match(/down ([\d.]+)%/)?.[1];
    return pct ? { value: `-${pct}%`, sub: 'Against cost', tone: 'down' } : { value: 'Against cost' };
  }
  if (action.kind === 'approaching_target') {
    return { value: action.title.includes(' is at ') ? 'At your level' : 'Near your level' };
  }
  return {};
}

/**
 * "What to check next" on Home, as home-widgets-money.html draws it: the same deterministic ranking
 * as before (next-best-actions.ts), in the facts-only wording Today uses (reportNextActions), as
 * ticker rows that open the name. Only actions about a name are rows; the watchlist and paper-bot
 * prompts are not facts about one. Adding a name to the watchlist is on that name's page.
 */
export function SimpleCheckNext({ signals, portfolio, watchlist }: { signals: NbaSignal[]; portfolio: NbaHolding[]; watchlist: NbaWatch[] }) {
  const [profile, setProfile] = useState<NbaProfile | null>(null);
  useEffect(() => {
    const s = loadOnboardingSummary();
    if (s) setProfile({ experienceLevel: s.experienceLevel, riskComfort: s.riskComfort, watchlistCount: s.watchlistCount, portfolioCount: s.portfolioCount });
  }, []);
  const rows = useMemo(
    () => reportNextActions(computeNextBestActions({ signals, portfolio, watchlist, profile }, 5)).filter((a) => a.symbol && a.kind !== 'add_watchlist'),
    [signals, portfolio, watchlist, profile],
  );
  const scores = new Map(signals.map((s) => [s.symbol, s]));

  const card = (sub: string | undefined, children?: React.ReactNode) => (
    <SimpleSection title="What to check next" icon={ListChecks} sub={sub} rows>
      {children}
    </SimpleSection>
  );
  if (rows.length === 0) return card('Nothing new');
  return card(undefined, (
    <ul>
      {rows.slice(0, SHOWN).map((action) => {
        const symbol = action.symbol as string;
        const signal = scores.get(symbol);
        const fact = rowFact(action);
        const scored = action.kind === 'watch_setup' && signal && Number.isFinite(signal.score);
        return (
          <TickerRow
            key={action.id}
            symbol={symbol}
            company={signal?.companyName || undefined}
            score={scored ? signal.score : undefined}
            word={Boolean(scored)}
            value={scored ? undefined : fact.value}
            sub={fact.sub}
            tone={fact.tone ?? 'flat'}
            href={`/tickers/${symbol}`}
            prefetch={false}
          />
        );
      })}
    </ul>
  ));
}
