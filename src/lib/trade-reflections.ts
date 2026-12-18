/**
 * Reflect on a trade (learn-practice.html): two one-tap answers kept with a logged trade, on this
 * device only, for everyone (Lyra-comms, 18 Dec: no migration). One versioned key, keyed by the trade's
 * id. "Clear this device" removes it (it starts with lyra.), and the local copy carries it.
 */
export const TRADE_REFLECTIONS_KEY = 'lyra.trade.reflections';

export const PLAN_ANSWERS = ['followed', 'changed', 'none'] as const;
export const FEELING_ANSWERS = ['calm', 'rushed', 'worried'] as const;
export type PlanAnswer = (typeof PLAN_ANSWERS)[number];
export type FeelingAnswer = (typeof FEELING_ANSWERS)[number];

export interface Reflection {
  plan: PlanAnswer;
  feeling: FeelingAnswer;
  /** When it was saved, as an ISO time. */
  at: string;
}

interface Stored {
  v: 1;
  byTrade: Record<string, Reflection>;
}

function storage(): Storage | null {
  try {
    return typeof window === 'undefined' ? null : window.localStorage;
  } catch {
    return null;
  }
}

const valid = (r: unknown): r is Reflection => {
  const x = r as Partial<Reflection> | null;
  return Boolean(x && PLAN_ANSWERS.includes(x.plan as PlanAnswer) && FEELING_ANSWERS.includes(x.feeling as FeelingAnswer) && typeof x.at === 'string');
};

/** Every reflection on this device, by trade id. Anything unreadable reads as none. */
export function loadReflections(store: Storage | null = storage()): Record<string, Reflection> {
  try {
    const raw = store?.getItem(TRADE_REFLECTIONS_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Partial<Stored>;
    if (parsed.v !== 1 || !parsed.byTrade || typeof parsed.byTrade !== 'object') return {};
    return Object.fromEntries(Object.entries(parsed.byTrade).filter((entry): entry is [string, Reflection] => valid(entry[1])));
  } catch {
    return {};
  }
}

/** Keep one trade's answers on this device. False when this browser would not store them. */
export function saveReflection(tradeId: string, plan: PlanAnswer, feeling: FeelingAnswer, now: Date = new Date(), store: Storage | null = storage()): boolean {
  if (!store) return false;
  try {
    const next: Stored = { v: 1, byTrade: { ...loadReflections(store), [tradeId]: { plan, feeling, at: now.toISOString() } } };
    store.setItem(TRADE_REFLECTIONS_KEY, JSON.stringify(next));
    return true;
  } catch {
    return false;
  }
}
