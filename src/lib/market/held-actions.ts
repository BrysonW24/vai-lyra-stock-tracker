/**
 * The kept copy of a company's dividends, splits and closes, held for five minutes in this server's own memory in
 * front of the store. Every page asks for each name a reader holds, and the store keeps the same answer for six hours.
 *
 * By symbol only: nothing here knows who asked, or what they paid. What is not kept (a failed read) is not held.
 */
import { cacheGet as storeGet, cacheSet as storeSet } from '@/lib/cache';
import { createHold } from '@/lib/server-hold';

const HOLD_SECONDS = 300;
/** A name that has split brings years of closes with it, so only this many answers are held. */
const MOST = 100;

const held = createHold<unknown>(MOST);
const reading = new Map<string, Promise<unknown>>();

/** Calls that ask together share one read. Each gets its own copy, as it does from the store. */
export async function cacheGet<T>(key: string): Promise<T | null> {
  let value = held.get(key);
  if (value === undefined) {
    let read = reading.get(key);
    if (!read) {
      read = storeGet<unknown>(key).finally(() => reading.delete(key));
      reading.set(key, read);
    }
    value = await read;
    // An answer kept while this read was on its way is the newer one.
    const newer = held.get(key);
    if (newer !== undefined) value = newer;
    else if (value !== null) held.set(key, value, HOLD_SECONDS);
  }
  return structuredClone(value) as T | null;
}

export async function cacheSet<T>(key: string, value: T, ttlSeconds: number): Promise<boolean> {
  held.set(key, structuredClone(value), Math.min(HOLD_SECONDS, ttlSeconds));
  return storeSet(key, value, ttlSeconds);
}
