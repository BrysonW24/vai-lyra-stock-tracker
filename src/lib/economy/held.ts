/**
 * The economy figures for a page that must not wait on the ABS or the RBA. `heldEconomyRead` is what the
 * snapshot already holds and asks nobody. `economyReadWithin` asks, waits a short time, then gives what has
 * arrived with the last good figures beside it. The asking goes on as `rest`.
 */
import { doneWithin } from '@/lib/done-within';
import type { FetchImpl } from './abs';
import { getEconomyRead } from './live';
import { readEconomy } from './read';
import { getEconomySnapshot } from './snapshot';
import type { EconomyRead } from './types';

/** How long a page waits for the ABS and the RBA. */
export const ECONOMY_WAIT_MS = 8_000;

/** Stands in for the agencies: "no records", which the readers neither try again nor keep. */
const askNobody: FetchImpl = async () => ({ ok: false, status: 404, json: async () => null, text: async () => '' });

export async function heldEconomyRead(): Promise<EconomyRead> {
  try {
    return readEconomy((await getEconomySnapshot({ charts: true, kept: true, fetchImpl: askNobody })).indicators);
  } catch {
    return readEconomy([]);
  }
}

export async function economyReadWithin(waitMs = ECONOMY_WAIT_MS): Promise<{ read: EconomyRead; rest?: Promise<EconomyRead> }> {
  const asking = getEconomyRead({ charts: true, kept: true });
  if (await doneWithin(asking, waitMs)) return { read: await asking };
  // Each series is stored as it arrives, so this has everything that came in time.
  return { read: await heldEconomyRead(), rest: asking };
}
