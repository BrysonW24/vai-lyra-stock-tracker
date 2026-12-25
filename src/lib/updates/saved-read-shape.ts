/**
 * What the database's copies share (saved-read.ts for the read, saved-facts.ts for its facts): the shape a
 * saved read must have to be shown, and the short limit a database that does not answer is given.
 */
import { z } from 'zod';

/** A session is its New York day. */
export const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;

/** How long the database is given. The page is already showing trouble when it asks; a publish must not wait. */
export const COPY_LIMIT_MS = 1_500;

/** `work`, or a refusal once `ms` has passed: a database that never answers is one that failed. */
export async function within<T>(ms: number, work: PromiseLike<T>): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      work,
      new Promise<never>((_, refuse) => {
        timer = setTimeout(() => refuse({ code: 'timed_out' }), ms);
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

export type Answer = { data?: unknown; error?: { code?: string } | null };

/** A row is only shown when it is a whole read: a damaged one is no read, never half of one. */
export const Saved = z.object({
  kind: z.literal('market_read'),
  session: z.string().regex(DAY_RE),
  factsHash: z.string(),
  publishedAt: z.string().min(1),
  updatedAt: z.string().optional(),
  figures: z.array(z.object({ title: z.string(), lines: z.array(z.string()) })),
  prose: z.string().nullable(),
  proseNote: z.string().nullable(),
  writer: z.object({ provider: z.string(), model: z.string() }).nullable(),
});
