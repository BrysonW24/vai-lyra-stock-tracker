/**
 * What is wrong with what was typed, as the sentence shown under the field, or null when it is
 * fine. Every sentence says what to type. None repeats a browser or service error.
 */

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export const NAME_MAX = 60;

/** An optional email: empty is fine, anything else must have the shape of an address. */
export function emailProblem(value: string): string | null {
  const email = value.trim();
  if (!email || EMAIL.test(email)) return null;
  return 'That does not look like an email address. Type it like name@example.com, or leave it empty.';
}

export function nameProblem(value: string): string | null {
  return value.trim().length > NAME_MAX ? `Keep the name to ${NAME_MAX} characters or fewer.` : null;
}

/** The largest price or account a plan takes, so a slip of the keyboard is said, not sized. */
export const PRICE_MAX = 1_000_000;
export const ACCOUNT_MAX = 1_000_000_000;

export interface PlanFields {
  entry: number;
  /** Empty when the reader left the box empty. */
  stop: number | '';
  target: number | '';
  account: number;
  riskPct: number;
  maxPositionPct: number;
}

export type PlanProblems = Partial<Record<keyof PlanFields, string>>;

/** A plan is for a buy: the stop sits below the entry and the target above it. */
export function planProblems(fields: PlanFields): PlanProblems {
  const problems: PlanProblems = {};
  const { entry, stop, target, account, riskPct, maxPositionPct } = fields;
  const entryOk = Number.isFinite(entry) && entry > 0 && entry <= PRICE_MAX;
  if (!Number.isFinite(entry) || entry <= 0) problems.entry = 'Enter the price you would buy at, above 0.';
  else if (entry > PRICE_MAX) problems.entry = 'That price is too large. Enter a price under 1,000,000.';

  if (stop !== '') {
    if (!Number.isFinite(stop) || stop <= 0) problems.stop = 'Enter a stop above 0, or leave it empty.';
    else if (entryOk && stop >= entry) problems.stop = 'A stop for a buy must be below the entry. Enter a lower price.';
  }
  if (target !== '') {
    if (!Number.isFinite(target) || target <= 0) problems.target = 'Enter a target above 0, or leave it empty.';
    else if (entryOk && target <= entry) problems.target = 'A target for a buy must be above the entry. Enter a higher price.';
  }
  if (!Number.isFinite(account) || account <= 0) problems.account = 'Enter your account size, above 0.';
  else if (account > ACCOUNT_MAX) problems.account = 'That account size is too large. Check the figure.';
  if (!Number.isFinite(riskPct) || riskPct < 0.1 || riskPct > 5) problems.riskPct = 'Risk must be between 0.1 and 5%.';
  if (!Number.isFinite(maxPositionPct) || maxPositionPct < 1 || maxPositionPct > 100) problems.maxPositionPct = 'Max position must be between 1 and 100%.';
  return problems;
}
