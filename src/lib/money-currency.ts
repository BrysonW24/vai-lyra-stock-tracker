/**
 * Which currency the Money question opens on, and when an amount still needs one.
 *
 * The rule: an amount is never saved against a currency other than the one on screen. So Money opens
 * on the currency already saved, shows none when that could not be read, and an amount typed beside
 * no currency waits until the reader chooses one.
 */
import type { CapitalContext, OnboardingState } from '@/lib/onboarding';
import type { SavedAnswer, SavedSetup } from '@/lib/saved-profile';

const AMOUNTS = ['cashAvailable', 'monthlyContribution', 'defaultTradeAmount'] as const;

/** Whether an amount was typed that was not there when the question opened (`opened`; none by default). */
export function hasNewAmount(capital: CapitalContext | undefined, opened?: CapitalContext): boolean {
  return AMOUNTS.some((key) => capital?.[key] != null && capital[key] !== opened?.[key]);
}

/**
 * The saved currency. An account's is read on its own, since it can be saved while every money figure
 * is unanswered; a device keeps its currency inside the money answer.
 */
export function savedCurrencyOf(saved: SavedSetup): SavedAnswer<string> {
  if (saved.currency.state === 'saved') return saved.currency;
  const inMoney = saved.capital.state === 'saved' ? saved.capital.value.baseCurrency : undefined;
  return inMoney ? { state: 'saved', value: inMoney } : saved.currency;
}

/**
 * The run with its Money answer on the right currency. One the reader picked stays, and so does the one
 * beside an amount they typed; otherwise it is the saved currency, or none when that could not be read.
 * With no currency saved the run is left as it is, and the form's own AUD stands.
 *
 * `openedCurrency` says Money really opened on what was saved, and on which currency, so a pick is told
 * from it on a later visit too. Without it (Money never opened, or a run left before this was kept) an
 * AUD can be the form's own, so it never stands in for a saved currency; any other code was picked.
 */
export function openMoneyOn(run: OnboardingState, saved: SavedAnswer<string>): OnboardingState {
  if (saved.state === 'none') return run;
  const carried = run.capital?.baseCurrency;
  const opened = run.openedCurrency !== undefined;
  const chosen = Boolean(carried) && (carried !== (opened ? run.openedCurrency : 'AUD') || (opened && hasNewAmount(run.capital)));
  const opensOn = saved.state === 'saved' ? saved.value : undefined;
  return { ...run, openedCurrency: opensOn ?? '', capital: { ...run.capital, baseCurrency: chosen ? carried : opensOn } };
}

/**
 * The run with its Money answer opened where no currency is saved: on AUD, or on the one it carries.
 *
 * It says so in the run (`openedCurrency`), because a first run can look like a second one later: a save
 * that stops half way leaves answers behind, and a tour's setup can be saved to an account that already
 * has some. The amounts were still typed beside this currency, so openMoneyOn keeps it.
 */
export function openMoneyFresh(run: OnboardingState): OnboardingState {
  if (run.capital?.baseCurrency) return { ...run, openedCurrency: run.openedCurrency ?? 'AUD' };
  return { ...run, openedCurrency: 'AUD', capital: { ...run.capital, baseCurrency: 'AUD' } };
}
