'use client';

import { useEffect, useState, type ReactNode } from 'react';
import { Action, HeadlineFigure, ListCard, Notice, PlainRow, SourceLine } from '@/components/ScreenKit';
import { PageHeader } from '@/components/ScreenKitForms';
import { Sentences } from '@/components/Sentences';
import type { AiOpsReport } from '@/lib/ai/metrics';
import type { PoolDay } from '@/lib/ai/pool-tally';
import type { RunScope } from '@/lib/ai/run-history';
import type { UsageReport } from '@/lib/ai/usage';
import { AiUsagePanel, usageSummary } from './AiUsagePanel';
import { OpenRow } from './OpenRow';

export type Breaker = { provider: string; open: boolean; failures: number };
export type ModelCard = { algorithm: string; oosAuc: number; oosBrier: number; baselineBrier: number; trainedAt: string; provenance: string };

export interface AiOpsData {
  report: AiOpsReport;
  scope: RunScope;
  truncated: boolean;
  historyDays: number;
  usage: UsageReport;
  pool: { shared: boolean; days: PoolDay[] } | null;
  breakers: Breaker[];
  examLines: string[];
  model: ModelCard;
}

type View = 'helpers' | 'refusals' | 'calls' | 'pool' | 'record' | 'exam' | 'providers' | 'model';
const VIEWS: readonly View[] = ['helpers', 'refusals', 'calls', 'pool', 'record', 'exam', 'providers', 'model'];
const TITLES: Record<View, string> = {
  helpers: 'By helper',
  refusals: 'Why it refused',
  calls: 'Every call by feature and model',
  pool: 'Free model pool',
  record: 'Call record',
  exam: 'Messaging exam',
  providers: 'Providers',
  model: 'Recovery model',
};

const pct = (v: number) => `${Math.round(v * 100)}%`;
const count = (v: number) => v.toLocaleString('en-AU');
const seconds = (ms: number) => `${(ms / 1000).toFixed(1)}s`;
const compact = (v: number) => new Intl.NumberFormat('en-AU', { notation: 'compact', maximumFractionDigits: 1 }).format(v).toLowerCase();
const runs = (n: number) => `${count(n)} ${n === 1 ? 'run' : 'runs'}`;

/** The sub-page a history entry names, if any. */
function viewIn(state: unknown): View | null {
  const asked = (state as { aiOpsView?: unknown } | null)?.aiOpsView;
  return VIEWS.includes(asked as View) ? (asked as View) : null;
}

/** A change of page starts at the top, as a new page would. A test DOM without scrolling skips it. */
function toTop() {
  if (typeof document !== 'undefined') document.documentElement.scrollTo?.({ top: 0, behavior: 'instant' });
}

/** What the page says when there are no runs to count, by where it looked: the line, and the one under it. */
function noRuns(scope: RunScope, days: number): [string, string] {
  if (scope === 'database') return [`No AI runs in the last ${days} days.`, 'Runs appear here once Ask, Explain or a briefing has been used.'];
  if (scope === 'unavailable') return ['No run data is available.', 'The usage table could not be read just now.'];
  return ['No run data is available.', 'With no service role configured, this page only sees runs handled by the server instance that drew it - it is not a count of AI activity.'];
}

/** Paused providers first, said in words, never only a quiet word in a table. */
function PausedNotice({ breakers }: { breakers: Breaker[] }) {
  const paused = breakers.filter((b) => b.open);
  if (paused.length === 0) return null;
  return (
    <Notice
      kind="trouble"
      headline={paused.length === 1 ? 'One provider is paused.' : `${paused.length} providers are paused.`}
      lines={[...paused.map((b) => `${b.provider} failed ${b.failures} times in a row.`), 'Lyra moves to the next model until it answers again.']}
      facts={['This server only · checked as the page opened']}
    />
  );
}

function providersSummary(breakers: Breaker[]): string {
  if (breakers.length === 0) return 'No calls yet on this server';
  const paused = breakers.filter((b) => b.open).length;
  const answering = breakers.length - paused;
  return paused ? `${paused} paused · ${answering} answering` : `All ${breakers.length} answering`;
}

function helpersSummary(report: AiOpsReport): string {
  const names = report.byAgent.map((a) => a.agent);
  if (names.length === 0) return 'No runs yet';
  return names.length <= 3 ? names.join(', ') : `${names.slice(0, 3).join(', ')} and ${names.length - 3} more`;
}

function poolSummary(pool: AiOpsData['pool']): string {
  if (pool === null) return 'Could not be read';
  const over = pool.days.filter((d) => d.over_daily_ceiling > 0).length;
  return `${pool.days.length} days · ${over} ${over === 1 ? 'day' : 'days'} over the ceiling`;
}

/** The figures: the headline, How the AI did, Speed and Cost. */
function Figures({ data }: { data: AiOpsData }) {
  const { report } = data;
  if (report.runs === 0) {
    const [line, second] = noRuns(data.scope, data.historyDays);
    return (
      <ListCard label="Runs">
        <PlainRow name={line} second={second} />
      </ListCard>
    );
  }
  const { rates, status, latency, cost } = report;
  return (
    <div className="space-y-3">
      <div className="terminal-panel rounded-panel px-4 py-3">
        <HeadlineFigure
          label="Answered"
          value={pct(rates.okRate)}
          lines={[{ figure: `${count(status.ok)} of ${count(report.runs)}`, words: 'runs' }]}
          note={report.since ? `Oldest run counted: ${report.since.slice(0, 10)}` : undefined}
        />
      </div>
      <ListCard title="How the AI did">
        <PlainRow name="Answered" value={pct(rates.okRate)} tone="up" second={`Gave an answer inside the rules · ${count(status.ok)} of ${count(report.runs)}`} />
        <PlainRow name="Refused" value={pct(rates.refusalRate)} second={`Asked for advice or a guess · ${runs(status.refused)}`} />
        <PlainRow name="Stopped by a guard" value={pct(rates.guardBlockRate)} second={`An answer broke a rule · ${runs(report.guardBlocks)}`} />
        <PlainRow name="Errors" value={pct(rates.errorRate)} tone={rates.errorRate > 0.1 ? 'down' : 'flat'} second={`The provider failed · ${runs(status.error)}`} />
      </ListCard>
      <ListCard title="Speed">
        {latency ? (
          <>
            <PlainRow name="Typical answer" value={seconds(latency.p50)} second="Half of answers were faster (p50)" />
            <PlainRow name="Slow answers" value={seconds(latency.p95)} second="1 in 20 was slower than this (p95)" />
            <PlainRow name="Slowest" value={seconds(latency.max)} />
          </>
        ) : (
          <PlainRow name="No timings recorded" />
        )}
      </ListCard>
      <ListCard title="Cost">
        <PlainRow
          name="Estimated cost"
          value={cost.totalUsd !== null ? `US$${cost.totalUsd.toFixed(cost.totalUsd < 1 ? 4 : 2)}` : 'n/a'}
          second={`At list prices on ${cost.asOf}`}
        />
        <PlainRow
          name="Per run"
          value={cost.avgUsdPerRun !== null ? `US$${cost.avgUsdPerRun.toFixed(5)}` : 'n/a'}
          second={`${count(cost.pricedRuns)} priced${cost.unpricedRuns > 0 ? ` · ${count(cost.unpricedRuns)} without a price, left out of the total, never guessed` : ''}`}
        />
        <PlainRow name="Tokens read and written" value={`${compact(cost.inputTokens)} in · ${compact(cost.outputTokens)} out`} second="As each provider reports them" />
      </ListCard>
    </div>
  );
}

/** One opened sub-page's content. */
function ViewBody({ view, data, record }: { view: View; data: AiOpsData; record: ReactNode }) {
  const { report } = data;
  switch (view) {
    case 'helpers':
      return report.byAgent.length === 0 ? (
        <ListCard label={TITLES.helpers}><PlainRow name="No runs yet." /></ListCard>
      ) : (
        <ListCard label={TITLES.helpers}>
          {report.byAgent.map((a) => (
            <PlainRow
              key={a.agent}
              name={a.agent}
              value={`${pct(a.okRate)} answered`}
              second={`${runs(a.runs)} · refused ${pct(a.refusalRate)}${a.p95 !== null ? ` · slow answers ${seconds(a.p95)}` : ''}`}
            />
          ))}
        </ListCard>
      );
    case 'refusals':
      return (
        <ListCard label={TITLES.refusals}>
          {report.topRefusalReasons.length === 0 ? (
            <PlainRow name="None recorded." />
          ) : (
            report.topRefusalReasons.map((r) => <PlainRow key={r.reason} name={r.reason} value={count(r.count)} />)
          )}
        </ListCard>
      );
    case 'calls':
      return <AiUsagePanel report={data.usage} />;
    case 'pool':
      return data.pool === null ? (
        <ListCard label={TITLES.pool}><PlainRow name="The counts could not be read just now." /></ListCard>
      ) : (
        <div className="space-y-2">
          <div className="terminal-panel overflow-x-auto rounded-panel px-4 py-2">
            <table className="w-full text-xs">
              <caption className="sr-only">Free model pool, last {data.pool.days.length} days</caption>
              <thead>
                <tr className="text-ink-3">
                  <th scope="col" className="py-1 text-left font-medium">Day</th>
                  <th scope="col" className="text-right font-medium">Answered</th>
                  <th scope="col" className="text-right font-medium">Could not</th>
                  <th scope="col" className="text-right font-medium">Over ceiling</th>
                  <th scope="col" className="text-right font-medium">House key</th>
                </tr>
              </thead>
              <tbody className="font-mono tabular-nums text-ink">
                {data.pool.days.map((d) => (
                  <tr key={d.date} className="border-t border-line">
                    <td className="py-2 text-left">{d.date}</td>
                    <td className="text-right">{d.answered}</td>
                    <td className={`text-right ${d.could_not_answer > 0 ? 'text-negative-soft' : ''}`}>{d.could_not_answer}</td>
                    <td className={`text-right ${d.over_daily_ceiling > 0 ? 'text-negative-soft' : ''}`}>{d.over_daily_ceiling}</td>
                    <td className="text-right">{d.house_fallback}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="text-xs text-ink-3">
            <Sentences
              plain
              headline="Days are Sydney days."
              lines={['House key: the pool could not answer, so the house key did (a paid call).', ...(data.pool.shared ? [] : ["No shared store: these are this server instance's counts only."])]}
            />
          </p>
        </div>
      );
    case 'record':
      return <>{record}</>;
    case 'exam':
      return (
        <ListCard label={TITLES.exam}>
          {data.examLines.map((line) => <PlainRow key={line} name={line} />)}
        </ListCard>
      );
    case 'providers':
      return (
        <ListCard label={TITLES.providers}>
          {data.breakers.length === 0 ? (
            <PlainRow name="No provider calls yet on this server." second="All are answering until one fails." />
          ) : (
            data.breakers.map((b) => (
              <PlainRow key={b.provider} name={b.provider} value={b.open ? 'Paused' : 'Answering'} tone={b.open ? 'down' : 'up'} second={`${b.failures} ${b.failures === 1 ? 'failure' : 'failures'} in a row`} />
            ))
          )}
        </ListCard>
      );
    case 'model':
      return (
        <div className="space-y-2">
          <ListCard label={TITLES.model}>
            <PlainRow name="Method" value={data.model.algorithm} />
            <PlainRow name="Tells which fallen shares recover" value={String(data.model.oosAuc)} second="Tested on made-up examples · 0.5 is a coin toss, 1 is perfect (AUC)" />
            <PlainRow name="Error score" value={String(data.model.oosBrier)} second={`Lower is better · a guess scores ${data.model.baselineBrier} (Brier)`} />
            <PlainRow name="Trained" value={data.model.trainedAt} />
          </ListCard>
          <p className="text-xs text-ink-3">{data.model.provenance}</p>
        </div>
      );
  }
}

const VIEW_SUB: Partial<Record<View, string>> = {
  calls: 'Sydney days',
  record: 'Your calls only',
  providers: 'This server only',
};

/**
 * AI Ops for the owner: the figures first, then one card of rows that each open a page at the same
 * address (history entries, so Back returns to the dashboard). From 1024px the figures stay in a
 * left column and the opened page shows on the right. Numbers only; nothing here changes a setting.
 */
export function AiOpsDashboard({ data, record }: { data: AiOpsData; record: ReactNode }) {
  const [view, setView] = useState<View | null>(null);
  useEffect(() => {
    // A reload opens on the dashboard, but the entry it reloaded may still name a sub-page: clear it
    // (keeping Next's own state), or Back from the next sub-page would land on the old one.
    const state = window.history.state as Record<string, unknown> | null;
    if (viewIn(state)) {
      const { aiOpsView: _stale, ...rest } = state ?? {};
      window.history.replaceState(rest, '', window.location.href);
    }
    const onPop = (event: PopStateEvent) => {
      setView(viewIn(event.state));
      toTop();
    };
    // A page restored from the back/forward cache shows the page its entry names.
    const onShow = (event: PageTransitionEvent) => {
      if (event.persisted) setView(viewIn(window.history.state));
    };
    window.addEventListener('popstate', onPop);
    window.addEventListener('pageshow', onShow);
    return () => {
      window.removeEventListener('popstate', onPop);
      window.removeEventListener('pageshow', onShow);
    };
  }, []);
  const openView = (next: View) => {
    setView(next);
    const state = window.history.state as Record<string, unknown> | null;
    window.history.pushState({ ...(state ?? {}), aiOpsView: next }, '', window.location.href);
    toTop();
  };
  const back = () => {
    if (viewIn(window.history.state)) window.history.back();
    else {
      setView(null);
      toTop();
    }
  };

  const { report } = data;
  const sub = report.runs === 0
    ? `Last ${data.historyDays} days`
    : `${data.truncated ? 'Newest ' : ''}${runs(report.runs)} ${data.scope === 'database' ? `in the last ${data.historyDays} days` : 'on this server'}`;

  return (
    <main className="mx-auto max-w-xl space-y-3 p-4 lg:max-w-6xl">
      <div className={view ? 'hidden lg:block' : undefined}>
        <PageHeader title="AI Ops" sub={sub} />
      </div>
      <div className={view ? 'hidden lg:block' : undefined}>
        <PausedNotice breakers={data.breakers} />
      </div>
      <div className="lg:grid lg:grid-cols-[400px_minmax(0,1fr)] lg:items-start lg:gap-6">
        <div className={view ? 'hidden lg:block' : undefined}>
          <Figures data={data} />
        </div>
        <div className="mt-3 space-y-3 lg:mt-0">
          {view ? (
            <>
              {/* The page's one h1: the view's own header on a phone, where the dashboard's is hidden; from
                  1024px the dashboard's stays beside it, so the view is a section with its own way back. */}
              <div className="lg:hidden">
                <PageHeader title={TITLES[view]} sub={VIEW_SUB[view]} onBack={back} />
              </div>
              <div className="hidden items-center justify-between gap-3 lg:flex">
                <div className="min-w-0">
                  <h2 className="text-title font-bold leading-tight tracking-[-0.01em] text-ink">{TITLES[view]}</h2>
                  {VIEW_SUB[view] ? <p className="text-sm text-ink-3">{VIEW_SUB[view]}</p> : null}
                </div>
                <Action quiet onClick={back}>Back to the dashboard</Action>
              </div>
              <ViewBody view={view} data={data} record={record} />
            </>
          ) : (
            <ListCard label="More about the AI">
              <OpenRow name={TITLES.helpers} second={helpersSummary(report)} onOpen={() => openView('helpers')} />
              <OpenRow name={TITLES.refusals} second={report.topRefusalReasons.length ? `${report.topRefusalReasons.length} ${report.topRefusalReasons.length === 1 ? 'reason' : 'reasons'}` : 'None recorded'} onOpen={() => openView('refusals')} />
              <OpenRow name={TITLES.calls} second={usageSummary(data.usage)} onOpen={() => openView('calls')} />
              <OpenRow name={TITLES.pool} second={poolSummary(data.pool)} onOpen={() => openView('pool')} />
              <OpenRow name={TITLES.record} second="Your calls only" onOpen={() => openView('record')} />
              <OpenRow name={TITLES.exam} second={data.examLines[0]} onOpen={() => openView('exam')} />
              <OpenRow name={TITLES.providers} second={providersSummary(data.breakers)} onOpen={() => openView('providers')} />
              <OpenRow name={TITLES.model} second="Tested on made-up examples, not real prices" onOpen={() => openView('model')} />
              <PlainRow name="Pilot gates" second="Where each number stands" href="/ai-ops/pilot-gates" chevron />
            </ListCard>
          )}
        </div>
      </div>
      <SourceLine words="Numbers only, for the owner only: no prompts, no answers, no readers." href="/transparency" />
    </main>
  );
}
