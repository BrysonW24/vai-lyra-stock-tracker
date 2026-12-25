/**
 * The setup answers already saved for this person, for re-opening the profile question: the account's
 * row when signed in, this device's record otherwise. Null when there is nothing to show.
 */
import { loadDemoCarryover } from '@/lib/demo-carryover';
import type { AlertPreferences, CapitalContext, OperatorProfile, StrategySelection } from '@/lib/onboarding';
import { chosenProfileCurrency } from '@/lib/account';
import { loadOnboardingSummary } from '@/lib/onboarding-summary';
import { onDemoTour } from '@/lib/account-save';
import { isSupabaseConfigured } from '@/lib/supabase/client';

function fromDevice(): OperatorProfile | null {
  const summary = loadOnboardingSummary();
  if (!summary) return null;
  if (summary.profile) return summary.profile;
  // Records written before the full answers were kept hold only these.
  const { tradedBefore, experienceLevel, riskComfort } = summary;
  if (!experienceLevel && !riskComfort && tradedBefore !== 'no') return null;
  return { tradedBefore, experienceLevel, riskComfort };
}

export async function loadSavedProfile(): Promise<OperatorProfile | null> {
  // On the tour the account would answer 401 (audit V4-020), so it is not asked.
  if (!isSupabaseConfigured() || onDemoTour()) return fromDevice();
  try {
    const res = await fetch('/api/onboarding', { cache: 'no-store' });
    // Signed out on a deploy with accounts: the demo tour, which keeps its answers on the device.
    if (res.status === 401) return fromDevice();
    const body = await res.json();
    return res.ok && body?.ok ? (body.profile ?? null) : null;
  } catch {
    return null;
  }
}

/**
 * One setup answer as it was last saved. `none`: never answered, so whatever the question shows is a
 * first answer. `unknown`: it could not be read, so nothing may be written unless the reader changes it.
 */
export type SavedAnswer<T> = { state: 'saved'; value: T } | { state: 'none' } | { state: 'unknown' };

export interface SavedSetup {
  capital: SavedAnswer<CapitalContext>;
  alerts: SavedAnswer<AlertPreferences>;
  /** The strategy chosen; `none` when never chosen, `unknown` if the account read failed. */
  strategy: SavedAnswer<StrategySelection>;
  /**
   * The account's currency, which can be saved while every money figure is unanswered. `none`: the
   * account has none. `unknown`: it could not be read, so no currency may be written unless picked.
   */
  currency: SavedAnswer<string>;
}

const UNKNOWN = { state: 'unknown' } as const;
const NONE = { state: 'none' } as const;

function answer<T extends object>(value: T | null | undefined): SavedAnswer<T> {
  if (value === undefined) return UNKNOWN;
  const answered = value !== null && Object.values(value).some((field) => field !== undefined && field !== null && field !== '');
  return answered ? { state: 'saved', value: value as T } : NONE;
}

function strategyAnswer(value: StrategySelection | null | undefined): SavedAnswer<StrategySelection> {
  return value && typeof value.strategyId === 'string' && value.strategyId ? { state: 'saved', value } : NONE;
}

/**
 * The saved Money and Alerts answers, for re-opening those questions on what the reader chose.
 * `demoTour` is the signed-out tour of an account build, whose answers live on this device.
 */
export async function loadSavedSetup(demoTour: boolean): Promise<SavedSetup> {
  if (!isSupabaseConfigured() || demoTour) {
    const carried = demoTour ? loadDemoCarryover() : null;
    const money = carried?.capital ?? loadOnboardingSummary()?.capital ?? null;
    // "Your money" starts on the currency already chosen in the profile on this device, unless it holds its own.
    const profileChoice = money?.baseCurrency ? null : chosenProfileCurrency();
    return {
      capital: answer(money),
      // A device keeps no alert choices of its own; only a tour's carried setup holds them.
      alerts: answer(carried?.alerts ?? null),
      strategy: strategyAnswer(carried?.strategy ?? loadOnboardingSummary()?.strategy),
      // Otherwise a device's currency lives inside its money answer.
      currency: profileChoice ? { state: 'saved', value: profileChoice } : NONE,
    };
  }
  try {
    const res = await fetch('/api/onboarding', { cache: 'no-store' });
    const body = await res.json();
    if (!res.ok || !body?.ok) return { capital: UNKNOWN, alerts: UNKNOWN, currency: UNKNOWN, strategy: UNKNOWN };
    const currency: SavedAnswer<string> =
      body.baseCurrency === undefined ? UNKNOWN : typeof body.baseCurrency === 'string' && body.baseCurrency ? { state: 'saved', value: body.baseCurrency } : NONE;
    return { capital: answer<CapitalContext>(body.capital), alerts: answer<AlertPreferences>(body.alerts), currency, strategy: body.strategyUnread ? UNKNOWN : strategyAnswer(body.strategy) };
  } catch {
    return { capital: UNKNOWN, alerts: UNKNOWN, currency: UNKNOWN, strategy: UNKNOWN };
  }
}
