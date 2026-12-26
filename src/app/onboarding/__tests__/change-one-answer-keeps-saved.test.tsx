// @vitest-environment jsdom
/**
 * "Change my setup" must never write blanks over a saved answer (PR #351 hold). The Money and Alerts
 * questions used to open on the questionnaire's defaults, so Continue on an untouched screen posted
 * an empty capital (account), cleared the device's saved figure, and saved the default alert mode
 * over the reader's own. They now open on the saved answer and write only what the reader changed.
 */
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { loadAlertPrefs, saveAlertPrefsOnDevice } from '@/lib/alert-prefs';
import { loadLocalHoldings, saveLocalHoldings } from '@/lib/local-portfolio';
import { loadDemoCarryover, saveDemoCarryover } from '@/lib/demo-carryover';
import { createInitialOnboardingState, DEFAULT_ALERTS } from '@/lib/onboarding';
import { saveOnboardingProgress } from '@/lib/onboarding-progress';
import { loadOnboardingSummary, saveOnboardingSummary } from '@/lib/onboarding-summary';

let configured = false;
const replace = vi.fn();

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), replace }) }));
vi.mock('@/lib/supabase/client', () => ({
  isSupabaseConfigured: () => configured,
  createSupabaseBrowserClient: () => ({ auth: { updateUser: async () => ({ error: null }) } }),
}));

import OnboardingPage from '@/app/onboarding/page';

interface Write {
  method: string;
  url: string;
  body: Record<string, unknown>;
}
const writes: Write[] = [];
/**
 * What GET /api/onboarding answers for the signed-in account. `baseCurrency: null` is an account with
 * no currency saved; the key left out is a currency that could not be read.
 */
const NOTHING_SAVED = { ok: true, profile: null, capital: null, alerts: null, baseCurrency: null };
let account: Record<string, unknown> = { ...NOTHING_SAVED };

beforeEach(() => {
  const store = new Map<string, string>();
  Object.defineProperty(window, 'localStorage', {
    configurable: true,
    value: { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) },
  });
  configured = false;
  writes.length = 0;
  replace.mockClear();
  account = { ...NOTHING_SAVED };
  vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} });
  window.matchMedia = ((query: string) => ({ matches: false, media: query, addEventListener() {}, removeEventListener() {} })) as unknown as typeof window.matchMedia;
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    const method = init?.method ?? 'GET';
    if (method !== 'GET') writes.push({ method, url, body: JSON.parse(String(init?.body ?? '{}')) });
    const body = method === 'GET' && url === '/api/onboarding' ? account : { ok: true };
    return { ok: true, status: 200, json: async () => body };
  });
});

afterEach(() => {
  cleanup();
  document.cookie = 'lyra_demo=; path=/; max-age=0';
  vi.unstubAllGlobals();
  window.history.replaceState(null, '', '/');
});

const open = (beat: string) => {
  window.history.replaceState(null, '', `/onboarding?beat=${beat}&only=1`);
  return render(<OnboardingPage />);
};
// Found by its label: since V5-022 (#419) both money boxes share the hint "e.g. 5000", so the old
// placeholder "50,000" no longer names this one.
const cashBox = () => screen.findByLabelText(/^Cash available/) as Promise<HTMLInputElement>;
const pressContinue = async () => {
  fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
  await waitFor(() => expect(replace).toHaveBeenCalledWith('/'));
};
const setupWrites = () => writes.filter((write) => write.url === '/api/onboarding');
const currency = () => {
  const buttons = screen.getByRole('group', { name: 'Account currency' });
  return buttons.querySelector('[aria-pressed="true"]')?.textContent;
};
const finishMoney = async () => {
  fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
  expect(setupWrites()).toEqual([]);
  expect(replace).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'Done' }));
  await waitFor(() => expect(replace).toHaveBeenCalledWith('/'));
};

describe('Money to invest, opened from "Change my setup"', () => {
  it('on a device: opens on the saved figure, and an untouched Continue keeps it', async () => {
    saveOnboardingSummary({ onboarded: true, tradedBefore: 'yes', portfolioCount: 0, watchlistCount: 0, capital: { baseCurrency: 'NZD', cashAvailable: 25000 } });
    open('capital');
    expect((await cashBox()).value).toBe('NZ$25,000');
    expect(currency()).toBe('NZD');

    await finishMoney();
    expect(loadOnboardingSummary()?.capital).toEqual({ baseCurrency: 'NZD', cashAvailable: 25000 });
  });

  it('on a device: a changed figure is saved, and the fields left alone keep their values', async () => {
    saveOnboardingSummary({ onboarded: true, tradedBefore: 'yes', portfolioCount: 0, watchlistCount: 0, capital: { baseCurrency: 'NZD', cashAvailable: 25000, monthlyContribution: 500 } });
    open('capital');
    fireEvent.change(await cashBox(), { target: { value: '30000' } });

    await finishMoney();
    expect(loadOnboardingSummary()?.capital).toEqual({ baseCurrency: 'NZD', cashAvailable: 30000, monthlyContribution: 500 });
  });

  it('on an account: opens on the saved figure, and an untouched Continue posts nothing', async () => {
    configured = true;
    account = { ok: true, profile: null, capital: { baseCurrency: 'USD', cashAvailable: 80000, maxPositionSizePct: 10, simulationEnabled: false }, alerts: null };
    open('capital');
    expect((await cashBox()).value).toBe('US$80,000');
    expect(currency()).toBe('USD');

    await finishMoney();
    expect(setupWrites()).toEqual([]);
  });

  it('on an account: a change posts the whole saved answer with the change, never blanks', async () => {
    configured = true;
    account = { ok: true, profile: null, capital: { baseCurrency: 'USD', cashAvailable: 80000, maxPositionSizePct: 10, simulationEnabled: false }, alerts: null };
    open('capital');
    fireEvent.change(await cashBox(), { target: { value: '90000' } });

    await finishMoney();
    expect(setupWrites()).toHaveLength(1);
    expect(setupWrites()[0].body.capital).toEqual({ baseCurrency: 'USD', cashAvailable: 90000, maxPositionSizePct: 10, simulationEnabled: false });
    expect(setupWrites()[0].body.profile).toBeUndefined();
    expect(setupWrites()[0].body.alerts).toBeUndefined();
  });

  /** Opens the limits page, taps Clear outcome, then Done. */
  const clearOutcome = async () => {
    await cashBox();
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    expect((screen.getByRole('radio', { name: /Portfolio growth/ }) as HTMLInputElement).checked).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Clear outcome' }));
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    await waitFor(() => expect(replace).toHaveBeenCalledWith('/'));
  };

  it('on an account: a cleared outcome is sent as cleared (null), so the saved one does not come back', async () => {
    configured = true;
    account = { ok: true, profile: null, capital: { baseCurrency: 'USD', cashAvailable: 80000, primaryOutcome: 'portfolio_growth' }, alerts: null };
    open('capital');
    await clearOutcome();
    expect(setupWrites()).toHaveLength(1);
    expect(setupWrites()[0].body.capital).toEqual({ baseCurrency: 'USD', cashAvailable: 80000, primaryOutcome: null });
  });

  it('on a device: a cleared outcome is saved cleared, and the figures stay', async () => {
    saveOnboardingSummary({ onboarded: true, tradedBefore: 'yes', portfolioCount: 0, watchlistCount: 0, capital: { baseCurrency: 'NZD', cashAvailable: 25000, primaryOutcome: 'portfolio_growth' } });
    open('capital');
    await clearOutcome();
    expect(loadOnboardingSummary()?.capital?.primaryOutcome ?? null).toBeNull();
    expect(loadOnboardingSummary()?.capital).toMatchObject({ baseCurrency: 'NZD', cashAvailable: 25000 });
  });

  it('on an account: when the saved answer cannot be read, Continue is refused, and Try again opens on what was saved', async () => {
    configured = true;
    account = { ok: false, error: 'Could not read your saved answers.' };
    open('capital');
    fireEvent.change(await cashBox(), { target: { value: '1' } });
    expect(screen.getByRole('alert').textContent).toContain('Could not read your saved answers. Try again.');

    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    await new Promise((resolve) => setTimeout(resolve, 30));
    expect(writes).toEqual([]);
    expect(replace).not.toHaveBeenCalled();
    expect(screen.getByRole('alert').textContent).toContain('Could not read your saved answers. Try again.');

    account = { ok: true, profile: null, capital: { baseCurrency: 'USD', cashAvailable: 80000, simulationEnabled: false }, alerts: null, baseCurrency: 'USD' };
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(screen.queryByRole('alert')).toBeNull());
    expect((await cashBox()).value).toBe('US$80,000');
    expect(currency()).toBe('USD');

    await finishMoney();
    expect(setupWrites()).toEqual([]);
  });

  it('on an account with no money figures saved: opens on the saved currency, and Continue does not write AUD over it', async () => {
    configured = true;
    account = { ...NOTHING_SAVED, baseCurrency: 'USD' };
    open('capital');
    await cashBox();
    expect(currency()).toBe('USD');

    await finishMoney();
    for (const write of setupWrites()) expect((write.body.capital as Record<string, unknown>).baseCurrency).toBe('USD');
  });

  it('on an account with no money figures saved: a figure typed in is saved with the saved currency', async () => {
    configured = true;
    account = { ...NOTHING_SAVED, baseCurrency: 'USD' };
    open('capital');
    fireEvent.change(await cashBox(), { target: { value: '5000' } });

    await finishMoney();
    expect(setupWrites()).toHaveLength(1);
    expect(setupWrites()[0].body.capital).toEqual({ baseCurrency: 'USD', cashAvailable: 5000 });
  });

  it('when the currency cannot be read, none is shown, and a changed figure waits for the reader to pick one', async () => {
    configured = true;
    // Money figures read, the currency key left out: the currency read failed.
    account = { ok: true, profile: null, capital: { cashAvailable: 80000, simulationEnabled: false }, alerts: null };
    open('capital');
    const cash = await cashBox();
    // The saved figure is shown with no sign of its own: whose dollars they are is not known.
    expect(cash.value).toBe('80,000');
    expect(currency()).toBeUndefined();
    fireEvent.change(cash, { target: { value: '90000' } });
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    expect(screen.getByRole('alert').textContent).toBe('Your saved currency could not be read, so choose the one your amounts are in.');
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'AUD' }));
    expect(screen.queryByRole('button', { name: 'Done' })).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'USD' }));
    await finishMoney();
    expect(setupWrites()).toHaveLength(1);
    expect(setupWrites()[0].body.capital).toEqual({ baseCurrency: 'USD', cashAvailable: 90000, simulationEnabled: false });
  });

  it('when the currency cannot be read, a trade amount typed on the second screen goes back to ask for one', async () => {
    configured = true;
    account = { ok: true, profile: null, capital: { cashAvailable: 80000, simulationEnabled: true }, alerts: null };
    open('capital');
    await cashBox();
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    fireEvent.change(screen.getByLabelText('Default trade amount'), { target: { value: '200' } });
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    expect(screen.getByRole('alert').textContent).toContain('choose the one your amounts are in');
    expect(screen.getByRole('button', { name: 'Continue' })).toBeTruthy();
    expect(setupWrites()).toEqual([]);
  });

  it('when the currency cannot be read, an answer that is not an amount is saved without one', async () => {
    configured = true;
    account = { ok: true, profile: null, capital: { cashAvailable: 80000, simulationEnabled: false }, alerts: null };
    open('capital');
    await cashBox();
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    fireEvent.click(screen.getByRole('button', { name: '10%' }));
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    await waitFor(() => expect(replace).toHaveBeenCalledWith('/'));
    expect(setupWrites()[0].body.capital).toEqual({ cashAvailable: 80000, maxPositionSizePct: 10, simulationEnabled: false });
  });

  it('when the currency cannot be read, one the reader picks is saved', async () => {
    configured = true;
    account = { ok: true, profile: null, capital: { cashAvailable: 80000, simulationEnabled: false }, alerts: null };
    open('capital');
    await cashBox();
    fireEvent.click(screen.getByRole('button', { name: '4 more' }));
    fireEvent.click(screen.getByRole('button', { name: /NZD.*New Zealand dollar/ }));

    await finishMoney();
    expect(setupWrites()).toHaveLength(1);
    expect(setupWrites()[0].body.capital).toEqual({ baseCurrency: 'NZD', cashAvailable: 80000, simulationEnabled: false });
  });

  it('can pick AUD after an unread currency without editing cash', async () => {
    configured = true;
    account = { ok: true, profile: null, capital: { cashAvailable: 80000, simulationEnabled: false }, alerts: null };
    open('capital');
    await cashBox();
    fireEvent.click(screen.getByRole('button', { name: 'AUD' }));
    await finishMoney();
    expect(setupWrites()).toHaveLength(1);
    expect(setupWrites()[0].body.capital).toEqual({ baseCurrency: 'AUD', cashAvailable: 80000, simulationEnabled: false });
  });

  it('validates each step and keeps an explicit simulation choice with its amount', async () => {
    configured = true;
    open('capital');
    const cash = await cashBox();
    fireEvent.change(cash, { target: { value: '5,000 dollars' } });
    expect(screen.getByRole('alert').textContent).toBe('Numbers only.');
    expect(screen.getByRole('button', { name: 'Continue' }).hasAttribute('disabled')).toBe(true);
    fireEvent.change(cash, { target: { value: '5,000.75' } });
    fireEvent.change(screen.getByLabelText('Added each month'), { target: { value: '500' } });
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    fireEvent.click(screen.getByRole('button', { name: '10%' }));
    fireEvent.click(screen.getByRole('radio', { name: 'Dividend income' }));
    fireEvent.click(screen.getByRole('switch', { name: 'Enable portfolio simulations' }));
    fireEvent.change(screen.getByLabelText('Default trade amount'), { target: { value: '-200' } });
    expect(screen.getByRole('button', { name: 'Done' }).hasAttribute('disabled')).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    expect((await cashBox()).value).toBe('A$5,000.75');
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    fireEvent.change(screen.getByLabelText('Default trade amount'), { target: { value: '200' } });
    expect(setupWrites()).toEqual([]);
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    await waitFor(() => expect(replace).toHaveBeenCalledWith('/'));
    expect(setupWrites()[0].body.capital).toEqual({
      cashAvailable: 5000.75, monthlyContribution: 500, baseCurrency: 'AUD', simulationEnabled: true,
      defaultTradeAmount: 200, primaryOutcome: 'dividend_income', maxPositionSizePct: 10,
    });
  });

  it('a first answer (nothing saved yet) is still saved as shown', async () => {
    configured = true;
    open('capital');
    await cashBox();

    await finishMoney();
    expect(setupWrites()).toHaveLength(1);
    expect(setupWrites()[0].body.capital).toEqual({ baseCurrency: 'AUD' });
  });
});

/**
 * A blanked figure used to come back on an account: a blank is dropped from what is sent, and the endpoint
 * keeps a figure it is not sent. The endpoint below keeps that rule, and clears a figure sent as null.
 */
describe.each(['an account', 'a device'])('a saved figure blanked on %s', (where) => {
  const SAVED = { baseCurrency: 'AUD', cashAvailable: 25000, monthlyContribution: 500, maxPositionSizePct: 10, simulationEnabled: false };
  /** `all`: nothing is saved. `currency`: the figures are saved, then the currency is not (an account only). */
  let fails: 'no' | 'all' | 'currency' = 'no';
  const onAccount = where === 'an account';
  const savedNow = () => (onAccount ? account.capital : loadOnboardingSummary()?.capital);

  beforeEach(() => {
    fails = 'no';
    if (!onAccount) {
      saveOnboardingSummary({ onboarded: true, tradedBefore: 'yes', portfolioCount: 0, watchlistCount: 0, capital: SAVED });
      const store = window.localStorage;
      Object.defineProperty(window, 'localStorage', {
        configurable: true,
        value: {
          getItem: (key: string) => store.getItem(key),
          removeItem: (key: string) => store.removeItem(key),
          setItem: (key: string, value: string) => {
            if (fails === 'all') throw new Error('storage is full');
            store.setItem(key, value);
          },
        },
      });
      return;
    }
    configured = true;
    account = { ok: true, profile: null, capital: SAVED, alerts: null, baseCurrency: 'AUD' };
    vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
      const answer = (status: number, body: object) => ({ ok: status === 200, status, json: async () => body });
      if (url !== '/api/onboarding') return answer(200, { ok: true });
      if (init?.method !== 'POST') return answer(200, account);
      const body = JSON.parse(String(init.body)) as { capital: Record<string, unknown> };
      writes.push({ method: 'POST', url, body });
      if (fails === 'all') return answer(500, { ok: false, error: 'down' });
      const after = Object.entries({ ...(account.capital as object), ...body.capital }).filter(([, value]) => value !== null);
      account = { ...account, capital: Object.fromEntries(after) };
      return fails === 'currency' ? answer(400, { ok: false, error: 'Could not save your currency.' }) : answer(200, { ok: true });
    });
  });

  const blankCash = async () => fireEvent.change(await cashBox(), { target: { value: '' } });
  const toLimits = () => fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
  const done = () => fireEvent.click(screen.getByRole('button', { name: 'Done' }));

  it('cash blanked is cleared and stays cleared, and the other figures are left as they were', async () => {
    open('capital');
    await blankCash();
    await finish();
    expect(savedNow()).toEqual({ baseCurrency: 'AUD', monthlyContribution: 500, maxPositionSizePct: 10, simulationEnabled: false });

    cleanup();
    open('capital');
    expect((await cashBox()).value).toBe('');
    expect((screen.getByLabelText('Added each month') as HTMLInputElement).value).toBe('A$500');
  });

  it('the maximum position size turned off is cleared, and the money figures are left as they were', async () => {
    open('capital');
    await cashBox();
    toLimits();
    fireEvent.click(screen.getByRole('button', { name: '10%' }));
    done();
    await waitFor(() => expect(replace).toHaveBeenCalledWith('/'));
    expect(savedNow()).toEqual({ baseCurrency: 'AUD', cashAvailable: 25000, monthlyContribution: 500, simulationEnabled: false });
  });

  it('when it does not save, the message says the figure is still saved, and a second Done clears it', async () => {
    open('capital');
    await blankCash();
    fails = 'all';
    toLimits();
    done();
    expect((await screen.findByRole('alert')).textContent).toBe('That did not save, so cash available is still A$25,000 - check your connection and tap Done again.');
    expect(savedNow()).toEqual(SAVED);
    expect(replace).not.toHaveBeenCalled();

    // The reader is on the second screen, where the cash box is not shown. Done again, once saving
    // works, sends the clear again: nothing is typed in between.
    fails = 'no';
    done();
    await waitFor(() => expect(replace).toHaveBeenCalledWith('/'));
    expect(savedNow()).not.toHaveProperty('cashAvailable');
  });

  it.runIf(onAccount)('when only the currency does not save, the cleared figure is not said to be saved', async () => {
    open('capital');
    await blankCash();
    fails = 'currency';
    toLimits();
    done();
    expect((await screen.findByRole('alert')).textContent).toMatch(/^We could not save your capital\./);
    expect((await cashBox()).value).toBe('');
  });

  it.runIf(onAccount)('only the blanked figure is sent as cleared', async () => {
    open('capital');
    await blankCash();
    await finish();
    expect(setupWrites()).toHaveLength(1);
    expect(setupWrites()[0].body.capital).toEqual({ ...SAVED, cashAvailable: null });
  });

  /** Continue, then Done, on either store. */
  const finish = async () => {
    toLimits();
    done();
    await waitFor(() => expect(replace).toHaveBeenCalledWith('/'));
  };
});

describe('Alerts, opened from "Change my setup"', () => {
  const savedAlerts = { ...DEFAULT_ALERTS, strongSetupAlerts: false, watchlistTriggerAlerts: false, portfolioRiskAlerts: false, pushEnabled: false, dailyDigest: true };

  it('opens on the saved choices, and an untouched Continue keeps them and the saved alert mode', async () => {
    configured = true;
    account = { ok: true, profile: null, capital: null, alerts: savedAlerts };
    saveAlertPrefsOnDevice({ mode: 'muted' });
    open('alerts');
    const strong = (await screen.findByRole('switch', { name: /Strong setup/i })) as HTMLElement;
    expect(strong.getAttribute('aria-checked')).toBe('false');

    await pressContinue();
    expect(setupWrites()).toEqual([]);
    expect(writes.filter((write) => write.url === '/api/notifications')).toEqual([]);
    expect(loadAlertPrefs().mode).toBe('muted');
  });

  it('a change that leaves the alert mode where it was saves the choices and keeps the saved mode', async () => {
    configured = true;
    account = { ok: true, profile: null, capital: null, alerts: { ...DEFAULT_ALERTS, pushEnabled: false } };
    saveAlertPrefsOnDevice({ mode: 'custom' });
    open('alerts');
    fireEvent.click(await screen.findByRole('switch', { name: /Macro/i }));

    await pressContinue();
    expect(setupWrites()).toHaveLength(1);
    expect((setupWrites()[0].body.alerts as Record<string, unknown>).macroAlerts).toBe(true);
    expect(setupWrites()[0].body.capital).toBeUndefined();
    expect(loadAlertPrefs().mode).toBe('custom');
  });
});

describe('Alerts on a browser that has not granted Push', () => {
  // jsdom has no Notification, so this browser cannot be granted Push and the switch opens as off.
  it('saving another switch writes Push back as it was saved, not this browser\'s "off"', async () => {
    configured = true;
    account = { ...NOTHING_SAVED, alerts: { ...DEFAULT_ALERTS, pushEnabled: true } };
    open('alerts');
    expect((await screen.findByRole('switch', { name: /iPhone push alerts/i })).getAttribute('aria-checked')).toBe('false');
    fireEvent.click(screen.getByRole('switch', { name: /Macro/i }));

    await pressContinue();
    expect(setupWrites()).toHaveLength(1);
    const sent = setupWrites()[0].body.alerts as Record<string, unknown>;
    expect(sent.macroAlerts).toBe(true);
    expect(sent.pushEnabled).toBe(true);
  });

  it('Push saved as off stays off', async () => {
    configured = true;
    account = { ...NOTHING_SAVED, alerts: { ...DEFAULT_ALERTS, pushEnabled: false } };
    open('alerts');
    fireEvent.click(await screen.findByRole('switch', { name: /Macro/i }));

    await pressContinue();
    expect((setupWrites()[0].body.alerts as Record<string, unknown>).pushEnabled).toBe(false);
  });

  it('on the demo tour: a carried Push choice is kept when another switch is saved', async () => {
    configured = true;
    document.cookie = 'lyra_demo=1; path=/';
    saveDemoCarryover({ ...createInitialOnboardingState('full_setup'), alerts: { ...DEFAULT_ALERTS, pushEnabled: true }, skipped: ['alerts', 'capital'] }, '2026-12-11T00:00:00Z');
    open('alerts');
    fireEvent.click(await screen.findByRole('switch', { name: /Macro/i }));

    await pressContinue();
    expect(setupWrites()).toEqual([]);
    expect(loadDemoCarryover()?.alerts).toMatchObject({ macroAlerts: true, pushEnabled: true });
    // Answered here, so sign-up saves it and Home does not ask again. The other one still waits.
    expect(loadDemoCarryover()?.skipped).toEqual(['capital']);
  });
});

describe('Alerts when the saved choices cannot be read', () => {
  it('refuses Continue after a switch is touched, writes nothing, and Try again opens on the saved choices', async () => {
    configured = true;
    account = { ok: false, error: 'Could not read your saved answers.' };
    open('alerts');
    fireEvent.click(await screen.findByRole('switch', { name: /Macro/i }));
    expect(screen.getByRole('alert').textContent).toContain('Could not read your saved answers. Try again.');

    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    await new Promise((resolve) => setTimeout(resolve, 30));
    expect(writes).toEqual([]);
    expect(replace).not.toHaveBeenCalled();

    account = { ...NOTHING_SAVED, alerts: { ...DEFAULT_ALERTS, strongSetupAlerts: false, pushEnabled: false } };
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(screen.queryByRole('alert')).toBeNull());
    expect(screen.getByRole('switch', { name: /Strong setup/i }).getAttribute('aria-checked')).toBe('false');
    // The switch touched before the read worked is back on what was saved.
    expect(screen.getByRole('switch', { name: /Macro/i }).getAttribute('aria-checked')).toBe(String(DEFAULT_ALERTS.macroAlerts));

    await pressContinue();
    expect(setupWrites()).toEqual([]);
  });
});

describe('one question from "Change my setup"', () => {
  const savedHolding = { symbol: 'NVDA', quantity: 8, averageBuyPrice: 105.5, purchaseDate: '2025-03-05', brokerageFee: 4.5, notes: 'Long-term' };

  it('shows the saved holding and keeps it when continuing without additions', async () => {
    saveLocalHoldings([savedHolding]);
    open('holdings');
    const saved = await screen.findByRole('region', { name: 'Saved holdings' });
    expect(saved.textContent).toContain('NVDA');
    expect(screen.queryByText(/No holdings yet/)).toBeNull();
    expect(screen.getByRole('link', { name: 'Edit saved holdings in Portfolio' }).getAttribute('href')).toBe('/portfolio');
    expect(screen.queryByLabelText('Shares of NVDA')).toBeNull();

    await pressContinue();
    expect(window.location.search).toBe('?beat=holdings&only=1');
    expect(loadLocalHoldings()).toEqual([savedHolding]);
    expect(writes.filter(({ url }) => url === '/api/portfolio')).toEqual([]);
  });

  it('skips the replay without saving an edited draft or changing the saved holding', async () => {
    saveLocalHoldings([savedHolding]);
    saveOnboardingProgress({
      state: { ...createInitialOnboardingState('full_setup'), portfolio: [{ symbol: 'MSFT', quantity: 2, averageBuyPrice: 300 }] },
      currentStep: 5,
      phase: 'questionnaire',
      savedAt: '2026-12-11T00:00:00Z',
    });
    open('holdings');
    fireEvent.change(await screen.findByLabelText('Shares of MSFT'), { target: { value: '5' } });
    fireEvent.click(screen.getByRole('button', { name: 'Skip for now' }));

    await waitFor(() => expect(replace).toHaveBeenCalledWith('/'));
    expect(loadLocalHoldings()).toEqual([savedHolding]);
    expect(writes.filter(({ url }) => url === '/api/portfolio')).toEqual([]);
  });
});
