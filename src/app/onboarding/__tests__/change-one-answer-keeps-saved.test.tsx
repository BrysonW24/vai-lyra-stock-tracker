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
import { DEFAULT_ALERTS } from '@/lib/onboarding';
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
/** What GET /api/onboarding answers for the signed-in account. */
let account: Record<string, unknown> = { ok: true, profile: null, capital: null, alerts: null };

beforeEach(() => {
  const store = new Map<string, string>();
  Object.defineProperty(window, 'localStorage', {
    configurable: true,
    value: { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) },
  });
  configured = false;
  writes.length = 0;
  replace.mockClear();
  account = { ok: true, profile: null, capital: null, alerts: null };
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
  vi.unstubAllGlobals();
  window.history.replaceState(null, '', '/');
});

const open = (beat: string) => {
  window.history.replaceState(null, '', `/onboarding?beat=${beat}&only=1`);
  return render(<OnboardingPage />);
};
const cashBox = () => screen.findByPlaceholderText('50,000') as Promise<HTMLInputElement>;
const pressContinue = async () => {
  fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
  await waitFor(() => expect(replace).toHaveBeenCalledWith('/'));
};
const setupWrites = () => writes.filter((write) => write.url === '/api/onboarding');

describe('Money to invest, opened from "Change my setup"', () => {
  it('on a device: opens on the saved figure, and an untouched Continue keeps it', async () => {
    saveOnboardingSummary({ onboarded: true, tradedBefore: 'yes', portfolioCount: 0, watchlistCount: 0, capital: { baseCurrency: 'NZD', cashAvailable: 25000 } });
    open('capital');
    expect((await cashBox()).value).toBe('25,000');
    expect((screen.getByRole('combobox', { name: /Account currency/ }) as HTMLSelectElement).value).toBe('NZD');

    await pressContinue();
    expect(loadOnboardingSummary()?.capital).toEqual({ baseCurrency: 'NZD', cashAvailable: 25000 });
  });

  it('on a device: a changed figure is saved, and the fields left alone keep their values', async () => {
    saveOnboardingSummary({ onboarded: true, tradedBefore: 'yes', portfolioCount: 0, watchlistCount: 0, capital: { baseCurrency: 'NZD', cashAvailable: 25000, monthlyContribution: 500 } });
    open('capital');
    fireEvent.change(await cashBox(), { target: { value: '30000' } });

    await pressContinue();
    expect(loadOnboardingSummary()?.capital).toEqual({ baseCurrency: 'NZD', cashAvailable: 30000, monthlyContribution: 500 });
  });

  it('on an account: opens on the saved figure, and an untouched Continue posts nothing', async () => {
    configured = true;
    account = { ok: true, profile: null, capital: { baseCurrency: 'USD', cashAvailable: 80000, maxPositionSizePct: 10, simulationEnabled: false }, alerts: null };
    open('capital');
    expect((await cashBox()).value).toBe('80,000');
    expect((screen.getByRole('combobox', { name: /Account currency/ }) as HTMLSelectElement).value).toBe('USD');

    await pressContinue();
    expect(setupWrites()).toEqual([]);
  });

  it('on an account: a change posts the whole saved answer with the change, never blanks', async () => {
    configured = true;
    account = { ok: true, profile: null, capital: { baseCurrency: 'USD', cashAvailable: 80000, maxPositionSizePct: 10, simulationEnabled: false }, alerts: null };
    open('capital');
    fireEvent.change(await cashBox(), { target: { value: '90000' } });

    await pressContinue();
    expect(setupWrites()).toHaveLength(1);
    expect(setupWrites()[0].body.capital).toEqual({ baseCurrency: 'USD', cashAvailable: 90000, maxPositionSizePct: 10, simulationEnabled: false });
    expect(setupWrites()[0].body.profile).toBeUndefined();
    expect(setupWrites()[0].body.alerts).toBeUndefined();
  });

  it('on an account: when the saved answer cannot be read, an untouched Continue posts nothing', async () => {
    configured = true;
    account = { ok: false, error: 'Could not read your saved answers.' };
    open('capital');
    await cashBox();

    await pressContinue();
    expect(setupWrites()).toEqual([]);
  });

  it('a first answer (nothing saved yet) is still saved as shown', async () => {
    configured = true;
    open('capital');
    await cashBox();

    await pressContinue();
    expect(setupWrites()).toHaveLength(1);
    expect(setupWrites()[0].body.capital).toEqual({ baseCurrency: 'AUD' });
  });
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

describe('one question from "Change my setup"', () => {
  it('ends after the picked question instead of walking on to the next', async () => {
    saveLocalHoldings([{ symbol: 'BHP.AX', quantity: 10, averageBuyPrice: 40.5 }]);
    open('holdings');
    await screen.findByText('Adding a ticker you already hold replaces its shares and price.');
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));

    await waitFor(() => expect(replace).toHaveBeenCalledWith('/'));
    expect(window.location.search).toBe('?beat=holdings&only=1');
    expect(loadLocalHoldings().map((holding) => holding.symbol)).toEqual(['BHP.AX']);
  });
});
