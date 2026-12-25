// @vitest-environment jsdom
/**
 * Running setup a second time must never destroy what is saved (board row 494).
 *
 * The questionnaire starts every run from blanks. Its finish step used to write those blanks as the
 * truth: the device's book and watchlist were replaced by the questionnaire's (often empty) lists,
 * the saved answers and money figures by this run's defaults, the alert mode by the default one, and
 * on an account the whole book by whatever was typed. Each test below finishes a second run and
 * reads what is left.
 */
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { loadAlertPrefs, saveAlertPrefsOnDevice } from '@/lib/alert-prefs';
import { loadDemoCarryover, saveDemoCarryover } from '@/lib/demo-carryover';
import { loadLocalHoldings, saveLocalHoldings } from '@/lib/local-portfolio';
import { loadLocalWatchlist, saveLocalWatchlist } from '@/lib/local-watchlist';
import { createInitialOnboardingState, DEFAULT_ALERTS, type OnboardingState } from '@/lib/onboarding';
import { loadOnboardingProgress, saveOnboardingProgress } from '@/lib/onboarding-progress';
import { loadOnboardingSummary, saveOnboardingSummary, type OnboardingSummary } from '@/lib/onboarding-summary';

let configured = false;
/** Whether the signed-in account carries the "finished setup" mark. */
let accountOnboarded = false;
const updateUser = vi.fn(async () => ({ error: null }));

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn() }) }));
vi.mock('@/lib/supabase/client', () => ({
  isSupabaseConfigured: () => configured,
  createSupabaseBrowserClient: () => ({
    auth: {
      updateUser,
      getSession: async () => ({ data: { session: { user: { user_metadata: { onboarded: accountOnboarded } } } } }),
    },
  }),
}));

import OnboardingPage from '@/app/onboarding/page';

interface Write {
  method: string;
  url: string;
  body: Record<string, unknown>;
}
const writes: Write[] = [];
/** What GET /api/onboarding answers: the account's saved profile. */
let savedProfile: Record<string, unknown> | null = null;
/** The tickers the account's book holds. Null: the page cannot read the book (the endpoint still can). */
let heldOnAccount: string[] = [];
let bookReadable = true;
/** The account's saved currency (profiles.base_currency), written as the endpoint writes it: only when one is sent. */
let accountCurrency: string | null = null;
/** False when the endpoint could not read that currency: it leaves the key out of its answer. */
let currencyReadable = true;

const SAVED: OnboardingSummary = {
  onboarded: true,
  tradedBefore: 'yes',
  portfolioCount: 2,
  watchlistCount: 1,
  experienceLevel: 'advanced',
  riskComfort: 'conservative',
  profile: { tradedBefore: 'yes', experienceLevel: 'advanced', riskComfort: 'conservative' },
  capital: { baseCurrency: 'NZD', cashAvailable: 25000 },
};
const BOOK = [
  { symbol: 'BHP.AX', quantity: 10, averageBuyPrice: 40.5 },
  { symbol: 'CBA.AX', quantity: 3, averageBuyPrice: 90 },
];

beforeEach(() => {
  const store = new Map<string, string>();
  Object.defineProperty(window, 'localStorage', {
    configurable: true,
    value: { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) },
  });
  configured = false;
  accountOnboarded = false;
  savedProfile = null;
  heldOnAccount = [];
  bookReadable = true;
  accountCurrency = null;
  currencyReadable = true;
  writes.length = 0;
  updateUser.mockClear();
  document.cookie = 'lyra_onboarded=; path=/; max-age=0';
  vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} });
  window.matchMedia = ((query: string) => ({ matches: false, media: query, addEventListener() {}, removeEventListener() {} })) as unknown as typeof window.matchMedia;
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    const method = init?.method ?? 'GET';
    if (method !== 'GET') writes.push({ method, url, body: JSON.parse(String(init?.body ?? '{}')) });
    if (method === 'POST' && url === '/api/onboarding') {
      const sent = (JSON.parse(String(init?.body ?? '{}')).capital ?? {}) as { baseCurrency?: string };
      if (sent.baseCurrency) accountCurrency = sent.baseCurrency;
    }
    if (method === 'GET' && url === '/api/onboarding') return { ok: true, status: 200, json: async () => ({ ok: true, profile: savedProfile, ...(currencyReadable ? { baseCurrency: accountCurrency } : {}) }) };
    if (method === 'GET' && url === '/api/portfolio') {
      return { ok: bookReadable, status: bookReadable ? 200 : 500, json: async () => (bookReadable ? { ok: true, held: heldOnAccount } : { ok: false }) };
    }
    if (method === 'PUT' && url === '/api/portfolio') {
      // The endpoint's own rule: a held ticker is left alone and named back, the others are added.
      const sent = (JSON.parse(String(init?.body)).holdings as Array<{ symbol: string }>).map((holding) => holding.symbol);
      const alreadyHeld = sent.filter((symbol) => heldOnAccount.includes(symbol));
      const added = sent.filter((symbol) => !heldOnAccount.includes(symbol));
      heldOnAccount = [...heldOnAccount, ...added];
      return { ok: true, status: 200, json: async () => ({ ok: true, inserted: added.length, skipped: [], added, alreadyHeld }) };
    }
    return { ok: true, status: 200, json: async () => ({ ok: true, inserted: 1, skipped: [] }) };
  });
});

afterEach(() => {
  cleanup();
  document.cookie = 'lyra_demo=; path=/; max-age=0';
  vi.unstubAllGlobals();
  delete (navigator as unknown as Record<string, unknown>).serviceWorker;
  window.history.replaceState(null, '', '/');
});

/** Opens the questionnaire on its last step with `typed` as everything this run entered, and finishes it. */
async function finishRun(typed: Partial<OnboardingState> = {}) {
  saveOnboardingProgress({
    state: { ...createInitialOnboardingState('full_setup'), completedSteps: [1, 2, 3, 4, 5, 6, 7, 8], ...typed },
    currentStep: 9,
    phase: 'questionnaire',
    savedAt: '2026-12-10T00:00:00Z',
  });
  // Plain /onboarding resumes the saved checkpoint. (`?replay=1` is "Change my setup", which since
  // #351 opens the list of single questions, not the whole flow.) A full second run still happens
  // when a run is resumed, or when an account's browser does not carry the finished mark.
  window.history.replaceState(null, '', '/onboarding');
  render(<OnboardingPage />);
  fireEvent.click(await screen.findByText('Open command centre'));
}
/** A browser that has granted Push: a service worker, a push manager and a granted Notification. */
function grantPush() {
  Object.defineProperty(navigator, 'serviceWorker', { configurable: true, value: {} });
  vi.stubGlobal('PushManager', class {});
  vi.stubGlobal('Notification', { permission: 'granted' });
}
const finishedOnDevice = () => waitFor(() => expect(document.cookie).toContain('lyra_onboarded=1'));
const finishedOnAccount = () => waitFor(() => expect(updateUser).toHaveBeenCalled());
const to = (url: string) => writes.filter((write) => write.url === url);

describe('a second run of setup on a device (Solo)', () => {
  beforeEach(() => {
    saveLocalHoldings(BOOK);
    saveLocalWatchlist([{ symbol: 'AMD' }]);
    saveOnboardingSummary(SAVED);
    saveAlertPrefsOnDevice({ mode: 'quiet' });
  });

  it('finished with nothing typed: the saved book of two holdings and the watchlist survive', async () => {
    await finishRun();
    await finishedOnDevice();
    expect(loadLocalHoldings()).toEqual(BOOK);
    expect(loadLocalWatchlist().map((item) => item.symbol)).toEqual(['AMD']);
  });

  it('finished with one holding typed: the book ends with three', async () => {
    await finishRun({ portfolio: [{ symbol: 'NVDA', quantity: 2, averageBuyPrice: 100 }] });
    await finishedOnDevice();
    expect(loadLocalHoldings().map((holding) => holding.symbol)).toEqual(['BHP.AX', 'CBA.AX', 'NVDA']);
    expect(loadOnboardingSummary()?.portfolioCount).toBe(3);
  });

  it('a typed ticker already on this device keeps its saved shares and price; a new one is added', async () => {
    await finishRun({
      portfolio: [
        { symbol: 'BHP.AX', quantity: 999, averageBuyPrice: 1 },
        { symbol: 'NVDA', quantity: 2, averageBuyPrice: 100 },
      ],
    });
    await finishedOnDevice();
    const book = loadLocalHoldings();
    expect(book.find((holding) => holding.symbol === 'BHP.AX')).toMatchObject({ quantity: 10, averageBuyPrice: 40.5 });
    expect(book.map((holding) => holding.symbol)).toEqual(['BHP.AX', 'CBA.AX', 'NVDA']);
  });

  it('when the only typed ticker is already on this device, the book is not written at all', async () => {
    await finishRun({ portfolio: [{ symbol: 'CBA.AX', quantity: 999, averageBuyPrice: 1 }] });
    await finishedOnDevice();
    expect(loadLocalHoldings()).toEqual(BOOK);
  });

  it('the holdings step says a typed ticker is already on this device, asks for no figures, and lets the reader go on', async () => {
    saveOnboardingProgress({
      state: { ...createInitialOnboardingState('full_setup'), completedSteps: [1, 2, 3, 4], portfolio: [{ symbol: 'BHP.AX' }, { symbol: 'AMD', quantity: 2, averageBuyPrice: 100 }] },
      currentStep: 5,
      phase: 'questionnaire',
      savedAt: '2026-12-10T00:00:00Z',
    });
    window.history.replaceState(null, '', '/onboarding');
    render(<OnboardingPage />);

    const note = await screen.findByText('You already hold BHP.AX. Change it in Portfolio.');
    expect(note.className).toContain('text-xs');
    // One pair of boxes, for AMD: the ticker already on the device has none to fill in.
    expect(screen.getAllByPlaceholderText('Qty').filter((box) => !box.closest('.hidden'))).toHaveLength(1);
    expect((screen.getByRole('button', { name: 'Continue' }) as HTMLButtonElement).disabled).toBe(false);
  });

  it('finished with one watchlist name typed: it is added to the saved list', async () => {
    await finishRun({ watchlist: [{ symbol: 'MSFT' }] });
    await finishedOnDevice();
    expect(loadLocalWatchlist().map((item) => item.symbol)).toEqual(['AMD', 'MSFT']);
  });

  it('finished with nothing answered: the saved answers, money figures and alert mode are unchanged', async () => {
    await finishRun();
    await finishedOnDevice();
    const summary = loadOnboardingSummary();
    expect(summary?.profile).toEqual(SAVED.profile);
    expect(summary?.experienceLevel).toBe('advanced');
    expect(summary?.riskComfort).toBe('conservative');
    expect(summary?.capital).toEqual(SAVED.capital);
    expect(summary?.portfolioCount).toBe(2);
    expect(loadAlertPrefs().mode).toBe('quiet');
  });

  it('an outcome cleared this run is saved cleared, not brought back from the saved answer', async () => {
    saveOnboardingSummary({ ...SAVED, capital: { ...SAVED.capital, primaryOutcome: 'portfolio_growth' } });
    await finishRun({ capital: { primaryOutcome: null } });
    await finishedOnDevice();
    expect(loadOnboardingSummary()?.capital?.primaryOutcome ?? null).toBeNull();
  });

  it('one question answered this run changes that answer and keeps the others', async () => {
    await finishRun({ profile: { riskComfort: 'aggressive' } });
    await finishedOnDevice();
    expect(loadOnboardingSummary()?.profile).toEqual({ tradedBefore: 'yes', experienceLevel: 'advanced', riskComfort: 'aggressive' });
    expect(loadOnboardingSummary()?.capital).toEqual(SAVED.capital);
  });

  it('one money figure answered this run replaces its saved value, and the figures it did not touch survive', async () => {
    const savedMoney = { baseCurrency: 'NZD', cashAvailable: 25000, monthlyContribution: 500, maxPositionSizePct: 10, simulationEnabled: true, defaultTradeAmount: 1000, primaryOutcome: 'portfolio_growth' };
    saveOnboardingSummary({ ...SAVED, capital: savedMoney });
    // The form fills in AUD by itself as the step opens; only the cash figure is this run's answer.
    await finishRun({ capital: { baseCurrency: 'AUD', cashAvailable: 30000 } });
    await finishedOnDevice();
    expect(loadOnboardingSummary()?.capital).toEqual({ ...savedMoney, cashAvailable: 30000 });
  });

  it('a currency picked this run replaces the saved one, with the saved figures kept', async () => {
    await finishRun({ capital: { baseCurrency: 'USD', monthlyContribution: 800 } });
    await finishedOnDevice();
    expect(loadOnboardingSummary()?.capital).toEqual({ baseCurrency: 'USD', cashAvailable: 25000, monthlyContribution: 800 });
  });
});

describe('a second run on the guest tour (lyra_demo=1 on a deploy with accounts)', () => {
  // The tour keeps its setup on the device and carries it to sign-up, which loads it into the new
  // account. Money reopens on the carried answer, so a second run must add to it, never replace it.
  const carriedMoney = { baseCurrency: 'NZD', cashAvailable: 25000, monthlyContribution: 500, maxPositionSizePct: 10, simulationEnabled: true, defaultTradeAmount: 1000, primaryOutcome: 'portfolio_growth' };
  const onTheTour = () => {
    configured = true;
    document.cookie = 'lyra_demo=1; path=/';
    saveOnboardingSummary({ ...SAVED, capital: carriedMoney });
    saveDemoCarryover({ ...createInitialOnboardingState('full_setup'), capital: carriedMoney } as OnboardingState, '2026-12-11T00:00:00Z');
  };

  it('one money figure answered this run replaces its carried value, and the carried figures and currency survive', async () => {
    onTheTour();
    // The form fills in AUD by itself as the step opens; only the cash figure is this run's answer.
    await finishRun({ capital: { baseCurrency: 'AUD', cashAvailable: 30000 } });
    await finishedOnDevice();
    expect(loadDemoCarryover()?.capital).toEqual({ ...carriedMoney, cashAvailable: 30000 });
    // Nothing reaches an account on the tour.
    expect(to('/api/onboarding')).toEqual([]);
  });

  it('a currency picked this run replaces the carried one, with the carried figures kept', async () => {
    onTheTour();
    await finishRun({ capital: { baseCurrency: 'USD', monthlyContribution: 800 } });
    await finishedOnDevice();
    expect(loadDemoCarryover()?.capital).toEqual({ ...carriedMoney, baseCurrency: 'USD', monthlyContribution: 800 });
  });
});

describe('a first run on a device', () => {
  it('keeps holdings added while looking around, when setup is finished with nothing typed', async () => {
    saveLocalHoldings(BOOK);
    await finishRun();
    await finishedOnDevice();
    expect(loadLocalHoldings()).toEqual(BOOK);
  });

  it('still saves what was entered', async () => {
    await finishRun({ portfolio: [{ symbol: 'NVDA', quantity: 2, averageBuyPrice: 100 }], profile: { riskComfort: 'balanced' }, capital: { baseCurrency: 'AUD' } });
    await finishedOnDevice();
    expect(loadLocalHoldings().map((holding) => holding.symbol)).toEqual(['NVDA']);
    expect(loadOnboardingSummary()).toMatchObject({ onboarded: true, portfolioCount: 1, riskComfort: 'balanced', capital: { baseCurrency: 'AUD' } });
    // Solo delivers nothing in the background, and a first run with no preference seeds Muted.
    expect(loadAlertPrefs().mode).toBe('muted');
    expect(to('/api/notifications')).toEqual([]);
  });
});

describe('a second run of setup on an account', () => {
  beforeEach(() => {
    configured = true;
    accountOnboarded = true;
    savedProfile = { riskComfort: 'conservative', experienceLevel: 'advanced' };
    saveAlertPrefsOnDevice({ mode: 'muted' });
  });

  it('finished with nothing typed: no holdings, answers or alert choices are sent, and the alert mode stays', async () => {
    await finishRun();
    await finishedOnAccount();
    expect(to('/api/portfolio')).toEqual([]);
    expect(to('/api/onboarding')).toEqual([]);
    expect(to('/api/notifications')).toEqual([]);
    expect(loadAlertPrefs().mode).toBe('muted');
  });

  it('finished with one holding typed: only that holding is sent, to the endpoint that adds', async () => {
    await finishRun({ portfolio: [{ symbol: 'NVDA', quantity: 2, averageBuyPrice: 100 }] });
    await finishedOnAccount();
    expect(to('/api/portfolio')).toHaveLength(1);
    expect(to('/api/portfolio')[0].method).toBe('PUT');
    expect((to('/api/portfolio')[0].body.holdings as unknown[]).length).toBe(1);
    expect(to('/api/onboarding')).toEqual([]);
  });

  it('a typed ticker the account already holds is not sent, so its lots are left alone; the new one is', async () => {
    heldOnAccount = ['NVDA'];
    await finishRun({
      portfolio: [
        { symbol: 'NVDA', quantity: 1, averageBuyPrice: 500 },
        { symbol: 'AMD', quantity: 2, averageBuyPrice: 100 },
      ],
    });
    await finishedOnAccount();
    expect(to('/api/portfolio')).toHaveLength(1);
    expect((to('/api/portfolio')[0].body.holdings as Array<{ symbol: string }>).map((holding) => holding.symbol)).toEqual(['AMD']);
  });

  it('when the only typed ticker is already held, nothing is sent to the book at all', async () => {
    heldOnAccount = ['NVDA'];
    await finishRun({ portfolio: [{ symbol: 'NVDA', quantity: 1, averageBuyPrice: 500 }] });
    await finishedOnAccount();
    expect(to('/api/portfolio')).toEqual([]);
  });

  it('when the book cannot be read, the endpoint leaves the held ticker alone and the reader is told before finishing', async () => {
    heldOnAccount = ['NVDA'];
    bookReadable = false;
    await finishRun({
      portfolio: [
        { symbol: 'NVDA', quantity: 1, averageBuyPrice: 500 },
        { symbol: 'AMD', quantity: 2, averageBuyPrice: 100 },
      ],
    });
    const notice = await screen.findByRole('alert');
    expect(notice.textContent).toContain('You already hold NVDA, so it was left as it is. Change it in Portfolio.');
    expect(updateUser).not.toHaveBeenCalled();

    // The second tap finishes, and sends neither the held ticker nor the one already added.
    fireEvent.click(screen.getByText('Open command centre'));
    await finishedOnAccount();
    expect(to('/api/portfolio')).toHaveLength(1);
  });

  it('the holdings step says a typed ticker is already held, asks for no figures, and lets the reader go on', async () => {
    heldOnAccount = ['NVDA'];
    saveOnboardingProgress({
      state: { ...createInitialOnboardingState('full_setup'), completedSteps: [1, 2, 3, 4], portfolio: [{ symbol: 'NVDA' }, { symbol: 'AMD', quantity: 2, averageBuyPrice: 100 }] },
      currentStep: 5,
      phase: 'questionnaire',
      savedAt: '2026-12-10T00:00:00Z',
    });
    window.history.replaceState(null, '', '/onboarding');
    render(<OnboardingPage />);

    const note = await screen.findByText('You already hold NVDA. Change it in Portfolio.');
    expect(note.className).toContain('text-xs');
    // One pair of boxes, for AMD: the held ticker has none to fill in.
    expect(screen.getAllByPlaceholderText('Qty').filter((box) => !box.closest('.hidden'))).toHaveLength(1);
    expect((screen.getByRole('button', { name: 'Continue' }) as HTMLButtonElement).disabled).toBe(false);
  });

  it('a run that only switched Push off, on a browser that has granted it, saves that', async () => {
    grantPush();
    await finishRun({ alerts: { ...DEFAULT_ALERTS, pushEnabled: false } });
    await finishedOnAccount();
    expect(to('/api/onboarding')).toHaveLength(1);
    expect((to('/api/onboarding')[0].body.alerts as Record<string, unknown>).pushEnabled).toBe(false);
    expect(to('/api/onboarding')[0].body.profile).toBeUndefined();
  });

  it('the Push switch moved in the alerts step is saved, though the switch ends where the step opens', async () => {
    grantPush();
    saveOnboardingProgress({
      state: { ...createInitialOnboardingState('full_setup'), completedSteps: [1, 2, 3, 4, 5, 6, 7] },
      currentStep: 8,
      phase: 'questionnaire',
      savedAt: '2026-12-10T00:00:00Z',
    });
    window.history.replaceState(null, '', '/onboarding');
    render(<OnboardingPage />);
    const push = await screen.findByRole('switch', { name: /iPhone push alerts/i });
    expect(push.getAttribute('aria-checked')).toBe('true');
    fireEvent.click(push);
    await waitFor(() => expect(push.getAttribute('aria-checked')).toBe('false'));
    // Alerts is the last question, so Continue saves and goes home (rows 514, 523, 451: no summary screen).
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));

    await finishedOnAccount();
    expect((to('/api/onboarding')[0].body.alerts as Record<string, unknown>).pushEnabled).toBe(false);
  });

  it('another alert changed on a browser that has not granted Push: the choices are sent without Push', async () => {
    await finishRun({ alerts: { ...DEFAULT_ALERTS, pushEnabled: false, macroAlerts: true } });
    await finishedOnAccount();
    const sent = to('/api/onboarding')[0].body.alerts as Record<string, unknown>;
    expect(sent.macroAlerts).toBe(true);
    expect('pushEnabled' in sent).toBe(false);
  });

  it('one question answered: only that answer is sent, with no blanks, money or alert defaults', async () => {
    await finishRun({ profile: { riskComfort: 'aggressive', experienceLevel: undefined } });
    await finishedOnAccount();
    expect(to('/api/onboarding')).toHaveLength(1);
    const body = to('/api/onboarding')[0].body;
    expect(body.profile).toEqual({ riskComfort: 'aggressive' });
    expect(body.capital).toBeUndefined();
    expect(body.alerts).toBeUndefined();
    expect(body.strategy).toBeUndefined();
    expect(body.completionPct).toBeUndefined();
    expect(loadAlertPrefs().mode).toBe('muted');
  });

  it('an outcome cleared this run is sent as cleared (null), so the saved outcome is cleared', async () => {
    await finishRun({ capital: { primaryOutcome: null } });
    await finishedOnAccount();
    expect(to('/api/onboarding')).toHaveLength(1);
    expect(to('/api/onboarding')[0].body.capital).toHaveProperty('primaryOutcome', null);
  });

  it('is recognised by the saved answers alone, when the session does not carry the mark', async () => {
    accountOnboarded = false;
    await finishRun();
    await finishedOnAccount();
    expect(to('/api/onboarding')).toEqual([]);
  });
});

/** Opens the whole questionnaire on its Money step, with `typed` as what this run has entered so far. */
async function openMoney(typed: Partial<OnboardingState> = {}) {
  saveOnboardingProgress({
    state: { ...createInitialOnboardingState('full_setup'), completedSteps: [1, 2, 3, 4, 5, 6], ...typed },
    currentStep: 7,
    phase: 'questionnaire',
    savedAt: '2026-12-10T00:00:00Z',
  });
  return resume();
}
/** Opens the questionnaire where it was left, on Money, and gives its currency box. */
async function resume() {
  window.history.replaceState(null, '', '/onboarding');
  render(<OnboardingPage />);
  return currencyBox();
}
const currencyBox = async () => (await screen.findByRole('combobox', { name: /Account currency/ })) as HTMLSelectElement;
const typeCash = (amount: string) => fireEvent.change(screen.getByLabelText(/^Cash available/), { target: { value: amount } });
const pressContinue = () => fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
/** Money's Continue, then Continue on Alerts, the last question on an account, which saves and finishes. */
async function finishFromMoney() {
  pressContinue();
  // Alerts is drawn as Money goes; press its Continue once Money has gone, so there is one to press.
  await waitFor(() => expect(screen.queryByRole('combobox', { name: /Account currency/ })).toBeNull());
  fireEvent.click(await screen.findByRole('button', { name: 'Continue' }));
  await finishedOnAccount();
}
const moneySent = () => to('/api/onboarding')[0]?.body.capital as Record<string, unknown> | undefined;

describe('an amount is saved in the currency on screen: a second run on an account', () => {
  // Money used to open on the form's own AUD, whatever the account holds: a figure typed beside AUD
  // was then kept in the saved currency, or wrote that AUD over it.
  beforeEach(() => {
    configured = true;
    accountOnboarded = true;
    savedProfile = { riskComfort: 'conservative', experienceLevel: 'advanced' };
    accountCurrency = 'NZD';
  });

  it('Money opens on the saved NZD; cash typed alone is sent with no currency, so it is kept in NZD', async () => {
    expect((await openMoney()).value).toBe('NZD');
    typeCash('30000');
    await finishFromMoney();
    expect(moneySent()?.cashAvailable).toBe(30000);
    expect(moneySent()).not.toHaveProperty('baseCurrency');
    expect(accountCurrency).toBe('NZD');
  });

  it('a saved currency outside the six on offer is shown as it is, never as AUD', async () => {
    accountCurrency = 'JPY';
    expect((await openMoney()).value).toBe('JPY');
  });

  it('nothing typed: opening on NZD is not an answer, so nothing is sent', async () => {
    await openMoney();
    await finishFromMoney();
    expect(to('/api/onboarding')).toEqual([]);
  });

  it('AUD picked over the saved NZD is sent with the cash', async () => {
    fireEvent.change(await openMoney(), { target: { value: 'AUD' } });
    typeCash('30000');
    await finishFromMoney();
    expect(moneySent()).toMatchObject({ baseCurrency: 'AUD', cashAvailable: 30000 });
    expect(accountCurrency).toBe('AUD');
  });

  it('AUD picked, left and resumed: AUD is still shown, and is sent', async () => {
    fireEvent.change(await openMoney(), { target: { value: 'AUD' } });
    cleanup();
    expect((await resume()).value).toBe('AUD');
    await finishFromMoney();
    expect(moneySent()).toMatchObject({ baseCurrency: 'AUD' });
    expect(accountCurrency).toBe('AUD');
  });

  it('Money skipped, then opened again: it is back on the saved NZD', async () => {
    await openMoney();
    fireEvent.click(screen.getByRole('button', { name: 'Skip for now' }));
    await waitFor(() => expect(screen.queryByRole('combobox', { name: /Account currency/ })).toBeNull());
    fireEvent.click(screen.getByRole('button', { name: /Back/ }));
    expect((await currencyBox()).value).toBe('NZD');
  });

  it('a resumed run keeps an amount and the currency it was typed beside together, though the saved one has changed since', async () => {
    // Typed beside NZD, the currency Money opened on; the account has moved to USD on another device.
    accountCurrency = 'USD';
    await finishRun({ openedCurrency: 'NZD', capital: { baseCurrency: 'NZD', cashAvailable: 30000 } });
    await finishedOnAccount();
    expect(moneySent()).toEqual({ baseCurrency: 'NZD', cashAvailable: 30000 });
  });

  it('where Money never opened on the saved currency, an AUD may be the form\'s own: it is not sent, and NZD survives', async () => {
    await finishRun({ capital: { baseCurrency: 'AUD', cashAvailable: 30000 } });
    await finishedOnAccount();
    expect(moneySent()).toEqual({ cashAvailable: 30000 });
    expect(accountCurrency).toBe('NZD');
  });

  it('the same when the saved currency cannot be read at the end: no AUD is sent, and NZD survives', async () => {
    currencyReadable = false;
    await finishRun({ capital: { baseCurrency: 'AUD', cashAvailable: 30000 } });
    await finishedOnAccount();
    expect(moneySent()).toEqual({ cashAvailable: 30000 });
    expect(accountCurrency).toBe('NZD');
  });

  it('a saved currency that cannot be read: no AUD is shown, and an amount is not saved until one is picked', async () => {
    currencyReadable = false;
    const currency = await openMoney();
    expect(currency.value).toBe('');
    expect(screen.queryByText(/AUD \$/)).toBeNull();
    expect(screen.getByText(/^Your saved currency could not be read/).getAttribute('role')).toBeNull();
    typeCash('30000');
    pressContinue();
    expect((await screen.findByRole('alert')).textContent).toBe('Your saved currency could not be read, so choose the one your amounts are in.');
    expect(document.activeElement).toBe(currency);
    expect(writes.filter((write) => write.url === '/api/onboarding')).toEqual([]);

    fireEvent.change(currency, { target: { value: 'NZD' } });
    expect(screen.queryByText(/^Your saved currency could not be read/)).toBeNull();
    await finishFromMoney();
    expect(moneySent()).toMatchObject({ baseCurrency: 'NZD', cashAvailable: 30000 });
  });

  it('a saved currency that cannot be read, and no amount typed: Continue goes on and no currency is sent', async () => {
    currencyReadable = false;
    await openMoney();
    await finishFromMoney();
    expect(to('/api/onboarding')).toEqual([]);
    expect(accountCurrency).toBe('NZD');
  });

  it('a run that reaches the end with an amount and no currency goes back to Money instead of saving it', async () => {
    currencyReadable = false;
    await finishRun({ capital: { cashAvailable: 30000 } });
    expect((await currencyBox()).value).toBe('');
    expect(screen.getByText('Choose the currency your amounts are in.')).toBeTruthy();
    expect(to('/api/onboarding')).toEqual([]);
    expect(updateUser).not.toHaveBeenCalled();
  });
});

/**
 * The three paths of the rule, wherever the setup is kept: each starts from a saved NZD. `saved` reads
 * what is left; an account keeps its currency apart from the figures it is sent.
 */
describe.each([
  {
    where: 'an account',
    start: () => {
      configured = true;
      accountOnboarded = true;
      savedProfile = { riskComfort: 'conservative' };
      accountCurrency = 'NZD';
    },
    saved: () => ({ baseCurrency: accountCurrency, cashAvailable: moneySent()?.cashAvailable ?? 25000 }),
  },
  {
    where: 'a device',
    start: () => void saveOnboardingSummary(SAVED),
    saved: () => loadOnboardingSummary()?.capital,
  },
  {
    where: 'the guest tour',
    start: () => {
      configured = true;
      document.cookie = 'lyra_demo=1; path=/';
      saveOnboardingSummary(SAVED);
      saveDemoCarryover({ ...createInitialOnboardingState('full_setup'), capital: SAVED.capital } as OnboardingState, '2026-12-11T00:00:00Z');
    },
    saved: () => loadDemoCarryover()?.capital,
  },
])('a saved NZD and a second run on $where', ({ where, start, saved }) => {
  /** Leaves Money by `press`, then goes through Alerts, the last question, wherever it is asked. */
  const leaveMoney = async (press: () => void) => {
    press();
    if (configured) {
      await waitFor(() => expect(screen.queryByRole('combobox', { name: /Account currency/ })).toBeNull());
      fireEvent.click(await screen.findByRole('button', { name: 'Continue' }));
    }
    await (where === 'an account' ? finishedOnAccount() : finishedOnDevice());
  };
  beforeEach(start);

  it('AUD picked and 5,000 typed: saved as AUD 5,000', async () => {
    fireEvent.change(await openMoney(), { target: { value: 'AUD' } });
    typeCash('5000');
    await leaveMoney(pressContinue);
    expect(saved()).toMatchObject({ baseCurrency: 'AUD', cashAvailable: 5000 });
  });

  it('nothing picked and 5,000 typed: NZD is on screen, and it is saved as NZD 5,000', async () => {
    expect((await openMoney()).value).toBe('NZD');
    typeCash('5000');
    await leaveMoney(pressContinue);
    expect(saved()).toMatchObject({ baseCurrency: 'NZD', cashAvailable: 5000 });
  });

  it('Money skipped: nothing changes', async () => {
    await openMoney();
    typeCash('5000');
    await leaveMoney(() => fireEvent.click(screen.getByRole('button', { name: 'Skip for now' })));
    expect(saved()).toEqual({ baseCurrency: 'NZD', cashAvailable: 25000 });
    expect(to('/api/onboarding')).toEqual([]);
  });
});

describe('a first run on an account', () => {
  it('still saves the answers, money and alert choices it shows', async () => {
    configured = true;
    await finishRun({ profile: { riskComfort: 'balanced' }, capital: { baseCurrency: 'AUD' } });
    await finishedOnAccount();
    const body = to('/api/onboarding')[0].body;
    expect(body.profile).toEqual({ riskComfort: 'balanced' });
    expect(body.capital).toEqual({ baseCurrency: 'AUD' });
    expect(body.alerts).toBeTruthy();
    expect(body.strategy).toBeTruthy();
    expect(typeof body.completionPct).toBe('number');
  });

  it('Money opens on AUD, not the currency a new account starts with, and sends the AUD it shows', async () => {
    configured = true;
    // Every new account row holds the column's own default (migration 002), which nobody chose.
    accountCurrency = 'USD';
    expect((await openMoney()).value).toBe('AUD');
    typeCash('5000');
    await finishFromMoney();
    expect(moneySent()).toMatchObject({ baseCurrency: 'AUD', cashAvailable: 5000 });
    expect(accountCurrency).toBe('AUD');
  });

  it('the run holds the AUD on screen before the form is drawn, so an amount typed at once goes on', async () => {
    configured = true;
    accountCurrency = 'USD';
    await openMoney();
    typeCash('5000');
    expect(loadOnboardingProgress()?.state).toMatchObject({ openedCurrency: 'AUD', capital: { baseCurrency: 'AUD', cashAvailable: 5000 } });
    pressContinue();
    await waitFor(() => expect(screen.queryByRole('combobox', { name: /Account currency/ })).toBeNull());
  });
});

/**
 * The endpoint saves the answers, then fails on the currency ("Could not save your currency."). The next
 * try finds those answers and reads as a second run, whose saved currency is the column's own USD.
 */
describe('a first run whose currency did not save, tried again', () => {
  const lastSent = () => to('/api/onboarding').at(-1)?.body.capital;
  const TRADER = { profile: { riskComfort: 'balanced', tradedBefore: 'yes' } } as Partial<OnboardingState>;
  beforeEach(() => {
    configured = true;
    accountCurrency = 'USD';
    const answer = globalThis.fetch as unknown as (url: string, init?: RequestInit) => Promise<unknown>;
    let failed = false;
    vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
      if (failed || onTour() || url !== '/api/onboarding' || init?.method !== 'POST') return answer(url, init);
      failed = true;
      const body = JSON.parse(String(init.body));
      writes.push({ method: 'POST', url, body });
      savedProfile = { ...body.profile };
      return { ok: false, status: 400, json: async () => ({ ok: false, error: 'Could not save your currency.' }) };
    });
  });
  const onTour = () => document.cookie.includes('lyra_demo=1');
  /** Types A$5,000 beside the AUD on screen and presses on to the end of the setup. */
  const typeAndFinish = async () => {
    expect((await openMoney(TRADER)).value).toBe('AUD');
    typeCash('5000');
    pressContinue();
    await waitFor(() => expect(screen.queryByRole('combobox', { name: /Account currency/ })).toBeNull());
    fireEvent.click(await screen.findByRole('button', { name: 'Continue' }));
  };

  it('Continue again: A$5,000 is saved, not US$5,000', async () => {
    await typeAndFinish();
    await screen.findByText(/We could not save/);
    expect(accountCurrency).toBe('USD');
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    await finishedOnAccount();
    expect(lastSent()).toMatchObject({ baseCurrency: 'AUD', cashAvailable: 5000 });
    expect(accountCurrency).toBe('AUD');
  });

  it('the page opened again first: Money still shows A$5,000, and saves it', async () => {
    await typeAndFinish();
    await screen.findByText(/We could not save/);
    cleanup();
    saveOnboardingProgress({ ...loadOnboardingProgress()!, currentStep: 7 });
    expect((await resume()).value).toBe('AUD');
    expect((screen.getByLabelText(/^Cash available/) as HTMLInputElement).value).toBe('5,000');
    await finishFromMoney();
    expect(lastSent()).toMatchObject({ baseCurrency: 'AUD', cashAvailable: 5000 });
    expect(accountCurrency).toBe('AUD');
  });

  it('a run left after Money before the run kept its currency: the same', async () => {
    await finishRun({ ...TRADER, capital: { baseCurrency: 'AUD', cashAvailable: 5000 } });
    fireEvent.click(await screen.findByText('Open command centre'));
    await finishedOnAccount();
    expect(to('/api/onboarding')).toHaveLength(2);
    expect(lastSent()).toMatchObject({ baseCurrency: 'AUD', cashAvailable: 5000 });
    expect(accountCurrency).toBe('AUD');
  });

  it('the tour\'s setup saved to a new account: Save again keeps A$5,000', async () => {
    document.cookie = 'lyra_demo=1; path=/';
    await typeAndFinish();
    await finishedOnDevice();
    await openTourSetup();
    await saveTourSetup();
    await waitFor(() => expect(document.body.textContent).toMatch(/could not save/i));
    await saveTourSetup();
    await finishedOnAccount();
    expect(lastSent()).toMatchObject({ baseCurrency: 'AUD', cashAvailable: 5000 });
    expect(accountCurrency).toBe('AUD');
  });
});

/** Signs in after the tour: joining opens on what you own, and nothing is asked again. */
async function openTourSetup() {
  cleanup();
  document.cookie = 'lyra_demo=; path=/; max-age=0';
  document.cookie = 'lyra_onboarded=; path=/; max-age=0';
  window.history.replaceState(null, '', '/onboarding');
  render(<OnboardingPage />);
  fireEvent.click(await screen.findByRole('button', { name: 'Skip' }));
  fireEvent.click(screen.getByRole('button', { name: 'Skip' }));
}
/** The last screen's button, which saves everything that came along. */
const saveTourSetup = async () => fireEvent.click(await screen.findByRole('button', { name: 'Open Home' }));

describe('a tour\'s setup saved to an account that already has answers in NZD, but no finished mark', () => {
  const carry = (more: Partial<OnboardingState>) =>
    saveDemoCarryover({ ...createInitialOnboardingState('full_setup'), ...more }, '2026-12-11T00:00:00Z');
  beforeEach(() => {
    configured = true;
    savedProfile = { riskComfort: 'conservative' };
    accountCurrency = 'NZD';
  });

  it('A$5,000 typed on the tour is saved as A$5,000', async () => {
    document.cookie = 'lyra_demo=1; path=/';
    expect((await openMoney()).value).toBe('AUD');
    typeCash('5000');
    pressContinue();
    await waitFor(() => expect(screen.queryByRole('combobox', { name: /Account currency/ })).toBeNull());
    fireEvent.click(await screen.findByRole('button', { name: 'Continue' }));
    await finishedOnDevice();
    await openTourSetup();
    await saveTourSetup();
    await finishedOnAccount();
    expect(moneySent()).toMatchObject({ baseCurrency: 'AUD', cashAvailable: 5000 });
    expect(accountCurrency).toBe('AUD');
  });

  it('so is one carried from a tour taken before the run kept its currency', async () => {
    carry({ capital: { baseCurrency: 'AUD', cashAvailable: 5000 } });
    await openTourSetup();
    await saveTourSetup();
    await finishedOnAccount();
    expect(moneySent()).toMatchObject({ baseCurrency: 'AUD', cashAvailable: 5000 });
    expect(accountCurrency).toBe('AUD');
  });

  it('with no amount typed, the AUD the tour opened on is not an answer, and NZD stays', async () => {
    carry({ openedCurrency: 'AUD', capital: { baseCurrency: 'AUD' } });
    await openTourSetup();
    await saveTourSetup();
    await finishedOnAccount();
    expect(moneySent()).toBeUndefined();
    expect(accountCurrency).toBe('NZD');
  });
});

describe('the saved currency takes too long to read', () => {
  afterEach(() => vi.useRealTimers());

  it('Money stops waiting after five seconds and asks for one', async () => {
    configured = true;
    accountOnboarded = true;
    const answer = globalThis.fetch as unknown as (url: string, init?: RequestInit) => Promise<unknown>;
    vi.stubGlobal('fetch', (url: string, init?: RequestInit) =>
      url === '/api/onboarding' && !init?.method ? new Promise(() => {}) : answer(url, init));
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    saveOnboardingProgress({
      state: { ...createInitialOnboardingState('full_setup'), completedSteps: [1, 2, 3, 4, 5, 6] },
      currentStep: 7,
      phase: 'questionnaire',
      savedAt: '2026-12-10T00:00:00Z',
    });
    window.history.replaceState(null, '', '/onboarding');
    render(<OnboardingPage />);
    await act(async () => void (await vi.advanceTimersByTimeAsync(4_900)));
    expect(screen.getByText('Reading your saved currency')).toBeTruthy();
    await act(async () => void (await vi.advanceTimersByTimeAsync(200)));
    expect((screen.getByRole('combobox', { name: /Account currency/ }) as HTMLSelectElement).value).toBe('');
    expect(screen.getByText(/^Your saved currency could not be read/)).toBeTruthy();
  });
});
