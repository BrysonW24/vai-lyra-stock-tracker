/**
 * The check-in: asked once, after the first week or the fifth visit, with tick boxes. Ignored means
 * no chaser. A tick on "things to look into" is the tapped yes the floor needs for those notes; a
 * tick on direct calls records interest only, because they are not offered.
 */
export const CHECK_IN_ITEMS = [
  { id: 'look', label: 'Things to look into on names I hold or watch' },
  { id: 'stocks', label: 'Stocks I might be interested in' },
  { id: 'themes', label: 'New themes' },
  { id: 'context', label: 'Market context for what I follow' },
  { id: 'calls', label: 'Direct calls on my holdings (not offered yet)' },
] as const;

export type CheckInItem = (typeof CHECK_IN_ITEMS)[number]['id'];

export interface CheckIn {
  /** When it was put to them. */
  at: string;
  ticks: CheckInItem[];
}

/** Off until the owner switches it on: before then nothing is asked, sent or recorded. Server side only. */
export const checkInOn = (): boolean => process.env.CHECK_IN_ENABLED?.trim() === '1';

export const CHECK_IN_AFTER_DAYS = 7;
export const CHECK_IN_AFTER_VISITS = 5;

const IDS: ReadonlySet<string> = new Set(CHECK_IN_ITEMS.map((item) => item.id));
export const isCheckInItem = (value: unknown): value is CheckInItem => typeof value === 'string' && IDS.has(value);

export function normaliseCheckIn(raw: unknown): CheckIn | null {
  const input = (raw && typeof raw === 'object' ? raw : {}) as { at?: unknown; ticks?: unknown };
  if (typeof input.at !== 'string' || !Number.isFinite(Date.parse(input.at))) return null;
  return { at: input.at, ticks: Array.isArray(input.ticks) ? [...new Set(input.ticks.filter(isCheckInItem))] : [] };
}

export function checkInDue(reader: { asked: boolean; since: string; visits?: number }, nowMs: number): boolean {
  if (reader.asked) return false;
  return (reader.visits ?? 0) >= CHECK_IN_AFTER_VISITS || nowMs - Date.parse(reader.since) >= CHECK_IN_AFTER_DAYS * 86_400_000;
}
