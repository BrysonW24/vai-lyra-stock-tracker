'use client';

import { Action, HeadlineFigure, SourceLine } from '@/components/ScreenKit';
import { OpeningRow } from '@/components/ScreenKitForms';
import { DataMark } from '@/components/phone/DataLabel';
import { useEffect, useState } from 'react';
import {
  type TrackRecord,
  type HorizonStat,
  formatPct,
  dateWithAge,
  daysSince,
  MIN_SAMPLE_FOR_CONFIDENCE,
  WIN_THRESHOLD_PCT,
} from '@/lib/track-record';
import { ShareButton } from '@/components/native/ShareButton';

interface TrackRecordResponse extends TrackRecord {
  ok: boolean;
  demo?: boolean;
  window: { from: string; to: string } | null;
}

const STATUS_LABEL: Record<string, string> = {
  strong_setup: 'Strong setup',
  watchlist_setup: 'Watchlist setup',
};

/** A count with thousands separators: 12688 reads as 12,688. */
export const withCommas = (n: number): string => n.toLocaleString('en-US');

/**
 * When the Strong tier's 20-day average is not above the Watchlist tier's, say so in plain words:
 * the word "Strong" is a score band, not a measured promise of better returns (row 433, V4-062).
 * Returns null when both are not measured or Strong does beat Watchlist.
 */
export function tierComparisonNote(groups: Array<{ signalStatus: string; horizons: HorizonStat[] }>): string | null {
  const avg = (status: string) => groups.find((g) => g.signalStatus === status)?.horizons.find((h) => h.horizon === '20d');
  const strong = avg('strong_setup');
  const watch = avg('watchlist_setup');
  // Two averages are compared only when each rests on enough results to read.
  if (!strong || !watch || strong.n < MIN_SAMPLE_FOR_CONFIDENCE || watch.n < MIN_SAMPLE_FOR_CONFIDENCE || strong.avgReturnPct === null || watch.avgReturnPct === null) return null;
  if (strong.avgReturnPct > watch.avgReturnPct) return null;
  return `So far the Strong tier has not done better than the Watchlist tier over 20 days (average ${formatPct(strong.avgReturnPct)} against ${formatPct(watch.avgReturnPct)}). Strong means a higher score, not a measured edge.`;
}

function statusLabel(status: string): string {
  return STATUS_LABEL[status] ?? status.replace(/_/g, ' ');
}

/** Colour a measured return by sign - green up, red down, muted at n/a. */
function returnColour(value: number | null): string {
  if (value === null) return 'text-ink-dim';
  if (value > 0) return 'text-positive';
  if (value < 0) return 'text-negative';
  return 'text-ink';
}

/**
 * One holding period as a row: how long, its win rate, and what the rate rests on (the days followed
 * and the setup count) with the average and middle return. No rate where no setup has got that far,
 * and none under the same minimum the group needs: two results must never read as 100%.
 */
function HorizonRow({ stat }: { stat: HorizonStat }) {
  const days = stat.horizon.replace('d', '');
  const plural = stat.horizon === '1d' ? '' : 's';
  const measured = stat.n > 0;
  const readable = stat.n >= MIN_SAMPLE_FOR_CONFIDENCE;
  return (
    <li className="flex min-h-11 flex-col justify-center border-b border-line py-1.5 last:border-b-0">
      <span className="flex items-baseline justify-between gap-3">
        <span className="text-sm font-semibold text-ink">
          {days} day{plural}
        </span>
        {/* The win rate stays neutral: tinting it by the sign of the average once painted a sub-50%
            rate green (2026-08-11 audit). The sign colour belongs on the average it measures. */}
        <span className={`shrink-0 font-mono text-sm tabular-nums ${readable ? 'text-ink' : 'text-ink-3'}`}>
          {!measured ? 'Not measured yet' : !readable ? 'Too few to read yet.' : stat.winRatePct === null ? 'n/a' : `${stat.winRatePct.toFixed(0)}%`}
        </span>
      </span>
      {measured ? (
        <span className="mt-0.5 block font-mono text-xs text-ink-3">
          <span data-testid="horizon-basis">
            after {days} trading day{plural}, {stat.n} setup{stat.n === 1 ? '' : 's'}
          </span>
          {readable ? (
            <>
              {' · '}avg <span className={returnColour(stat.avgReturnPct)}>{formatPct(stat.avgReturnPct)}</span> · med {formatPct(stat.medianReturnPct)}
            </>
          ) : null}
        </span>
      ) : (
        <span className="mt-0.5 block text-xs text-ink-3">No setup has been followed for {days} trading day{plural} yet.</span>
      )}
    </li>
  );
}

const STALE_RECORD_DAYS = 14;

export function TrackRecordView() {
  const [attempt, setAttempt] = useState(0);
  const [data, setData] = useState<TrackRecordResponse | null>(null);
  const strongMonth = data?.provenance === 'measured' && !data.demo
    ? data.groups.find((group) => group.signalStatus === 'strong_setup')?.horizons.find((row) => row.horizon === '20d')
    : undefined;
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading');

  useEffect(() => {
    let alive = true;
    fetch('/api/track-record')
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`track record ${r.status}`))))
      .then((json: TrackRecordResponse) => {
        if (!alive) return;
        // A reply with no groups is not a record: say so rather than read it as one.
        if (!json || !Array.isArray(json.groups)) throw new Error('track record unreadable');
        setData(json);
        setState('ready');
      })
      .catch(() => alive && setState('error'));
    return () => {
      alive = false;
    };
  }, [attempt]);

  const howItWorks = (
    <ul className="terminal-panel rounded-panel px-4">
      <OpeningRow name="How a result is counted" preview="Win, average and middle">
        <p>A signal counts as a win when the price closed more than {WIN_THRESHOLD_PCT}% above where it was signalled, Lyra&apos;s estimate for trading costs.</p>
        <p>Each holding period is counted in trading days from the signal&apos;s closing price.</p>
        <p>In each row, avg is the mean return and med the middle one.</p>
        <p>One stock can write several signals as its score is re-read, so the counts overlap and are not that many separate trades.</p>
        {data && data.signalTypes.length > 0 ? <p>Signal types counted: {data.signalTypes.map((t) => t.replace(/_/g, ' ')).join(', ')}.</p> : null}
        <p>A group or a holding period with under {MIN_SAMPLE_FOR_CONFIDENCE} results shows its count and no rate.</p>
      </OpeningRow>
    </ul>
  );

  return (
    <div className="space-y-3 pb-28 xl:pb-6">
      <header className="flex flex-wrap items-center gap-2">
        <h1 className="text-title font-bold leading-tight text-ink">How past signals did</h1>
        <ShareButton
          title="Lyra - measured signal track record"
          text="How Lyra's signals have actually resolved - real labelled outcomes, not a backtest."
          url="/track-record"
        />
      </header>

      {state === 'loading' && (
        <div role="status" className="terminal-panel rounded-panel p-4 text-sub text-ink-3">
          Measuring the record...
        </div>
      )}

      {state === 'error' && (
        <div role="status" className="terminal-panel space-y-3 rounded-panel p-4">
          <div>
            <p className="text-body font-semibold text-ink">Could not load the track record right now.</p>
            <p className="text-sub text-ink-2">Wait a moment and try again.</p>
          </div>
          <Action quiet wide onClick={() => { setState('loading'); setAttempt((value) => value + 1); }}>Try again</Action>
        </div>
      )}

      {state === 'ready' && data && (data.provenance === 'empty' || data.groups.length === 0) && (
        <>
          <div className="terminal-panel rounded-panel p-4">
            <p className="text-body font-semibold text-ink">Not measured yet.</p>
            <p className="mt-1 text-sub text-ink-2">Lyra shows a figure once enough signals have run their course.</p>
          </div>
          <SourceLine words={data.demo ? 'No outcome history is connected here.' : 'Lyra never shows a rate it has not measured.'} />
        </>
      )}

      {state === 'ready' && data && data.provenance === 'measured' && data.groups.length > 0 && (
        <>
          {data.window && daysSince(data.window.to) >= STALE_RECORD_DAYS && (
            <p className="rounded-cell border border-accent-border/60 bg-accent-tint/60 px-3 py-2 text-xs text-accent">
              The newest signal in this record is from {dateWithAge(data.window.to)}. It is not current.
            </p>
          )}

          {strongMonth && strongMonth.n >= MIN_SAMPLE_FOR_CONFIDENCE && strongMonth.winRatePct !== null && (
            <div role="group" aria-label="20-day performance" className="terminal-panel rounded-panel p-4">
              <HeadlineFigure label="Strong setups above estimated costs after 20 trading days"
                value={`${strongMonth.winRatePct.toFixed(0)}%`}
                note={`Based on ${withCommas(strongMonth.n)} measured signals.`} />
            </div>
          )}

          {/* How many signals the record holds and the dates they span. totalOutcomes counts every stored
              row, measured or not, so it is "recorded"; each figure states its own count. */}
          <p className="flex flex-wrap items-center gap-2 text-xs text-ink-3">
            {data.demo ? <DataMark kind="sample" /> : null}
            <span>
              {withCommas(data.totalOutcomes)} signals recorded{data.window ? `, ${data.window.from} to ${data.window.to}` : ''}.
            </span>
          </p>

          {tierComparisonNote(data.groups) && (
            <p className="rounded-cell border border-accent-border/60 bg-accent-tint/60 px-3 py-2 text-xs text-accent">{tierComparisonNote(data.groups)}</p>
          )}

          {data.groups.map((group) => {
            const thin = group.totalRows < MIN_SAMPLE_FOR_CONFIDENCE;
            return (
              <section key={group.signalStatus} className="terminal-panel rounded-panel px-4 pb-1 pt-3">
                <div className="flex items-baseline justify-between gap-3">
                  <h2 className="text-body font-semibold text-ink">{statusLabel(group.signalStatus)}</h2>
                  <span className="shrink-0 font-mono text-xs text-ink-3">
                    {withCommas(group.totalRows)} signals{thin ? ' · still measuring' : ''}
                  </span>
                </div>
                {group.newest && <p className="mt-0.5 text-xs text-ink-3">Newest signal counted here: {dateWithAge(group.newest)}.</p>}
                {thin ? (
                  <div className="py-3 text-sub text-ink-2">
                    <p>Below {MIN_SAMPLE_FOR_CONFIDENCE} measured signals, too few to read as a rate yet.</p>
                    <p>Lyra shows the count and no rate.</p>
                  </div>
                ) : (
                  <ul className="mt-1" aria-label={`${statusLabel(group.signalStatus)} by how long you wait`}>
                    {group.horizons.map((h) => (
                      <HorizonRow key={h.horizon} stat={h} />
                    ))}
                  </ul>
                )}
              </section>
            );
          })}

          {howItWorks}
          <SourceLine words="Counted by code from closing prices. Past results do not predict the next one." />
        </>
      )}
    </div>
  );
}
