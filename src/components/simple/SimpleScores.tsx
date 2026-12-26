'use client';

import Link from 'next/link';
import { BarChart3, ChevronRight } from 'lucide-react';
import type { DashboardData } from '@/types/scanner';
import { Notice } from '@/components/ScreenKit';
import { DataLabel } from '@/components/phone/DataLabel';
import { SimpleSection } from '@/components/simple/SimpleSection';
import { derivePrimeSetups } from '@/lib/prime-setups';
import { scoreBandEdge, scoreBandOf, type ScoreBand } from '@/lib/score-bands';
import { scanFreshness } from '@/lib/scan-freshness';
import { scoreDayWords } from '@/lib/mark-price';
import { PILOT_OPENING } from '@/lib/pilot';
import { useRelativeTime } from '@/lib/use-relative-time';

/** How the names fall into bands. The edges are the engine's own thresholds, never typed here. */
export function scoreBands(data: DashboardData) {
  const { alert, watchlist } = data.thresholds;
  const counts: Record<ScoreBand, number> = { strong: 0, watch: 0, below: 0 };
  let unscored = 0;
  for (const signal of data.signals) {
    // The same rule the radar's band filter uses (lib/score-bands.ts), so a count opens a list of that length.
    const band = scoreBandOf(signal.score, { alert, watchlist });
    if (band) counts[band] += 1;
    else unscored += 1;
  }
  const { strong, watch, below } = counts;
  const closingIn = derivePrimeSetups(data.signals).closingInTotal;
  const atRisk = data.signals.filter((signal) => signal.status === 'invalidated' || signal.status === 'weakening').length;
  return { strong, watch, below, unscored, closingIn, atRisk, edges: { alert, watchlist } };
}

/** A band row opens the radar showing only that band's names (home-widgets-extras.html). */
function Band({ band, label, edge, value }: { band: ScoreBand; label: string; edge: string; value: number }) {
  return (
    <Link
      href={`/radar?band=${band}`}
      prefetch={false}
      aria-label={`${label}, ${edge}: ${value} ${value === 1 ? 'name' : 'names'}. Open them on the radar`}
      className="flex min-h-11 items-center justify-between gap-3 border-b border-line py-1.5 transition last:border-b-0 hover:bg-panel"
    >
      <div className="min-w-0">
        <p className="text-sm font-semibold text-ink">{label}</p>
        <p className="text-xs text-ink-3">{edge}</p>
      </div>
      <span className="flex shrink-0 items-center gap-1">
        <span className="font-mono text-figure font-bold tabular-nums text-ink">{value}</span>
        <ChevronRight size={14} aria-hidden className="text-ink-3" />
      </span>
    </Link>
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
  // The one freshness rule (lib/scan-freshness.ts), the same as the shell's Live / Stale badge.
  const stale = data.generatedFrom !== 'demo' && (failed || scanFreshness(run.finishedAt).stale);
  const scanned = Number.isFinite(run.tickersScanned) ? run.tickersScanned : data.signals.length;
  const names = `${scanned} ${scanned === 1 ? 'name' : 'names'}`;
  const when = ago(run.finishedAt);
  // The scores are worked out from the latest daily prices, so they can be newer than the scan that failed.
  const scoredTo = scoreDayWords(data.signals);

  // Said in words, with the time. A failed or stale scan is never drawn as a healthy one.
  const health: string[] = scanning
    ? noFinishedRun
      ? ['The first scan is under way.']
      : ['A scan is running.', `The last one finished ${when}.`]
    : failed
      ? [`The last scan ${run.status === 'skipped' ? 'was skipped' : 'failed'} ${when}.`, scoredTo ? `${scoredTo}.` : 'These counts are from before it.']
      : stale
        ? [`The last scan finished ${when}.`, 'That is longer ago than expected.']
        : [`${names} scanned ${when}.`];

  const sample = data.signals.some((signal) => signal.sample);
  return frame(
    <div>
      <Band band="strong" label="Strong" edge={scoreBandEdge('strong', bands.edges)} value={bands.strong} />
      <Band band="watch" label="Watch" edge={scoreBandEdge('watch', bands.edges)} value={bands.watch} />
      <Band band="below" label="Below" edge={scoreBandEdge('below', bands.edges)} value={bands.below} />
      {bands.unscored > 0 && (
        <p className="py-1.5 text-xs text-ink-3" data-unscored>
          {bands.unscored} {bands.unscored === 1 ? 'name has' : 'names have'} no score yet, so {bands.unscored === 1 ? 'it is' : 'they are'} not in a band.
        </p>
      )}
      <p className="py-1.5 text-xs text-ink-3" data-closing>{`${bands.closingIn} closing in · ${bands.atRisk} at risk`}</p>
      <p className="pb-1 text-xs text-ink-3" data-pilot>{PILOT_OPENING}</p>
      <p className={`pb-1 text-xs ${stale || failed ? (failed ? 'text-negative' : 'text-accent') : 'text-ink-3'}`} data-scan-health>
        {health.map((line) => <span className="block" key={line}>{line}</span>)}
      </p>
    </div>,
    undefined,
    sample ? <DataLabel kind="sample" phrase="Some scores are examples, not today's" /> : undefined,
  );
}
