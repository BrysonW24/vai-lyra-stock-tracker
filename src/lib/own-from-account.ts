/**
 * Fills a name, setup answers and currency this browser does not hold with what the reader's own account holds, so a
 * new browser does not show them an empty form. It never writes over a value that is already here.
 */
import { DEFAULT_PROFILE, saveProfile } from '@/lib/account';
import { accountHere, ownKey, readOwn } from '@/lib/device-owner';
import type { CapitalContext, OperatorProfile, StrategySelection } from '@/lib/onboarding';
import { loadOnboardingSummary, saveOnboardingSummary } from '@/lib/onboarding-summary';

const PROFILE = 'lyra.account.profile';
type Held = { account?: { userId?: string; profile?: { display_name?: string | null; base_currency?: string | null } | null } };
type Setup = { profile?: OperatorProfile | null; capital?: CapitalContext | null; strategy?: StrategySelection };

async function read<T>(address: string): Promise<T | null> {
  try {
    const response = await fetch(address, { cache: 'no-store' });
    const body = (await response.json()) as T & { ok?: boolean };
    return response.ok && body?.ok ? body : null;
  } catch {
    return null;
  }
}

export async function fillFromAccount(): Promise<void> {
  const id = accountHere();
  if (!id || readOwn(PROFILE) !== null) return;
  const [held, setup] = await Promise.all([read<Held>('/api/account'), read<Setup>('/api/onboarding')]);
  // Both, or neither: the next page load asks again. Another person may be here by now.
  if (!held?.account?.profile || !setup || held.account.userId !== id || accountHere() !== id) return;

  const answers = setup.profile;
  if (answers && !loadOnboardingSummary()) {
    saveOnboardingSummary({
      onboarded: true,
      tradedBefore: answers.tradedBefore === 'no' ? 'no' : 'yes',
      // The lists themselves are on the account, and every screen counts those.
      portfolioCount: 0,
      watchlistCount: 0,
      experienceLevel: answers.experienceLevel,
      riskComfort: answers.riskComfort,
      profile: answers,
      ...(setup.capital ? { capital: setup.capital } : {}),
      ...(setup.strategy ? { strategy: setup.strategy } : {}),
    });
  }
  if (readOwn(PROFILE) !== null) return;
  const { display_name, base_currency } = held.account.profile;
  const baseCurrency = /^[A-Z]{3}$/.test(base_currency ?? '') ? base_currency! : '';
  saveProfile({ ...DEFAULT_PROFILE, displayName: display_name ?? '', ...(baseCurrency ? { baseCurrency, baseCurrencyChosen: true } : {}) });
  // The header and Account show the name, and read it again on this.
  window.dispatchEvent(new StorageEvent('storage', { key: ownKey(PROFILE) }));
}
