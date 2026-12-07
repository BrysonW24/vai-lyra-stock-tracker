/**
 * A person's own plan for a holding: why they own it, their price level and their review date.
 * Their words, shown back to them. Nothing here is scored or turned into advice.
 *
 * With an account the plans live in `holding_plans` (/api/portfolio/plans). Without one, or while
 * that table does not exist, they stay in this browser - under a key per account, so two people
 * sharing a browser never see each other's.
 */

export interface HoldingPlan {
  symbol: string;
  reason: string;
  level: number | null;
  /** YYYY-MM-DD */
  reviewDate: string | null;
}

export const PLAN_REASON_MAX = 500;

const SYMBOL_RE = /^[A-Z0-9.-]{1,12}$/;
const KEY = 'lyra.holding.plans';

/** A clean plan, or null when the symbol is unusable. An empty plan is kept: see `isBlank`. */
export function normalisePlan(input: unknown): HoldingPlan | null {
  if (!input || typeof input !== 'object') return null;
  const raw = input as Record<string, unknown>;
  const symbol = String(raw.symbol ?? '').toUpperCase().trim();
  if (!SYMBOL_RE.test(symbol)) return null;
  const level = raw.level === null || raw.level === '' || raw.level === undefined ? NaN : Number(raw.level);
  const date = typeof raw.reviewDate === 'string' ? raw.reviewDate : '';
  return {
    symbol,
    reason: typeof raw.reason === 'string' ? raw.reason.trim().slice(0, PLAN_REASON_MAX) : '',
    level: Number.isFinite(level) && level > 0 ? level : null,
    reviewDate: /^\d{4}-\d{2}-\d{2}$/.test(date) && !Number.isNaN(Date.parse(date)) && new Date(date).toISOString().startsWith(date) ? date : null,
  };
}

export const isBlank = (plan: HoldingPlan): boolean => !plan.reason && plan.level === null && plan.reviewDate === null;

const keyFor = (owner: string | null): string => (owner ? `${KEY}:${owner}` : KEY);

export function loadDevicePlans(owner: string | null): HoldingPlan[] {
  try {
    const parsed = JSON.parse(window.localStorage.getItem(keyFor(owner)) ?? '[]') as unknown;
    return Array.isArray(parsed) ? parsed.map(normalisePlan).filter((plan): plan is HoldingPlan => plan !== null) : [];
  } catch {
    return [];
  }
}

/** Save, or remove when blank. False when the browser would not store it. */
export function saveDevicePlan(owner: string | null, plan: HoldingPlan): boolean {
  try {
    const next = loadDevicePlans(owner).filter((p) => p.symbol !== plan.symbol);
    if (!isBlank(plan)) next.push(plan);
    window.localStorage.setItem(keyFor(owner), JSON.stringify(next));
    return true;
  } catch {
    return false;
  }
}
