/**
 * Five yes-or-no checks on a company's own latest annual accounts, to set beside the recovery score. The score
 * reads only the price, so a sound company having a bad month and a failing one can score the same.
 *
 * What the evidence says: higher-quality companies did better in the US and 24 other countries (Asness,
 * Frazzini and Pedersen, "Quality minus Junk", by a fund manager that sells such funds). These five are Lyra's
 * own plain version, not that study's measure. They were tested once on the names Lyra scans (24 Dec 2026, see
 * HEALTH_TESTED) and showed no clear lift. So they are shown beside the score and never change it. A figure the filing does not carry is "not in the filing",
 * never a pass and never a fail.
 */
import type { AnnualFigures } from './parse';

export type HealthId = 'profit' | 'cash' | 'debt' | 'sales' | 'shares';
export type HealthResult = 'pass' | 'fail' | 'unknown';

export interface HealthCheck {
  id: HealthId;
  /** The question the check answers. */
  name: string;
  result: HealthResult;
}

export interface CompanyHealth {
  checks: HealthCheck[];
  passed: number;
  /** Checks the filing had the figures for. */
  known: number;
}

/**
 * What the one test found, and no more. Each Strong setup from 15 Jun to 22 Dec 2026 was counted once, with the checks
 * read from the annual report filed by that day; setups that passed more checks were compared with the rest inside
 * each four-week stretch, over 20 days. Re-measure before changing a word of it.
 */
export const HEALTH_TESTED = 'Tested once, in December 2026, on 566 Strong setups over six four-week stretches: passing more checks showed no clear lift.';

/** Years of this year's free cash, on top of the cash held, a company may need to clear its long-term debt. */
export const DEBT_YEARS = 4;
/** A share count up by more than this in a year is dilution, not staff share plans rounding up. */
export const SHARES_UP_PCT = 3;
/** With fewer answers than this, a count of passes would say more about the filing than the company. */
export const MIN_KNOWN = 3;

/** The question each check answers, as the company page and Ask both show it. */
export const HEALTH_NAMES: Record<HealthId, string> = {
  profit: 'Made a profit',
  cash: 'Brought in more cash than it spent',
  debt: 'Can cover its long-term debt',
  sales: 'Grew its sales',
  shares: 'Kept its share count steady',
};

const verdict = (ok: boolean | null): HealthResult => (ok === null ? 'unknown' : ok ? 'pass' : 'fail');
const over = (value: number | null | undefined, line: number) => (value === null || value === undefined ? null : value > line);

function debtCovered({ longTermDebt: debt, cash, freeCashFlow: free }: AnnualFigures): boolean | null {
  if (debt === null) return null;
  if (debt <= (cash ?? 0)) return true;
  if (cash === null || free === null) return null;
  return debt <= cash + Math.max(0, free) * DEBT_YEARS;
}

export function companyHealth(figures: AnnualFigures): CompanyHealth {
  const sharesUp = over(figures.sharesGrowth, SHARES_UP_PCT);
  const checks: HealthCheck[] = [
    { id: 'profit', name: HEALTH_NAMES.profit, result: verdict(over(figures.netIncome, 0)) },
    { id: 'cash', name: HEALTH_NAMES.cash, result: verdict(over(figures.freeCashFlow, 0)) },
    { id: 'debt', name: HEALTH_NAMES.debt, result: verdict(debtCovered(figures)) },
    { id: 'sales', name: HEALTH_NAMES.sales, result: verdict(over(figures.revenueGrowth, 0)) },
    { id: 'shares', name: HEALTH_NAMES.shares, result: verdict(sharesUp === null ? null : !sharesUp) },
  ];
  return { checks, passed: checks.filter((check) => check.result === 'pass').length, known: checks.filter((check) => check.result !== 'unknown').length };
}

/** "Passes 4 of 5 checks", counting only what the filing could answer. */
export function healthWords({ passed, known, checks }: CompanyHealth): string {
  if (known < MIN_KNOWN) return 'Too few figures in the filing to check';
  const missing = checks.length - known;
  return `Passes ${passed} of ${known} checks${missing > 0 ? `, ${missing} not in the filing` : ''}`;
}
