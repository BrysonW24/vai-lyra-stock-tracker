'use client';

import { LocalDay } from '@/components/LocalTime';
import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { ChevronRight } from 'lucide-react';
import { GoalCockpit } from '@/components/GoalCockpit';
import { NextBestActions } from '@/components/NextBestActions';
import { EvidenceDrawer, StateFrame } from '@/components/visual/SharedVisuals';
import type { CalendarEvent } from '@/lib/calendar';
import { computeGoalProgress } from '@/lib/goal';
import { buildLocalPortfolioHoldings, buildLocalWatchlistRows } from '@/lib/local-dashboard';
import { loadLocalHoldings, PORTFOLIO_CHANGED_EVENT, type LocalHolding } from '@/lib/local-portfolio';
import { loadLocalWatchlist, WATCHLIST_CHANGED_EVENT, type LocalWatchItem } from '@/lib/local-watchlist';
import { loadOnboardingSummary, type OnboardingSummary } from '@/lib/onboarding-summary';
import { computePortfolioActions } from '@/lib/portfolio-actions';
import { bookTotals } from '@/lib/portfolio-totals';
import { CurrencyNotSet } from '@/components/CurrencyNotSet';
import { buildTodayLines, reportPortfolioActions } from '@/lib/today';
import { useSoloQuotes } from '@/lib/use-solo-quotes';
import { useSplitHistory } from '@/lib/use-split-history';
import { soloCurrency } from '@/lib/solo-currency';
import type { DashboardData } from '@/types/scanner';

export interface TodayProfile {
  /** Null when the reader has saved no currency: none is assumed. */
  baseCurrency: string | null;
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
  const splitHistory = useSplitHistory(solo ? (local?.watchlist ?? []).filter((item) => item.targetBuyPrice).map((item) => item.symbol) : []);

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
    () => (solo ? buildLocalPortfolioHoldings(local?.holdings ?? [], data.signals, quotes, { awaitSplits: true }) : data.portfolio),
    [solo, local, data, quotes],
  );
  const watchlist = useMemo(
    () => (solo ? buildLocalWatchlistRows(local?.watchlist ?? [], data.signals, quotes, splitHistory) : data.watchlist),
    [solo, local, data, quotes, splitHistory],
  );
  const watchedSymbols = (solo ? (local?.watchlist ?? []) : data.watchlist).map((w) => w.symbol);

  // Solo's book is in the browser: draw nothing about it until it has been read.
  if (solo && !local) return <StateFrame title="Today" headingLevel={1} state={{ kind: 'loading' }} loadingMessage="Reading your holdings from this device.">{null}</StateFrame>;

  const capital = local?.summary?.capital;
  const own: TodayProfile = solo
    ? {
        baseCurrency: soloCurrency(local?.summary ?? null),
        cash: capital?.baseCurrency && typeof capital.cashAvailable === 'number' ? capital.cashAvailable : 0,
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
    quotes: solo ? quotes : undefined,
    events,
    calendarSource,
    calendarUnavailable,
    baseCurrency: own.baseCurrency,
    cash: own.cash,
    fx: data.fx ?? null,
    riskComfort: own.riskComfort,
    maxPositionPct: own.maxPositionPct,
    now: new Date(nowIso),
  });

  const book = bookTotals(holdings, own.baseCurrency, own.cash, data.fx ?? null);
  const inBase = book.currency === own.baseCurrency;
  const equity = book.value + own.cash;
  const goal = computeGoalProgress({
    equity,
    investedBasis: book.cost,
    currency: book.currency,
    cashAvailable: own.cash,
    monthlyContribution: inBase ? own.monthlyContribution : null,
    targetAmount: inBase ? own.targetAmount : null,
    primaryGoal: own.primaryGoal,
  });
  const mine = new Set([...holdings.map((holding) => holding.symbol), ...watchedSymbols]);
  const readAt = data.signals.filter((signal) => mine.has(signal.symbol)).map((signal) => signal.lastUpdated).sort().at(-1) ?? 'No scored price read for your names';

  const actions = reportPortfolioActions(
    computePortfolioActions({
      holdings,
      cashAvailable: own.cash,
      equity,
      riskComfort: own.riskComfort,
      maxPositionPct: own.maxPositionPct,
      goalBehind: goal.pace === 'behind' && signedIn,
    }),
    holdings,
    own.riskComfort,
    own.maxPositionPct,
  );

  return (
    <div className="mx-auto w-full max-w-3xl space-y-3 pb-28 xl:pb-6">
      <StateFrame
        title="Today"
        headingLevel={1}
        state={
          data.unavailable
            ? { kind: 'unavailable', message: 'Market data could not be read just now, so Today shows no figures rather than old ones.' }
            : data.mode === 'demo' ? { kind: 'sample' } : { kind: 'ready' }
        }
        className="rounded-panel overflow-hidden p-0"
        headerClassName="border-b border-line px-4 py-3"
      >
        <p className="px-4 pt-3 text-sub font-medium text-ink-3"><LocalDay iso={nowIso} /></p>
        <ul className="divide-y divide-line">
          {lines.map((line) => (
            <li key={line.id}>
              <Link href={line.href} className="flex min-h-[44px] items-center gap-3 px-4 py-3 transition hover:bg-line/30">
                <span className="min-w-0 flex-1">
                  <span className="block text-xs font-semibold text-blue-info">{line.label}</span>
                  <span className="mt-1 block text-body font-medium leading-snug text-ink">{line.text}</span>
                  {line.more?.map((fact) => (
                    <span key={fact} className="mt-0.5 block text-[13px] leading-snug text-ink-title">
                      {fact}
                    </span>
                  ))}
                  {line.note && <span className="mt-1 block text-xs leading-snug text-ink-3">{line.note}</span>}
                </span>
                <ChevronRight aria-hidden size={18} className="mt-1 shrink-0 text-ink-3" />
              </Link>
            </li>
          ))}
        </ul>
      </StateFrame>
      {(solo || signedIn) && own.baseCurrency === null && <CurrencyNotSet holdings={holdings} />}
      <EvidenceDrawer
        source={data.mode === 'demo' ? 'Example market data and sample book' : solo ? 'Your device book and Lyra market snapshots' : 'Your saved book and Lyra market snapshots'}
        readAt={readAt}
        computation="Deterministic book totals, price moves, calendar events and your saved levels. No model-generated figure."
      />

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
            noTarget={solo ? 'solo' : signedIn ? undefined : 'signed-out'}
            isEmptyState={holdings.length === 0 && own.cash <= 0}
            noHoldings={holdings.length === 0}
          />
          <NextBestActions report signals={data.signals} portfolio={holdings} watchlist={watchlist} riskComfort={own.riskComfort} />
        </>
      )}
    </div>
  );
}
