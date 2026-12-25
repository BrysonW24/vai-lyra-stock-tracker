/** @vitest-environment jsdom */
/** Signed-in Home's goal card with a saved goal: the real page and card, with only the reads stubbed. */
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { isValidElement, type ReactElement, type ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { demoDashboardData } from '@/lib/demo-data';

const goal = { kind: 'amount', targetValue: 250_000, targetDate: '2034-06-30', startAmount: 82_000, startDate: '2026-06-24', monthlyAddition: 500, additionDay: 24, currency: 'AUD' };
const holding = { ...demoDashboardData.portfolio[0]!, symbol: 'BHP.AX', currency: 'AUD', quantity: 100, averagePrice: 40, currentPrice: 50, marketValue: 5_000 };
const at = vi.hoisted(() => ({ money: null as unknown, saved: null as unknown, mode: 'supabase', currency: 'AUD', empty: false, more: [] as object[], price: 5_000 }));
const asked = vi.fn();

vi.mock('next/server', () => ({ after: vi.fn() }));
// Home reads its cookies on every visit; none is set here.
vi.mock('next/headers', () => ({ cookies: async () => ({ get: () => undefined }) }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }), usePathname: () => '/' }));
vi.mock('@/lib/data', () => ({ getDashboardData: async () => ({ ...demoDashboardData, mode: at.mode, portfolio: at.empty ? [] : [{ ...holding, currency: at.currency, marketValue: at.price, ...(Number.isFinite(at.price) ? {} : { currentPrice: Number.NaN }) }, ...at.more] }) }));
vi.mock('@/lib/goal-saved', () => ({ readSavedGoal: async () => at.saved }));
vi.mock('@/lib/ai/user-context', () => ({ getUserConstraints: async () => at.money }));
vi.mock('@/lib/market-context-live', () => ({
  getMarketContextLive: async () => ({ source: 'unavailable', regime: 'neutral' }),
  getMacroContextLive: async () => null,
  getFxRatesLive: async () => null,
}));
vi.mock('@/lib/setup-status', () => ({ getSetupStatus: async () => ({ signedIn: true, alerts: null }) }));
vi.mock('@/lib/trading/paper-account-repo', () => ({ getPaperAccountSummaryAuthAware: async () => null }));
vi.mock('@/lib/twin/repo', () => ({ loadTwinAffinity: async () => null }));
vi.mock('@/lib/calendar-live', () => ({ getCalendarEventsLive: async () => null }));
vi.mock('@/lib/intelligence-live', () => ({ getIntelligenceLive: async () => null }));
vi.mock('@/lib/supabase/server', () => ({ getSessionUser: async () => ({ id: 'reader' }), createSupabaseServiceClient: () => ({}) }));
vi.mock('@/lib/home-account', () => ({ getHomeAccount: async () => ({ telegramConnected: false, telegramSummary: null, alerts: null }) }));
vi.mock('@/lib/investor-filings', () => ({ getStoredFundMoves: async () => [] }));
// The closes behind the goal card's colour are read from outside before Home is drawn; not read here.
const colour = vi.hoisted(() => ({ read: null as unknown }));
vi.mock('@/lib/goal-colour-read', () => ({ readGoalColour: async () => colour.read }));

import { CommandLayout } from '@/components/CommandLayout';
import { SimpleGoal } from '@/components/simple/SimpleGoal';

function goalCard(node: unknown, seen = new Set<unknown>()): ReactElement | null {
  if (!node || typeof node !== 'object' || seen.has(node)) return null;
  seen.add(node);
  if (isValidElement(node) && node.type === SimpleGoal) return node;
  for (const value of Object.values(isValidElement(node) ? (node.props as object) : node)) {
    const found = goalCard(value, seen);
    if (found) return found;
  }
  return null;
}

/** What Home hands its layout: the cards that are on for this reader before they have chosen. */
async function alsoOn(): Promise<unknown> {
  const page = (await import('@/app/page')) as unknown as { default: (props: object) => Promise<ReactNode> };
  const seen = new Set<unknown>();
  const all: unknown[] = [await page.default({ searchParams: Promise.resolve({}) })];
  for (const node of all) {
    if (!node || typeof node !== 'object' || seen.has(node)) continue;
    seen.add(node);
    if (isValidElement(node) && node.type === CommandLayout) return (node.props as { alsoOn?: unknown }).alsoOn ?? null;
    all.push(...Object.values(isValidElement(node) ? (node.props as object) : node));
  }
  throw new Error('no layout on Home');
}

async function cardText(): Promise<string> {
  const page = (await import('@/app/page')) as unknown as { default: (props: object) => Promise<ReactNode> };
  return render(goalCard(await page.default({ searchParams: Promise.resolve({}) }))!).container.textContent ?? '';
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-25T03:00:00Z') });
  vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'https://example.supabase.co');
  vi.stubEnv('NEXT_PUBLIC_SUPABASE_ANON_KEY', 'test-anon-key');
  colour.read = null;
  asked.mockReset().mockReturnValue(new Promise(() => {}));
  vi.stubGlobal('fetch', asked);
  Object.assign(at, { mode: 'supabase', currency: 'AUD', empty: false, more: [], price: 5_000, saved: { state: 'saved', goal }, money: { baseCurrency: 'AUD', cashAvailable: 86_400, goalTargetAmount: 250_000 } });
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe('the goal card on Home by default', () => {
  it('is on for a reader with a goal, and stays off by default for a reader with none', async () => {
    expect(await alsoOn()).toEqual(['goal-cockpit']);
    at.saved = { state: 'none' };
    expect(await alsoOn()).toBeNull();
    // A failed read is not "no goal": the card stays, and says so.
    at.saved = { state: 'unread' };
    expect(await alsoOn()).toEqual(['goal-cockpit']);
  });
});

describe("Home's goal card when a read failed", () => {
  const settings = { fromProfile: true, baseCurrency: 'AUD', cashAvailable: 86_400, goalTargetAmount: null };
  it.each([
    ['the goal', { state: 'unread' }, settings],
    ['the settings that keep an older dollar goal', { state: 'none' }, { unread: true }],
    ['only the older dollar goal', { state: 'none' }, { ...settings, goalUnread: true }],
  ])('says %s could not be read, with Try again, and offers no goal to set over it', async (_what, saved, money) => {
    Object.assign(at, { saved, money });
    const said = await cardText();
    expect(said).toContain('Your goal could not be read just now.');
    expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy();
    expect(said).not.toMatch(/No goal set|Set a goal|Change goal|Sign in/);
  });
  it('draws no progress toward the older dollar figure while the goal itself is unread', async () => {
    Object.assign(at, { saved: { state: 'none' }, money: { ...settings, goalTargetAmount: 250_000 } });
    expect(await cardText()).toContain('Towards');
    expect(screen.getByRole('progressbar', { name: 'Towards your goal' })).toBeTruthy();
    cleanup();
    Object.assign(at, { saved: { state: 'unread' } });
    const said = await cardText();
    expect(said).toContain('Not read just now');
    expect(said).not.toContain('Towards');
    expect(screen.queryByRole('progressbar')).toBeNull();
    expect(screen.queryByText(/^\d+%$/)).toBeNull();
  });
  it('still says there is no goal when that is what was read', async () => {
    Object.assign(at, { saved: { state: 'none' }, money: settings });
    const said = await cardText();
    expect(said).toContain('No goal set');
    expect(said).not.toContain('could not be read');
  });
  it('with no holdings and cash that was not read, never says nothing is saved', async () => {
    Object.assign(at, { empty: true, money: { unread: true } });
    const said = await cardText();
    expect(said).toContain('Goal saved');
    expect(said).toContain('Your cash could not be read just now.');
    expect(said).not.toMatch(/Nothing saved yet|Add holdings and cash|once your currency is set/);
  });
});

describe("Home's goal card with a saved goal", () => {
  it('carries the colour to the card: amber, with how far the shares fell and the share that took the most off', async () => {
    colour.read = { state: 'amber', changePct: -3.1, reasons: [{ symbol: 'NVDA', currency: 'USD', change: -820 }] };
    const said = await cardText();
    expect(said).toContain('The shares you hold today have fallen 3.1% in a month');
    expect(said).toContain('NVDA took off US$820.');
    expect(document.querySelector('[data-goal-colour="caution"]')).toBeTruthy();
    // With no colour read, none is drawn.
    cleanup();
    colour.read = null;
    expect(await cardText()).not.toContain('have fallen');
  });

  it('says how far ahead of the path they are', async () => {
    const said = await cardText();
    expect(said).toContain('Towards A$250,000');
    // As a bar against the path, with the sentence it replaces kept for a screen reader, and the way to why.
    expect(screen.getByRole('img', { name: /The path says A\$[\d,]+ by now: A\$[\d,]+ ahead\./ }).querySelector('[data-range-mark]')).toBeTruthy();
    expect(said).not.toContain('The path says');
    expect(screen.getByRole('link', { name: /Why you are ahead/ }).getAttribute('href')).toBe('/goal/why');
  });
  it.each([[null], [{ baseCurrency: null, cashAvailable: 86_400, goalTargetAmount: 250_000 }]])('with settings that were not read (%j), draws no standing and never says there is no goal', async (money) => {
    at.money = money;
    const said = await cardText();
    expect(said).toContain('Goal saved');
    expect(said).not.toMatch(/ahead|behind|No goal set|To 2034/);
    expect(document.querySelector('[data-goal-path]')).toBeNull();
  });
  it('starts the road from what they have now, in the goal\'s currency', async () => {
    await cardText();
    fireEvent.click(screen.getByRole('radio', { name: 'To 2034' }));
    expect(JSON.parse(asked.mock.calls[0]![1].body)).toEqual({ amountNow: 91_400, currency: 'AUD' });
  });
  it('with nothing saved in Lyra, starts it from the amount they gave, and never in another currency', async () => {
    Object.assign(at, { empty: true, money: { baseCurrency: 'USD', cashAvailable: null, goalTargetAmount: 250_000 } });
    await cardText();
    fireEvent.click(screen.getByRole('radio', { name: 'To 2034' }));
    expect(JSON.parse(asked.mock.calls[0]![1].body)).toEqual({ amountNow: 82_000, currency: 'AUD' });
  });
  it('says under the road which holding it leaves out', async () => {
    at.more = [{ ...holding, symbol: 'CBA.AX', currentPrice: Number.NaN, marketValue: Number.NaN }];
    await cardText();
    fireEvent.click(screen.getByRole('radio', { name: 'To 2034' }));
    expect(JSON.parse(asked.mock.calls[0]![1].body).amountNow).toBe(91_400);
    expect(document.querySelector('[data-road-note]')?.textContent).toContain('1 holding not priced: CBA.AX');
  });
  it.each([[0], [86_400]])('with holdings and no price for any, and %d in cash, offers no road and no ahead or behind, and says why', async (cashAvailable) => {
    Object.assign(at, { price: Number.NaN, money: { baseCurrency: 'AUD', cashAvailable, goalTargetAmount: 250_000 } });
    const said = await cardText();
    expect(said).toContain('None of your holdings could be added up yet.');
    expect(said).toContain('Left out: 1 holding not priced: BHP.AX');
    expect(said).not.toContain('Not in this total');
    expect(said).not.toMatch(/ahead|behind|to go|To 2034|in your book|no positions/i);
    expect(screen.queryByRole('progressbar')).toBeNull();
    if (cashAvailable) expect(said).toContain('A$86,400 cash free');
  });
  it('with no date, asks for one and never counts from the starting amount', async () => {
    at.saved = { state: 'saved', goal: { ...goal, targetDate: null } };
    const said = await cardText();
    expect(said).toContain('Add a date to see the road to it');
    expect(said).not.toContain('168,000');
  });
  it('never reads a goal in the old currency as the new one', async () => {
    Object.assign(at, { currency: 'USD', money: { baseCurrency: 'USD', cashAvailable: 86_400, goalTargetAmount: 250_000 } });
    const said = await cardText();
    expect(said).toContain('Your goal is in AUD.Your book is shown in USD');
    expect(said).toContain('no progress is drawn');
    // Not "%": the card still gives the gain on what they hold.
    expect(said).not.toMatch(/Towards|ahead|behind/);
    expect(document.querySelector('[role=progressbar]')).toBeNull();
  });
  it('shows no saved goal beside sample data', async () => {
    at.mode = 'demo';
    expect(await cardText()).not.toMatch(/ahead|behind the path/);
  });
});
