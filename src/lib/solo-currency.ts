/**
 * The reader's currency in Solo, where it lives in two places: the "Your money" step of setup and the
 * Base currency in the account profile on this device. One reader for every screen that asks.
 * "Your money" wins when both were chosen; otherwise the profile's choice counts. A default is never
 * a choice, and nothing is written. Signed-in has one place (the account's base currency) and does not use this.
 */
import { chosenProfileCurrency } from '@/lib/account';
import { loadOnboardingSummary, type OnboardingSummary } from '@/lib/onboarding-summary';

const CODE = /^[A-Z]{3}$/;

export function soloCurrency(summary: OnboardingSummary | null = loadOnboardingSummary()): string | null {
  const money = summary?.capital?.baseCurrency?.trim().toUpperCase();
  if (money && CODE.test(money)) return money;
  return chosenProfileCurrency();
}
