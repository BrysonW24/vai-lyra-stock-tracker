/**
 * Signed-in Home gives the goal card the reader's saved account currency, as Solo Home does. Without
 * it, a book that could not be converted said nothing about the currency the account is kept in.
 * The page is built with its reads stubbed and the goal card's props are read from what it returns;
 * nothing is rendered.
 */
import { isValidElement, type ReactElement, type ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { demoDashboardData } from '@/lib/demo-data';

const constraints = vi.hoisted(() => ({ value: null as null | { baseCurrency?: string | null; cashAvailable?: number; unread?: boolean } }));
/** What the page's data carries beyond the sample: holdings in two currencies and the day's rate, when a test sets them. */
const page = vi.hoisted(() => ({ extra: {} as Record<string, unknown> }));

vi.mock('next/server', () => ({ after: vi.fn() }));
// Home reads its cookies on every visit; none is set here.
vi.mock('next/headers', () => ({ cookies: async () => ({ get: () => undefined }) }));
vi.mock('@/lib/data', () => ({ getDashboardData: async () => ({ ...demoDashboardData, mode: 'supabase', ...page.extra }) }));
vi.mock('@/lib/ai/user-context', () => ({ getUserConstraints: async () => constraints.value }));
vi.mock('@/lib/market-context-live', () => ({
  getMarketContextLive: async () => ({ source: 'unavailable', regime: 'neutral' }),
  getMacroContextLive: async () => null,
  // A different rate from the page's own, so a total worked out with it would show.
  getFxRatesLive: async () => ({ asOf: '1 Dec', usdPer: { AUD: 0.65 } }),
}));
vi.mock('@/lib/setup-status', () => ({ getSetupStatus: async () => ({ signedIn: true, alerts: null }) }));
vi.mock('@/lib/trading/paper-account-repo', () => ({ getPaperAccountSummaryAuthAware: async () => null }));
vi.mock('@/lib/twin/repo', () => ({ loadTwinAffinity: async () => null }));
vi.mock('@/lib/calendar-live', () => ({ getCalendarEventsLive: async () => null }));
vi.mock('@/lib/intelligence-live', () => ({ getIntelligenceLive: async () => null }));
vi.mock('@/lib/supabase/server', () => ({ getSessionUser: async () => ({ id: 'reader' }), createSupabaseServiceClient: () => ({}) }));
vi.mock('@/lib/home-account', () => ({ getHomeAccount: async () => ({ telegramConnected: false, telegramSummary: null, alerts: null }) }));
vi.mock('@/lib/investor-filings', () => ({ getStoredFundMoves: async () => [] }));

import { CurrencyNotSet } from '@/components/CurrencyNotSet';
import { DataUnavailable } from '@/components/DataUnavailable';
import { SimpleGoal } from '@/components/simple/SimpleGoal';
import { bookTotals } from '@/lib/portfolio-totals';

type GoalProps = { accountCurrency?: string | null; goalCurrency?: string | null; bookValue?: number; currency?: string };

/** Every SimpleGoal element anywhere in the page's tree: children, props, and the widget list's nodes. */
function goalCards(node: unknown, found: ReactElement<GoalProps>[] = [], seen = new Set<unknown>(), kind: unknown = SimpleGoal): ReactElement<GoalProps>[] {
  if (!node || typeof node !== 'object' || seen.has(node)) return found;
  seen.add(node);
  if (Array.isArray(node)) {
    for (const item of node) goalCards(item, found, seen, kind);
    return found;
  }
  if (isValidElement(node)) {
    if (node.type === kind) found.push(node as ReactElement<GoalProps>);
    goalCards(node.props, found, seen, kind);
    return found;
  }
  for (const value of Object.values(node as Record<string, unknown>)) goalCards(value, found, seen, kind);
  return found;
}

async function buildHome(): Promise<ReactNode> {
  const page = (await import('@/app/page')) as unknown as { default: (props: object) => Promise<ReactNode> };
  return page.default({ searchParams: Promise.resolve({}) });
}

beforeEach(() => {
  vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'https://example.supabase.co');
  vi.stubEnv('NEXT_PUBLIC_SUPABASE_ANON_KEY', 'test-anon-key');
});

afterEach(() => {
  vi.unstubAllEnvs();
  constraints.value = null;
  page.extra = {};
});

describe('the goal card on signed-in Home', () => {
  it('is given the account currency the reader saved', async () => {
    constraints.value = { baseCurrency: 'AUD', cashAvailable: 0 };
    const cards = goalCards(await buildHome());
    expect(cards).toHaveLength(1);
    expect(cards[0].props.accountCurrency).toBe('AUD');
    expect(cards[0].props.goalCurrency).toBe('AUD');
  });

  it("totals US and Australian shares at the page's own rate, so it agrees with the first card's total", async () => {
    const held = (symbol: string, currency: string, value: number) => ({ ...demoDashboardData.portfolio[0], symbol, currency, quantity: 1, currentPrice: value, marketValue: value, averageBuyPrice: value });
    const portfolio = [held('NVDA', 'USD', 1200), held('BHP.AX', 'AUD', 1500)];
    // US$1 is A$1.50 on the page; the other reader in this file says about A$1.54.
    const fx = { asOf: '24 Dec', usdPer: { AUD: 1 / 1.5 } };
    page.extra = { portfolio, fx };
    constraints.value = { baseCurrency: 'AUD', cashAvailable: 0 };
    const cards = goalCards(await buildHome());
    expect(cards).toHaveLength(1);
    expect(cards[0].props.currency).toBe('AUD');
    expect(cards[0].props.bookValue).toBeCloseTo(3300, 2);
    // The first card works its total out with the same call and the same rate.
    expect(cards[0].props.bookValue).toBe(bookTotals(portfolio, 'AUD', 0, fx).value);
  });

  it('is given none when the reader saved none, never a filled-in US dollar', async () => {
    constraints.value = { baseCurrency: null };
    const cards = goalCards(await buildHome());
    expect(cards).toHaveLength(1);
    expect(cards[0].props.accountCurrency).toBeNull();
  });

  it('says a currency that could not be read was not loaded, and "not set" only when none is saved', async () => {
    const drawn = async (kind: unknown) => goalCards(await buildHome(), [], new Set(), kind).length;
    constraints.value = { unread: true };
    expect(await drawn(DataUnavailable)).toBeGreaterThan(0);
    expect(await drawn(CurrencyNotSet)).toBe(0);
    constraints.value = { baseCurrency: null };
    expect(await drawn(CurrencyNotSet)).toBeGreaterThan(0);
    expect(await drawn(DataUnavailable)).toBe(0);
  });
});
