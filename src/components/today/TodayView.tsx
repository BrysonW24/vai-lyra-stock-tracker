'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { ChevronRight } from 'lucide-react';
import { GoalCockpit } from '@/components/GoalCockpit';
import { NextBestActions } from '@/components/NextBestActions';
import type { CalendarEvent } from '@/lib/calendar';
import { computeGoalProgress } from '@/lib/goal';
import { buildLocalPortfolioHoldings, buildLocalWatchlistRows } from '@/lib/local-dashboard';
import { loadLocalHoldings, PORTFOLIO_CHANGED_EVENT, type LocalHolding } from '@/lib/local-portfolio';
import { loadLocalWatchlist, WATCHLIST_CHANGED_EVENT, type LocalWatchItem } from '@/lib/local-watchlist';
import { loadOnboardingSummary, type OnboardingSummary } from '@/lib/onboarding-summary';
import { computePortfolioActions } from '@/lib/portfolio-actions';
import { bookTotals } from '@/lib/portfolio-totals';
import { buildTodayLines, reportPortfolioActions } from '@/lib/today';
import { useSoloQuotes } from '@/lib/use-solo-quotes';
import type { DashboardData } from '@/types/scanner';

export interface TodayProfile {
  baseCurrency: string;
  cash: number;
  monthlyContribution: number | null;
  targetAmount: number | null;
  primaryGoal: string | null;
  riskComfort: string | null;
  maxPositionPct: number | null;
}

interface Props {
  data: DashboardData;
  profile: TodayProfile;
  events: CalendarEvent[];
  calendarSource: 'live' | 'sample';
  calendarUnavailable?: boolean;
  signedIn: boolean;
  /** Server render time, so the first paint and the client agree on "today". */
  nowIso: string;
}

interface LocalBook {
  holdings: LocalHolding[];
  watchlist: LocalWatchItem[];
  summary: OnboardingSummary | null;
}

export function TodayView({ data, profile, events, calendarSource, calendarUnavailable, signedIn, nowIso }: Props) {
  const solo = data.mode === 'solo';
  const [local, setLocal] = useState<LocalBook | null>(null);
  const quotes = useSoloQuotes(data.signals);

  useEffect(() => {
    if (!solo) return;
    const sync = () => setLocal({ holdings: loadLocalHoldings(), watchlist: loadLocalWatchlist(), summary: loadOnboardingSummary() });
    sync();
    window.addEventListener(PORTFOLIO_CHANGED_EVENT, sync);
    window.addEventListener(WATCHLIST_CHANGED_EVENT, sync);
    return () => {
      window.removeEventListener(PORTFOLIO_CHANGED_EVENT, sync);
      window.removeEventListener(WATCHLIST_CHANGED_EVENT, sync);
    };
  }, [solo]);

  const holdings = useMemo(
    () => (solo ? buildLocalPortfolioHoldings(local?.holdings ?? [], data.signals, quotes) : data.portfolio),
    [solo, local, data, quotes],
  );
  const watchlist = useMemo(
    () => (solo ? buildLocalWatchlistRows(local?.watchlist ?? [], data.signals, quotes) : data.watchlist),
    [solo, local, data, quotes],
  );
  const watchedSymbols = (solo ? (local?.watchlist ?? []) : data.watchlist).map((w) => w.symbol);

  // Solo's book is in the browser: draw nothing about it until it has been read.
  if (solo && !local) return <p className="terminal-panel rounded-panel p-3 text-[13px] text-ink-3">Reading your holdings from this device.</p>;

  const capital = local?.summary?.capital;
  const own: TodayProfile = solo
    ? {
        baseCurrency: capital?.baseCurrency ?? 'USD',
        cash: typeof capital?.cashAvailable === 'number' ? capital.cashAvailable : 0,
        monthlyContribution: capital?.monthlyContribution ?? null,
        targetAmount: null,
        primaryGoal: capital?.primaryOutcome ?? null,
        riskComfort: local?.summary?.riskComfort ?? null,
        maxPositionPct: capital?.maxPositionSizePct ?? null,
      }
    : profile;

  const lines = buildTodayLines({
    mode: data.mode,
    unavailable: data.unavailable,
    holdings,
    watchlist,
    watchedSymbols,
    signals: data.signals,
    events,
    calendarSource,
    calendarUnavailable,
    baseCurrency: own.baseCurrency,
    cash: own.cash,
    riskComfort: own.riskComfort,
    maxPositionPct: own.maxPositionPct,
    now: new Date(nowIso),
  });

  const book = bookTotals(holdings, own.baseCurrency, own.cash);
  const inBase = book.currency === own.baseCurrency;
  const equity = book.value + own.cash;
  const goal = computeGoalProgress({
    equity,
    investedBasis: book.cost,
    cashAvailable: own.cash,
    monthlyContribution: inBase ? own.monthlyContribution : null,
    targetAmount: inBase ? own.targetAmount : null,
    primaryGoal: own.primaryGoal,
  });
  const actions = reportPortfolioActions(
    computePortfolioActions({
      holdings,
      cashAvailable: own.cash,
      equity,
      riskComfort: own.riskComfort,
      maxPositionPct: own.maxPositionPct,
      goalBehind: goal.pace === 'behind',
    }),
    holdings,
    own.riskComfort,
    own.maxPositionPct,
  );

  return (
    <div className="mx-auto w-full max-w-3xl space-y-3 pb-28 xl:pb-6">
      <section className="terminal-panel glass-hero overflow-hidden rounded-panel">
        <div className="flex items-center gap-2 border-b border-line px-3 py-2">
          <h1 className="text-lg font-semibold text-ink">Today</h1>
          {data.mode === 'demo' && (
            <span className="rounded border border-accent-border/60 bg-accent-tint px-1.5 py-0.5 font-mono text-[11px] uppercase tracking-[0.1em] text-accent">
              Sample book
            </span>
          )}
        </div>
        <ul className="divide-y divide-line">
          {lines.map((line) => (
            <li key={line.id}>
              <Link href={line.href} className="flex min-h-[44px] items-start gap-2 px-3 py-2.5 transition hover:bg-line/30">
                <span className="min-w-0 flex-1">
                  <span className="block text-[11px] font-semibold uppercase tracking-[0.14em] text-ink-3">{line.label}</span>
                  <span className="mt-0.5 block text-[14px] leading-snug text-ink">{line.text}</span>
                  {line.more?.map((fact) => (
                    <span key={fact} className="mt-0.5 block text-[13px] leading-snug text-ink-title">
                      {fact}
                    </span>
                  ))}
                  {line.note && <span className="mt-1 block text-[11px] leading-snug text-ink-3">{line.note}</span>}
                </span>
                <ChevronRight size={14} className="mt-1 shrink-0 text-ink-3" />
              </Link>
            </li>
          ))}
        </ul>
      </section>

      {!data.unavailable && (
        <>
          <GoalCockpit
            report
            goal={goal}
            actions={actions}
            baseCurrency={book.currency}
            totalsNote={book.note}
            currentTarget={own.targetAmount}
            canSetTarget={signedIn}
            isEmptyState={holdings.length === 0 && own.cash <= 0}
          />
          <NextBestActions report signals={data.signals} portfolio={holdings} watchlist={watchlist} />
        </>
      )}
    </div>
  );
}
