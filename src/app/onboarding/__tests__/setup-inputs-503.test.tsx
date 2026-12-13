// @vitest-environment jsdom
/**
 * Setup boxes that changed what was typed without saying so (board row 503; audit V5-010, V5-019,
 * V5-021, V5-022) and the share count the save paths made up. Each test renders the real component,
 * types into it, and reads what is on screen and what was handed on.
 */
import { useState } from 'react';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PaperBotAnimation } from '@/components/activation/PaperBotAnimation';
import { CapitalContextForm, readMoney } from '@/components/onboarding/CapitalContextForm';
import { PortfolioBuilderTable } from '@/components/onboarding/PortfolioBuilderTable';
import { StrategyPicker } from '@/components/onboarding/StrategyPicker';
import { loadLocalHoldings } from '@/lib/local-portfolio';
import { createInitialOnboardingState, type CapitalContext, type OnboardingState, type StrategySelection } from '@/lib/onboarding';
import { saveOnboardingBeat } from '@/lib/onboarding-beat';
import { saveOnboardingProgress } from '@/lib/onboarding-progress';
import { NO_SHARE_COUNT, holdingsToSave } from '@/lib/onboarding-save';

let configured = false;
const updateUser = vi.fn(async () => ({ error: null }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn() }) }));
vi.mock('@/lib/supabase/client', () => ({
  isSupabaseConfigured: () => configured,
  createSupabaseBrowserClient: () => ({ auth: { updateUser, getSession: async () => ({ data: { session: { user: { user_metadata: {} } } } }) } }),
}));
vi.mock('@/components/TickerLogo', () => ({ TickerLogo: () => null }));
vi.mock('@/components/onboarding/TickerLookupInput', () => ({ TickerLookupInput: () => null }));

import OnboardingPage from '@/app/onboarding/page';

interface Write {
  method: string;
  url: string;
  body: Record<string, unknown>;
}
const writes: Write[] = [];

beforeEach(() => {
  const store = new Map<string, string>();
  Object.defineProperty(window, 'localStorage', {
    configurable: true,
    value: { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) },
  });
  configured = false;
  writes.length = 0;
  updateUser.mockClear();
  document.cookie = 'lyra_onboarded=; path=/; max-age=0';
  vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} });
  window.matchMedia = ((query: string) => ({ matches: true, media: query, addEventListener() {}, removeEventListener() {} })) as unknown as typeof window.matchMedia;
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    const method = init?.method ?? 'GET';
    if (method !== 'GET') writes.push({ method, url, body: JSON.parse(String(init?.body ?? '{}')) });
    const body = method === 'GET' ? { ok: true, profile: null } : { ok: true, inserted: 1, skipped: [] };
    return { ok: true, status: 200, json: async () => body };
  });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  window.history.replaceState(null, '', '/');
});

describe('money boxes (V5-022)', () => {
  let latest: CapitalContext;
  function Money({ start = {} }: { start?: CapitalContext }) {
    const [capital, setCapital] = useState<CapitalContext>(start);
    latest = capital;
    return <CapitalContextForm capital={capital} onChange={setCapital} onNext={() => {}} />;
  }
  const cash = () => screen.getByLabelText(/^Cash available/) as HTMLInputElement;
  const type = (text: string) => fireEvent.change(cash(), { target: { value: text } });
  const open = (start?: CapitalContext) => {
    render(<Money start={start} />);
    fireEvent.focus(cash());
  };

  it('keeps cents, and refuses a third decimal place with the reason', () => {
    open();
    type('12.34');
    expect(latest.cashAvailable).toBe(12.34);
    type('12.345');
    // It used to become 12,345.
    expect(cash().value).toBe('12.345');
    expect(latest.cashAvailable).toBe(12.34);
    expect(screen.getByRole('alert').textContent).toBe('Amounts go to two decimal places.');
    expect(cash().getAttribute('aria-invalid')).toBe('true');
  });

  it.each([
    ['-100', 'An amount cannot be negative.'],
    ['1,5', 'Leave out commas: they are added for you. Use a full stop for cents.'],
    ['abc', 'Numbers only.'],
    ['999999999999999', 'The most this box takes is 1,000,000,000.'],
  ])('refuses %s, leaves the box as it was, and says why', (typed, why) => {
    open({ baseCurrency: 'AUD', cashAvailable: 500 });
    type(typed);
    expect(cash().value).toBe(typed);
    expect(latest.cashAvailable).toBe(500);
    expect(screen.getByRole('alert').textContent).toBe(why);
    expect(screen.getByRole('button', { name: 'Continue' }).hasAttribute('disabled')).toBe(true);
  });

  it('takes a pasted grouped figure, and groups the figure once the box is left', () => {
    open();
    type('12,345');
    expect(latest.cashAvailable).toBe(12345);
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.getByRole('button', { name: 'Continue' }).hasAttribute('disabled')).toBe(false);
    fireEvent.blur(cash());
    expect(cash().value).toBe('12,345');
  });

  it('an emptied box is no answer, and the reason for a refusal goes when the box is left', () => {
    open({ baseCurrency: 'AUD', cashAvailable: 500 });
    type('-');
    expect(screen.getByRole('alert')).toBeTruthy();
    type('');
    expect(latest.cashAvailable).toBeUndefined();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('the hint reads as a hint, and every amount names the account currency', () => {
    const { container } = render(<Money start={{ baseCurrency: 'GBP' }} />);
    expect(cash().placeholder).toBe('e.g. 5000');
    expect(container.textContent).toContain('GBP £');
    expect(container.textContent).not.toContain('$');
    expect(container.innerHTML).not.toContain('50,000');
    fireEvent.change(screen.getByLabelText(/Account currency/), { target: { value: 'CAD' } });
    expect(container.textContent).toContain('CAD $');
  });

  it('reads an edit the same way wherever it is used', () => {
    expect(readMoney('')).toEqual({ ok: true, text: '', value: undefined });
    expect(readMoney('$1,234,567.5')).toEqual({ ok: true, text: '1234567.5', value: 1234567.5 });
    expect(readMoney('.')).toEqual({ ok: true, text: '.', value: undefined });
    expect(readMoney('1000000000')).toMatchObject({ ok: true, value: 1_000_000_000 });
    expect(readMoney('1000000000.01')).toMatchObject({ ok: false });
    expect(readMoney('1.2.3')).toMatchObject({ ok: false });
  });
});

describe('strategy step (V5-019, V5-021)', () => {
  const calls: StrategySelection[] = [];
  function Picker({ start }: { start?: StrategySelection }) {
    const [value, setValue] = useState<StrategySelection>(start ?? { strategyId: 'momentum-recovery', overrides: {} });
    return (
      <StrategyPicker
        value={value}
        onChange={(next) => {
          calls.push(next);
          setValue(next);
        }}
      />
    );
  }
  beforeEach(() => void (calls.length = 0));
  const advanced = () => fireEvent.click(screen.getByText(/Advanced - pick a specific strategy/));
  const low = () => screen.getByLabelText('RSI low') as HTMLInputElement;
  const high = () => screen.getByLabelText('RSI high') as HTMLInputElement;

  it('names no match until two questions are answered', () => {
    const { container } = render(<Picker />);
    expect(container.textContent).not.toMatch(/your match so far|recommended for you/i);
    expect(container.textContent).toContain('Answer two of these and Lyra suggests a strategy.');
    fireEvent.click(screen.getByText('Weekly'));
    expect(container.textContent).not.toMatch(/your match so far|recommended for you/i);
    fireEvent.click(screen.getByText('Cautious'));
    expect(container.textContent).toMatch(/your match so far/i);
  });

  it('asks what the reader can sit through, not what growth they are promised', () => {
    const { container } = render(<Picker />);
    expect(container.textContent).toContain('How much up-and-down can you sit through?');
    expect(container.textContent).not.toMatch(/growth are you targeting|beat the market|aggressive growth/i);
  });

  it('refuses a low above the high, says so, and keeps the rule that was in force', () => {
    render(<Picker />);
    advanced();
    fireEvent.change(low(), { target: { value: '90' } });
    expect(calls.some((call) => call.overrides.rsiMin === 90)).toBe(false);
    fireEvent.blur(low());
    expect(low().value).toBe('30');
    expect(low().getAttribute('aria-invalid')).toBe('true');
    expect(screen.getByRole('alert').textContent).toBe('The low must be under the high. Still using 30.');
  });

  it('does not complain half way through typing a figure that will be fine', () => {
    render(<Picker />);
    advanced();
    // 7 is under the low of 30, but it is the start of 70.
    fireEvent.change(high(), { target: { value: '7' } });
    expect(screen.queryByRole('alert')).toBeNull();
    fireEvent.change(high(), { target: { value: '70' } });
    expect(calls.at(-1)?.overrides.rsiMax).toBe(70);
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('says when a figure is over the most allowed, where it used to change it without a word', () => {
    render(<Picker />);
    advanced();
    fireEvent.change(high(), { target: { value: '999' } });
    expect(calls.some((call) => call.overrides.rsiMax === 100)).toBe(false);
    expect(screen.getByRole('alert').textContent).toBe('Highest allowed is 100. Still using 50.');
  });

  it('says when a letter or a minus is refused', () => {
    render(<Picker />);
    advanced();
    fireEvent.change(low(), { target: { value: '3a' } });
    expect(screen.getByRole('alert').textContent).toContain('Numbers only.');
    fireEvent.change(low(), { target: { value: '-5' } });
    expect(screen.getByRole('alert').textContent).toContain('Lowest allowed is 0.');
  });

  it('refuses a fraction in a whole-number RSI rule instead of silently truncating it', () => {
    render(<Picker />);
    advanced();
    fireEvent.change(low(), { target: { value: '25.5' } });
    expect(low().value).toBe('25.5');
    expect(calls.some((call) => call.overrides.rsiMin === 25)).toBe(false);
    expect(screen.getByRole('alert').textContent).toBe('Whole numbers only. Still using 30.');
    fireEvent.blur(low());
    expect(low().value).toBe('30');
  });

  it('puts the figure in force back when a box is left empty', () => {
    render(<Picker />);
    advanced();
    fireEvent.change(low(), { target: { value: '' } });
    fireEvent.blur(low());
    expect(low().value).toBe('30');
    expect(screen.queryByRole('alert')).toBeNull();
  });
});

describe('the paper trading step of the tour (V5-010)', () => {
  it('shows one card that reads as a proposal, with nothing drawn as a button', () => {
    const { container } = render(<PaperBotAnimation />);
    expect(container.textContent).toContain('Proposed');
    expect(container.textContent).toContain('In the app you approve each proposal or skip it.');
    expect(container.textContent).not.toMatch(/approve fill|paper journal|needs approval/i);
    expect(container.querySelectorAll('.terminal-panel')).toHaveLength(1);
    expect(screen.queryAllByRole('button')).toHaveLength(0);
    // BUY is a small plain tag after the ticker, not a green lead.
    const tag = Array.from(container.querySelectorAll('span')).find((span) => span.textContent === 'BUY');
    expect(tag?.className).not.toMatch(/positive/);
    expect(container.innerHTML).not.toMatch(/\+\$340|\+2\.8%/);
  });
});

describe('a holding with no share count is never saved as one share', () => {
  it('sorts rows into those that can be saved and those with no count', () => {
    const rows = [{ symbol: 'nvda', quantity: 2 }, { symbol: 'cba.ax' }, { symbol: 'AMD', quantity: 0 }];
    expect(holdingsToSave(rows)).toEqual({ ready: [{ symbol: 'nvda', quantity: 2 }], noCount: ['CBA.AX', 'AMD'] });
  });

  it('the row says what is missing, and stops saying it once a count is entered', () => {
    const { rerender } = render(<PortfolioBuilderTable portfolio={[{ symbol: 'NVDA', averageBuyPrice: 100 }]} onChange={() => {}} onNext={() => {}} />);
    expect(screen.getByText(NO_SHARE_COUNT)).toBeTruthy();
    expect(screen.getByLabelText('Shares of NVDA').getAttribute('aria-describedby')).toBe(screen.getByText(NO_SHARE_COUNT).id);
    rerender(<PortfolioBuilderTable portfolio={[{ symbol: 'NVDA', quantity: 3, averageBuyPrice: 100 }]} onChange={() => {}} onNext={() => {}} />);
    expect(screen.queryByText(NO_SHARE_COUNT)).toBeNull();
  });

  async function finishRun(portfolio: OnboardingState['portfolio']) {
    saveOnboardingProgress({
      state: { ...createInitialOnboardingState('full_setup'), completedSteps: [1, 2, 3, 4, 5, 6, 7, 8], portfolio },
      currentStep: 9,
      phase: 'questionnaire',
      savedAt: '2026-12-10T00:00:00Z',
    });
    window.history.replaceState(null, '', '/onboarding');
    render(<OnboardingPage />);
    fireEvent.click(await screen.findByText('Open command centre'));
  }
  const ROWS = [
    { symbol: 'NVDA', averageBuyPrice: 100 },
    { symbol: 'CBA.AX', quantity: 3, averageBuyPrice: 90 },
  ];

  it('finishing setup on a device: the row is not saved, is named, and setup does not finish', async () => {
    await finishRun(ROWS);
    expect(await screen.findByText(/holdings for NVDA \(no share count entered\)/)).toBeTruthy();
    expect(loadLocalHoldings().map((holding) => [holding.symbol, holding.quantity])).toEqual([['CBA.AX', 3]]);
    expect(document.cookie).not.toContain('lyra_onboarded=1');
  });

  it('finishing setup on an account: the row is not sent, is named, and setup is not marked finished', async () => {
    configured = true;
    await finishRun(ROWS);
    expect(await screen.findByText(/holdings for NVDA \(no share count entered\)/)).toBeTruthy();
    const sent = writes.find((write) => write.url === '/api/portfolio');
    expect(sent?.body.holdings).toEqual([expect.objectContaining({ symbol: 'CBA.AX', quantity: 3 })]);
    expect(updateUser).not.toHaveBeenCalled();
  });

  it('the holdings question on its own, on a device: the row is not saved and is named', async () => {
    const state = { ...createInitialOnboardingState('full_setup'), portfolio: ROWS };
    const failed = await saveOnboardingBeat('holdings', state, { localMode: true, demoTour: false, added: new Set() });
    expect(failed).toEqual(['holdings for NVDA (no share count entered)']);
    expect(loadLocalHoldings().map((holding) => [holding.symbol, holding.quantity])).toEqual([['CBA.AX', 3]]);
  });

  it('the holdings question on its own, on the tour: the same', async () => {
    const state = { ...createInitialOnboardingState('full_setup'), portfolio: [ROWS[0]] };
    const failed = await saveOnboardingBeat('holdings', state, { localMode: true, demoTour: true, added: new Set() });
    expect(failed).toEqual(['holdings for NVDA (no share count entered)']);
    expect(loadLocalHoldings()).toEqual([]);
  });

  it('the holdings question on its own, on an account: the row is not sent and is named', async () => {
    configured = true;
    const state = { ...createInitialOnboardingState('full_setup'), portfolio: ROWS };
    const failed = await saveOnboardingBeat('holdings', state, { localMode: false, demoTour: false, added: new Set() });
    expect(failed).toEqual(['holdings for NVDA (no share count entered)']);
    await waitFor(() => expect(writes.map((write) => write.body.symbol)).toEqual(['CBA.AX']));
  });
});

// Follow-up from the check of #411 and #419: a blank price went to the account as 0 (full run), which
// the API refuses as a free position, or as nothing at all (the holdings question on its own), which
// the API refused as a missing field. It is now sent as no price, and the holding is kept with no cost.
describe('a holding with no price is saved with no cost, never as 0', () => {
  const NO_PRICE = [
    { symbol: 'NVDA', quantity: 2 },
    { symbol: 'CBA.AX', quantity: 3, averageBuyPrice: 90 },
  ];

  it('finishing setup on an account sends no price for the blank one and the typed price for the other', async () => {
    configured = true;
    saveOnboardingProgress({
      state: { ...createInitialOnboardingState('full_setup'), completedSteps: [1, 2, 3, 4, 5, 6, 7, 8], portfolio: NO_PRICE },
      currentStep: 9,
      phase: 'questionnaire',
      savedAt: '2026-12-10T00:00:00Z',
    });
    window.history.replaceState(null, '', '/onboarding');
    render(<OnboardingPage />);
    fireEvent.click(await screen.findByText('Open command centre'));
    await waitFor(() => expect(writes.some((write) => write.url === '/api/portfolio')).toBe(true));
    const sent = writes.find((write) => write.url === '/api/portfolio')!.body.holdings as Array<Record<string, unknown>>;
    expect(sent.map((row) => [row.symbol, row.quantity, row.averageBuyPrice])).toEqual([
      ['NVDA', 2, null],
      ['CBA.AX', 3, 90],
    ]);
  });

  it('the holdings question on its own, on an account, does the same', async () => {
    configured = true;
    const state = { ...createInitialOnboardingState('full_setup'), portfolio: NO_PRICE };
    const failed = await saveOnboardingBeat('holdings', state, { localMode: false, demoTour: false, added: new Set() });
    expect(failed).toEqual([]);
    expect(writes.filter((write) => write.url === '/api/portfolio').map((write) => [write.body.symbol, write.body.averageBuyPrice])).toEqual([
      ['NVDA', null],
      ['CBA.AX', 90],
    ]);
  });
});
