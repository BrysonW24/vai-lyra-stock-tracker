import { MIN_SAMPLE_FOR_CONFIDENCE, type TrackRecord } from '@/lib/track-record';

/**
 * How often Lyra's own signals have worked, for a page that sets a reader's guess beside it. It is the figure
 * Track Record leads with (Strong setups above costs after 20 days) under the same rule for too few results,
 * so the two pages cannot disagree. Never a number written in the code.
 */
export type MeasuredWinRate =
  /** `ratePct` is the whole number Track Record shows, so a guess is compared with the figure a reader can see. */
  | { kind: 'measured'; ratePct: number; count: number }
  /** Nothing measured yet, or too few to read a rate from; `count` is how many there are. */
  | { kind: 'none'; count: number };

export function measuredWinRate(record: Pick<TrackRecord, 'provenance' | 'groups'> & { demo?: boolean }): MeasuredWinRate {
  if (record.demo || record.provenance !== 'measured') return { kind: 'none', count: 0 };
  const month = record.groups.find((group) => group.signalStatus === 'strong_setup')?.horizons.find((row) => row.horizon === '20d');
  if (!month || month.winRatePct === null || month.n < MIN_SAMPLE_FOR_CONFIDENCE) return { kind: 'none', count: month?.n ?? 0 };
  return { kind: 'measured', ratePct: Number(month.winRatePct.toFixed(0)), count: month.n };
}

/** Reads the record Track Record reads. Null when it could not be read, which is not the same as none yet. */
export async function readMeasuredWinRate(): Promise<MeasuredWinRate | null> {
  try {
    const reply = await fetch('/api/track-record');
    if (!reply.ok) return null;
    const record = (await reply.json()) as (TrackRecord & { demo?: boolean }) | null;
    return record && Array.isArray(record.groups) ? measuredWinRate(record) : null;
  } catch {
    return null;
  }
}
