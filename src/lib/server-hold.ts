/**
 * A short hold in this server's own memory, in front of the shared store. For small facts about companies and the
 * economy that every page asks for again and again. Never for a person's data, a limit, a claim on a send, or the
 * members list: those are read fresh each time.
 *
 * With no shared store the cache is already in memory, so nothing is held twice.
 */
const holds: Array<{ clear(): void }> = [];

export interface Hold<T> {
  get(key: string): T | undefined;
  set(key: string, value: T, seconds: number): void;
}

const storeSet = (): boolean => Boolean(process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL);

export function createHold<T>(): Hold<T> {
  const held = new Map<string, { value: T; until: number }>();
  holds.push(held);
  return {
    get(key) {
      const hit = held.get(key);
      if (hit && Date.now() < hit.until) return hit.value;
      held.delete(key);
      return undefined;
    },
    set(key, value, seconds) {
      if (storeSet() && seconds > 0) held.set(key, { value, until: Date.now() + seconds * 1000 });
    },
  };
}

/** Test seam: forget everything held. */
export function resetHoldsForTests(): void {
  for (const held of holds) held.clear();
}
