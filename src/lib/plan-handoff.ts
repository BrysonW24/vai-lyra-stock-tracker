/**
 * The position size calculator's figures, taken to the trade plan. They are the reader's own money figures, so
 * they travel on the device (this tab's session storage) and never in the address. The address only says the
 * plan was opened from the calculator; without that, the plan starts from its own blanks.
 */
export interface PlanHandoff {
  /** The account the size was worked out for. */
  account: number;
  /** Percent of the account at risk on the trade. */
  riskPct: number;
  /** The price to buy at. */
  entry: number;
  /** The price to get out at, when it is below the entry: the plan takes no other stop. */
  stop: number | null;
}

const KEY = 'lyra-plan-handoff';
const FROM = 'position-size';

/** The trade plan, opened from the position size calculator. */
export const PLAN_FROM_POSITION_SIZE_HREF = `/plan?from=${FROM}`;

/** Whether an address says the plan was opened from the position size calculator. */
export function planOpenedFromCalculator(search: string): boolean {
  return new URLSearchParams(search).get('from') === FROM;
}

const within = (value: unknown, min: number, max: number): value is number => typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max;

/** The figures, or null when the account, the risk or the entry is not a number the calculator itself would accept. */
export function readPlanHandoff(raw: unknown): PlanHandoff | null {
  if (!raw || typeof raw !== 'object') return null;
  const { account, riskPct, entry, stop } = raw as Record<string, unknown>;
  if (!within(account, 0.01, 100_000_000) || !within(riskPct, 0.01, 100) || !within(entry, 0.01, 1_000_000)) return null;
  return { account, riskPct, entry, stop: within(stop, 0.01, 1_000_000) && stop < entry ? stop : null };
}

function store(): Storage | null {
  try {
    return typeof window === 'undefined' ? null : window.sessionStorage;
  } catch {
    return null;
  }
}

/** Keep the figures of the answer on screen, or forget them when there is no answer. */
export function savePlanHandoff(figures: PlanHandoff | null): void {
  try {
    if (figures && readPlanHandoff(figures)) store()?.setItem(KEY, JSON.stringify(figures));
    else store()?.removeItem(KEY);
  } catch {
    // Storage full or off: the plan starts from its blanks.
  }
}

/** Take the figures, once: they are removed as they are read. Null when there are none or they do not hold up. */
export function takePlanHandoff(): PlanHandoff | null {
  try {
    const raw = store()?.getItem(KEY);
    store()?.removeItem(KEY);
    return raw ? readPlanHandoff(JSON.parse(raw)) : null;
  } catch {
    return null;
  }
}
