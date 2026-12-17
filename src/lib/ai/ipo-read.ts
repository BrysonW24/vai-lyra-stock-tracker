/** The one place the AI reads listings from: the stored table, the way /ipos reads it. Server only. */
import { getIposLive, type IpoDataset } from '@/lib/ipos-live';

/** A listings read that cannot wait: the chat does not hold an answer for a slow table. */
const READ_MS = 3000;

/** The dataset the AI reads, or "unavailable" if it took too long. */
export async function readIposForAi(now: Date = new Date()): Promise<IpoDataset> {
  const gone: IpoDataset = { ipos: [], source: 'unavailable', updatedAt: null };
  return Promise.race([
    getIposLive(now).catch(() => gone),
    new Promise<IpoDataset>((resolve) => setTimeout(() => resolve(gone), READ_MS)),
  ]);
}
