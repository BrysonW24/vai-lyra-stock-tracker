/**
 * What the reader put away with "Not now" on Home's "Next for you". Each row is kept by the key of its
 * fact, and the key holds what would change it (the level, the limit, the date), so a changed fact is a
 * new key and its row comes back by itself. When a fact stops being true its key is dropped, so the same
 * fact coming true again shows again.
 *
 * An account keeps the list in its preference profile (migration 062). A device keeps its own.
 */
const DEVICE_KEY = 'lyra.notNow.v1';

/** The newest are kept. The profile row holds 8 KB in all, so the list has a size as well as a count. */
export const MAX_NOT_NOW = 60;
const MAX_KEY = 400;
const MAX_LIST = 3000;

export interface NotNowChange {
  add?: string;
  /** Keys whose fact is no longer true, or that the reader asked to see again. */
  drop?: string[];
}

/** Anything stored or posted, cleaned: oldest first, the newest kept when there are too many. */
export function normaliseNotNow(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const kept: string[] = [];
  let size = 0;
  for (const key of [...raw].reverse()) {
    if (typeof key !== 'string' || !key || key.length > MAX_KEY || kept.includes(key)) continue;
    size += key.length;
    if (kept.length === MAX_NOT_NOW || size > MAX_LIST) break;
    kept.push(key);
  }
  return kept.reverse();
}

export function changeNotNow(kept: unknown, { add, drop = [] }: NotNowChange): string[] {
  const rest = normaliseNotNow(kept).filter((key) => key !== add && !drop.includes(key));
  return normaliseNotNow(add ? [...rest, add] : rest);
}

export function deviceNotNow(): string[] {
  try {
    return normaliseNotNow(JSON.parse(window.localStorage.getItem(DEVICE_KEY) ?? 'null'));
  } catch {
    return [];
  }
}

/** False when this browser would not keep it. */
export function changeDeviceNotNow(change: NotNowChange): boolean {
  try {
    const next = changeNotNow(deviceNotNow(), change);
    window.localStorage.setItem(DEVICE_KEY, JSON.stringify(next));
    return !change.add || next.includes(change.add);
  } catch {
    return false;
  }
}
