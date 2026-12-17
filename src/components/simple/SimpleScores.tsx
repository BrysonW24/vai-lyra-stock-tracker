'use client';

import { BarChart3 } from 'lucide-react';
import type { DashboardData } from '@/types/scanner';
import { Notice } from '@/components/ScreenKit';
import { DataLabel } from '@/components/phone/DataLabel';
import { SimpleSection } from '@/components/simple/SimpleSection';
import { derivePrimeSetups } from '@/lib/prime-setups';
import { isKnown } from '@/lib/score-words';
import { useRelativeTime } from '@/lib/use-relative-time';

/** A live run is stale once it is older than this many hours (the old counts strip used the same window). */
const STALE_AFTER_HOURS = 2;

/** How the names fall into bands. The edges are the engine's own thresholds, never typed here. */
export function scoreBands(data: DashboardData) {
  const { alert, watchlist } = data.thresholds;
  let strong = 0;
  let watch = 0;
  let below = 0;
  let unscored = 0;
  for (const signal of data.signals) {
    if (!isKnown(signal.score)) unscored += 1;
    else if (signal.score >= alert) strong += 1;
    else if (signal.score >= watchlist) watch += 1;
    else below += 1;
  }
  const closingIn = derivePrimeSetups(data.signals).closingInTotal;
  const atRisk = data.signals.filter((signal) => signal.status === 'invalidated' || signal.status === 'weakening').length;
  return { strong, watch, below, unscored, closingIn, atRisk, edges: { alert, watchlist } };
}

function Band({ label, edge, value }: { label: string; edge: string; value: number }) {
  return (
    <div className="flex min-h-11 items-center justify-between gap-3 border-b border-line py-1.5 last:border-b-0">
      <div className="min-w-0">
        <p className="text-sm font-semibold text-ink">{label}</p>
        <p className="text-xs text-ink-3">{edge}</p>
      </div>
      <p className="shrink-0 font-mono text-figure font-bold tabular-nums text-ink">{value}</p>
    </div>
  );
}

/**
 * "Scores at a glance" (home-widgets-extras.html): one card counting the scanned names by band. It replaced
 * three boards (the counts strip, the short list and the strongest table); the lists live on the radar.
 * A failed or stale scan is said in words with its time, and a read that failed shows no counts at all.
 */
export function SimpleScores({ data }: { data: DashboardData }) {
  const ago = useRelativeTime();
  const frame = (children: React.ReactNode, sub?: string, label?: React.ReactNode) => (
    <SimpleSection title="Scores at a glance" icon={BarChart3} group="research" href="/radar" linkLabel="Open radar" sub={sub} label={label}>
      {children}
    </SimpleSection>
  );
  if (data.unavailable) return frame(<Notice kind="trouble" headline="Scores are unavailable just now." />);
  if (data.signals.length === 0) return frame(<Notice headline="No scan yet today" />);

  const bands = scoreBands(data);
  const run = data.latestRun;
  const failed = run.status === 'failed' || run.status === 'skipped';
  const scanning = run.scanning === true;
  const noFinishedRun = scanning && run.status === 'running';
  const finished = run.finishedAt ? new Date(run.finishedAt).getTime() : Number.NaN;
  const hoursAgo = Number.isFinite(finished) ? (Date.now() - finished) / 3_600_000 : Number.POSITIVE_INFINITY;
  const stale = data.generatedFrom !== 'demo' && (failed || hoursAgo > STALE_AFTER_HOURS);
  const scanned = Number.isFinite(run.tickersScanned) ? run.tickersScanned : data.signals.length;
  const names = `${scanned} ${scanned === 1 ? 'name' : 'names'}`;
  const when = ago(run.finishedAt);

  // Said in words, with the time. A failed or stale scan is never drawn as a healthy one.
  const health: string[] = scanning
    ? noFinishedRun
      ? ['The first scan is under way.']
      : ['A scan is running.', `The last one finished ${when}.`]
    : failed
      ? [`The last scan ${run.status === 'skipped' ? 'was skipped' : 'failed'} ${when}.`, 'These counts are from before it.']
      : stale
        ? [`The last scan finished ${when}.`, 'That is longer ago than expected.']
        : [`${names} scanned ${when}.`];

  const sample = data.signals.some((signal) => signal.sample);
  return frame(
    <div>
      <Band label="Strong" edge={`${bands.edges.alert} and over`} value={bands.strong} />
      <Band label="Watch" edge={`${bands.edges.watchlist} to ${bands.edges.alert - 1}`} value={bands.watch} />
      <Band label="Below" edge={`Under ${bands.edges.watchlist}`} value={bands.below} />
      {bands.unscored > 0 && (
        <p className="py-1.5 text-xs text-ink-3" data-unscored>
          {bands.unscored} {bands.unscored === 1 ? 'name has' : 'names have'} no score yet, so {bands.unscored === 1 ? 'it is' : 'they are'} not in a band.
        </p>
      )}
      <p className="py-1.5 text-xs text-ink-3" data-closing>{`${bands.closingIn} closing in · ${bands.atRisk} at risk`}</p>
      <p className={`pb-1 text-xs ${stale || failed ? (failed ? 'text-negative' : 'text-accent') : 'text-ink-3'}`} data-scan-health>
        {health.map((line) => <span className="block" key={line}>{line}</span>)}
      </p>
    </div>,
    undefined,
    sample ? <DataLabel kind="sample" phrase="Some scores are examples, not today's" /> : undefined,
  );
}
