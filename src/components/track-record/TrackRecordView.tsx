'use client';

import { Action, HeadlineFigure } from '@/components/ScreenKit';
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
  if (!strong || !watch || strong.n === 0 || watch.n === 0 || strong.avgReturnPct === null || watch.avgReturnPct === null) return null;
  if (strong.avgReturnPct > watch.avgReturnPct) return null;
  return `So far the Strong tier has not done better than the Watchlist tier over 20 days (average ${formatPct(strong.avgReturnPct)} against ${formatPct(watch.avgReturnPct)}). Strong means a higher score, not a measured edge.`;
}

function statusLabel(status: string): string {
  return STATUS_LABEL[status] ?? status.replace(/_/g, ' ');
}

/** Colour a measured return by sign - green up, red down, muted at n/a. AA on the dark card. */
function returnColour(value: number | null): string {
  if (value === null) return 'text-ink-dim';
  if (value > 0) return 'text-positive';
  if (value < 0) return 'text-negative';
  return 'text-ink';
}

/** Under 640px each horizon is its own card, so the cell carries the label the header held. */
const horizonCard = 'max-sm:rounded-cell max-sm:border max-sm:border-line max-sm:px-2';

function HorizonCell({ stat }: { stat: HorizonStat }) {
  const days = stat.horizon.replace('d', '');
  const label = <div className="text-xs text-ink-3 sm:hidden">{days} day{stat.horizon === '1d' ? '' : 's'}</div>;
  // No rate is shown for a horizon no setup has reached: n counts only returns that were actually measured.
  if (stat.n === 0) {
    return (
      <td className={`px-3 py-2 text-center font-mono text-[12px] text-ink-dim ${horizonCard}`}>
        {label}
        <div>n/a</div>
        <div className="text-xs">No setup has been followed for {days} trading day{stat.horizon === '1d' ? '' : 's'} yet.</div>
      </td>
    );
  }
  return (
    <td className={`px-3 py-2 text-center ${horizonCard}`}>
      {label}
      {/* The win rate stays neutral - the old code tinted it by the SIGN OF AVG RETURN,
          so a sub-50% win rate could render green (2026-08-11 audit). The sign colour
          belongs on the avg figure it actually measures. */}
      <div className="font-mono text-[13px] font-semibold text-ink">
        {stat.winRatePct === null ? 'n/a' : `${stat.winRatePct.toFixed(0)}%`}
      </div>
      <div className="font-mono text-xs text-ink-3">
        avg <span className={returnColour(stat.avgReturnPct)}>{formatPct(stat.avgReturnPct)}</span> · med {formatPct(stat.medianReturnPct)}
      </div>
      <div className="font-mono text-xs text-ink-3" data-testid="horizon-basis">
        after {days} trading day{stat.horizon === '1d' ? '' : 's'}, {stat.n} setup{stat.n === 1 ? '' : 's'}
      </div>
    </td>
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

  return (
    <div className="space-y-4 pb-28 xl:pb-6">
      <header className="space-y-1">
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="text-title font-bold leading-tight text-ink">How past signals did</h1>
          <ShareButton
            title="Lyra - measured signal track record"
            text="How Lyra's signals have actually resolved - real labelled outcomes, not a backtest."
            url="/track-record"
          />
        </div>
        <p className="text-sub text-ink-2">Win rate shows how often a setup gained more than {WIN_THRESHOLD_PCT}%, Lyra’s estimate for trading costs.</p>
        <details className="max-w-2xl text-sub text-ink-2">
          <summary className="min-h-11 cursor-pointer py-3 font-semibold text-blue-info">How Lyra measures results</summary>
          <p>Average and median show the mean and middle return for each holding period.</p>
          <p>Past results do not predict future returns.</p>
          <p>Research only.</p>
        </details>
      </header>

      {state === 'loading' && (
        <div className="terminal-panel rounded-panel p-6 text-[13px] text-ink-3">
          Measuring the record...
        </div>
      )}

      {state === 'error' && (
        <div role="status" className="space-y-3 rounded-panel border border-negative/40 bg-negative/10 p-4 text-sub text-negative-soft">
          <p>Could not load the track record right now. Wait a moment and try again.</p>
          <Action quiet wide onClick={() => { setState('loading'); setAttempt((value) => value + 1); }}>Retry track record</Action>
        </div>
      )}

      {state === 'ready' && data && (data.provenance === 'empty' || data.groups.length === 0) && (
        <div className="terminal-panel rounded-panel p-6">
          <p className="text-[14px] font-medium text-ink">Not yet measured</p>
          <p className="mt-1 text-[13px] text-ink-3">
            {data.demo
              ? 'Running in demo mode - the live outcome history is not connected here.'
              : 'The outcome-labelling loop has not accumulated enough resolved signals to report yet. This page will fill in as signals mature - it will never show a number that was not measured.'}
          </p>
        </div>
      )}

      {state === 'ready' && data && data.provenance === 'measured' && data.groups.length > 0 && (
        <>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[12px] text-ink-3">
            <span>
              <span className="font-mono text-ink-title">{withCommas(data.totalOutcomes)}</span> resolved signals
            </span>
            {data.window && (
              <span>
                {data.window.from} to {data.window.to}
              </span>
            )}
            <span>{data.signalTypes.map((t) => t.replace(/_/g, ' ')).join(', ')}</span>
          </div>

          <p className="text-xs leading-relaxed text-ink-3">
            What this means: each count is a signal the scan wrote, and one stock can write several as its score is re-read, so the
            counts overlap and are not that many separate trades. Treat the rates as a rough guide to how the scan has behaved, not a forecast.
          </p>
          {tierComparisonNote(data.groups) && (
            <p className="rounded-cell border border-accent-border/60 bg-accent-tint/60 px-3 py-2 text-xs text-accent">{tierComparisonNote(data.groups)}</p>
          )}

          {data.window && daysSince(data.window.to) >= STALE_RECORD_DAYS && (
            <p className="rounded-cell border border-accent-border/60 bg-accent-tint/60 px-3 py-2 text-[12px] text-accent">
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
          {data.groups.map((group) => {
            const thin = group.totalRows < MIN_SAMPLE_FOR_CONFIDENCE;
            return (
              <section key={group.signalStatus} className="terminal-panel rounded-panel p-4">
                <div className="mb-3 flex items-center justify-between">
                  <h2 className="text-[15px] font-semibold text-ink">{statusLabel(group.signalStatus)}</h2>
                  <span className="font-mono text-xs text-ink-3">
                    {withCommas(group.totalRows)} signals{thin ? ' · still measuring' : ''}
                  </span>
                </div>
                {group.newest && (
                  <p className="-mt-2 mb-3 text-[12px] text-ink-3">Newest signal counted here: {dateWithAge(group.newest)}.</p>
                )}
                {thin ? (
                  <p className="text-[12px] text-accent">
                    Below {MIN_SAMPLE_FOR_CONFIDENCE} resolved signals - too few to read as a rate yet. Shown for
                    transparency, not confidence.
                  </p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full border-collapse max-sm:block sm:min-w-[420px]">
                      <thead className="max-sm:hidden">
                        <tr className="text-xs uppercase tracking-[0.12em] text-ink-dim">
                          <th className="px-3 py-1 text-left font-medium">Horizon</th>
                          <th className="px-3 py-1 text-center font-medium">1 day</th>
                          <th className="px-3 py-1 text-center font-medium">5 days</th>
                          <th className="px-3 py-1 text-center font-medium">20 days</th>
                          <th className="px-3 py-1 text-center font-medium">60 days</th>
                        </tr>
                      </thead>
                      <tbody className="max-sm:block">
                        <tr className="border-t border-line max-sm:grid max-sm:grid-cols-2 max-sm:gap-1.5 max-sm:pt-1">
                          <td className="px-3 py-2 text-left text-xs text-ink-2 max-sm:col-span-2 max-sm:px-0 max-sm:py-1">Win rate</td>
                          {group.horizons.map((h) => (
                            <HorizonCell key={h.horizon} stat={h} />
                          ))}
                        </tr>
                      </tbody>
                    </table>
                  </div>
                )}
              </section>
            );
          })}

          <p className="text-xs leading-relaxed text-ink-dim">
            Measured from the {withCommas(data.totalOutcomes)} signals the engine has labelled with forward returns.
            Past outcomes do not predict future ones. Nothing here is financial advice.
          </p>
        </>
      )}
    </div>
  );
}
