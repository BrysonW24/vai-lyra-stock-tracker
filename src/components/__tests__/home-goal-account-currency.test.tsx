/**
 * Signed-in Home gives the goal card the reader's saved account currency, as Solo Home does. Without
 * it, a book that could not be converted said nothing about the currency the account is kept in.
 * The page is built with its reads stubbed and the goal card's props are read from what it returns;
 * nothing is rendered.
 */
import { isValidElement, type ReactElement, type ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { demoDashboardData } from '@/lib/demo-data';

const constraints = vi.hoisted(() => ({ value: null as null | { baseCurrency: string | null; cashAvailable?: number } }));

vi.mock('next/server', () => ({ after: vi.fn() }));
// Home reads its cookies on every visit; none is set here.
vi.mock('next/headers', () => ({ cookies: async () => ({ get: () => undefined }) }));
vi.mock('@/lib/data', () => ({ getDashboardData: async () => ({ ...demoDashboardData, mode: 'supabase' }) }));
vi.mock('@/lib/ai/user-context', () => ({ getUserConstraints: async () => constraints.value }));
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

import { SimpleGoal } from '@/components/simple/SimpleGoal';

type GoalProps = { accountCurrency?: string | null; goalCurrency?: string | null };

/** Every SimpleGoal element anywhere in the page's tree: children, props, and the widget list's nodes. */
function goalCards(node: unknown, found: ReactElement<GoalProps>[] = [], seen = new Set<unknown>()): ReactElement<GoalProps>[] {
  if (!node || typeof node !== 'object' || seen.has(node)) return found;
  seen.add(node);
  if (Array.isArray(node)) {
    for (const item of node) goalCards(item, found, seen);
    return found;
  }
  if (isValidElement(node)) {
    if (node.type === SimpleGoal) found.push(node as ReactElement<GoalProps>);
    goalCards(node.props, found, seen);
    return found;
  }
  for (const value of Object.values(node as Record<string, unknown>)) goalCards(value, found, seen);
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
});

describe('the goal card on signed-in Home', () => {
  it('is given the account currency the reader saved', async () => {
    constraints.value = { baseCurrency: 'AUD', cashAvailable: 0 };
    const cards = goalCards(await buildHome());
    expect(cards).toHaveLength(1);
    expect(cards[0].props.accountCurrency).toBe('AUD');
    expect(cards[0].props.goalCurrency).toBe('AUD');
  });

  it('is given none when the reader saved none, never a filled-in US dollar', async () => {
    constraints.value = { baseCurrency: null };
    const cards = goalCards(await buildHome());
    expect(cards).toHaveLength(1);
    expect(cards[0].props.accountCurrency).toBeNull();
  });
});
