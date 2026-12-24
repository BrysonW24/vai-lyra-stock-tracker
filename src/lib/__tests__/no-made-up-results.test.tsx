// @vitest-environment jsdom
/**
 * Made-up results never reach a reader (Lyra-comms, 24 Dec 2026). A table of invented win rates used to stand in when
 * the real history was short or could not be read, and three places read it: the signal drawer, Plan a trade and Ask.
 * Each is run here end to end over one fake database that obeys its filters, for 0, 1, 6, 19 and 20 results and for
 * every way a read fails, signed in and on Look around.
 */
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { NextRequest } from 'next/server';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { demoDashboardData } from '@/lib/demo-data';
import type { DashboardData } from '@/types/scanner';
import { installMemoryStorage } from '../../../tests/setup/memory-storage';

interface Row { id: string; signal_status: string; return_5d: number | null; return_20d: number | null; signal_candle_time: string }
type Failure = 'error' | 'throw' | 'no client' | 'no count' | 'one count' | 'hang' | null;

const world = vi.hoisted(() => ({ rows: [] as unknown[], fail: null as string | null, data: null as unknown, constraints: null as unknown, goodClients: 0 }));

vi.mock('@/lib/supabase/server', () => ({
  createSupabaseServerClient: async () => {
    // The drawer's route opens the database twice: once to check the name, then for its past results.
    if (world.fail === 'no client' && world.goodClients-- <= 0) throw new Error('the session could not be read');
    return { from: (table: string) => query(table) };
  },
}));
vi.mock('@/lib/data', async (original) => ({ ...(await original<object>()), getDashboardData: async () => world.data }));
vi.mock('@/lib/ai/user-context', async (original) => ({ ...(await original<object>()), getUserConstraints: async () => world.constraints }));
vi.mock('@/lib/ratelimit', () => ({ rateLimitShared: async () => ({ allowed: true, remaining: 100, retryAfterSec: 0 }) }));
vi.mock('@/lib/live-signals', async (original) => ({ ...(await original<object>()), buildLiveSignal: async () => ({ status: 'strong_setup' }) }));
vi.mock('@/lib/trading/paper-account-repo', () => ({ getPaperAccountSummaryAuthAware: async () => ({ positions: [] }) }));
vi.mock('@/components/AppShell', () => ({ AppShell: ({ children }: { children: ReactNode }) => <main>{children}</main> }));
vi.mock('@/components/TickerLogo', () => ({ TickerLogo: () => null }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }), usePathname: () => '/plan' }));

import { GET } from '@/app/api/signals/[symbol]/route';
import PlanPage from '@/app/plan/page';
import { SignalDrawer } from '@/components/SignalDrawer';
import { readTradePlan } from '@/lib/ai/tools';
import { readSignalHistory } from '@/lib/signal-history';

/** Filters, counts and pages the way the real client does, so a read that forgets a filter counts the wrong rows. */
function query(table: string) {
  let rows = table === 'signal_outcomes' ? (world.rows as Row[]) : [];
  let above = false;
  const at = (row: Row, column: string) => (row as unknown as Record<string, unknown>)[column];
  const failed = () => {
    if (world.fail === 'throw') throw new Error('the network dropped');
    return world.fail === 'error' ? { data: null, count: null, error: { code: '57014', message: 'canceling statement due to statement timeout' } } : null;
  };
  const chain = {
    select: () => chain,
    eq: (column: string, value: unknown) => ((rows = rows.filter((row) => at(row, column) === value)), chain),
    not: (column: string, _is: string, value: unknown) => ((rows = rows.filter((row) => at(row, column) !== value)), chain),
    gt: (column: string, value: number) => ((above = true), (rows = rows.filter((row) => Number(at(row, column)) > value)), chain),
    order: () => chain,
    range: async (from: number, to: number) => failed() ?? { data: rows.slice(from, to + 1), error: null },
    maybeSingle: async () => ({ data: table === 'stock_tickers' ? { is_active: true } : null, error: null }),
    then: (done: (value: unknown) => unknown, lost: (error: unknown) => unknown) =>
      (async () => {
        if (world.fail === 'hang') await new Promise(() => {});
        const uncounted = world.fail === 'no count' || (world.fail === 'one count' && above);
        return failed() ?? { data: null, count: uncounted ? null : rows.length, error: null };
      })().then(done, lost),
  };
  return chain;
}

const outcome = (id: string, status: string, return20d: number | null): Row => ({
  id, signal_status: status, return_5d: 0.4, return_20d: return20d, signal_candle_time: '2026-11-03T19:30:00Z',
});
/** `measured` strong flags of which `rose` cleared costs, among rows no count may take in. */
const history = (measured: number, rose: number) => [
  ...Array.from({ length: measured }, (_, i) => outcome(`s${i}`, 'strong_setup', i < rose ? 4 : i % 2 ? -3 : 0.3)),
  ...Array.from({ length: 30 }, (_, i) => outcome(`w${i}`, 'watchlist_setup', 9)),
  outcome('open', 'strong_setup', null),
];

const [first] = demoDashboardData.signals;
const live = { ...first, symbol: 'NVDA', companyName: 'Nvidia', status: 'strong_setup', close: 100, score: 80, sample: false } as DashboardData['signals'][number];
const readers = ['signed in', 'Look around'] as const;
const be = (reader: (typeof readers)[number]) => {
  const signedIn = reader === 'signed in';
  world.constraints = signedIn ? { cashAvailable: 10_000, baseCurrency: 'USD', maxPositionSizePct: 20 } : null;
  world.data = { ...demoDashboardData, mode: 'supabase', signals: [live], portfolio: [], watchlist: [], ...(signedIn ? { baseCurrency: 'USD', cashAvailable: 10_000 } : { lookAround: true }) };
};

/** Any figure or claim that could only have come from the invented table. */
const INVENTED = /illustrative|sample data|73\.9|\b74%|6\.4%|12\.7|7\.1%|cost-exceeds-edge|gross edge|Costs outweigh|negative-expectancy/i;

const drawerReply = async () => {
  world.goodClients = 1;
  const res = await GET(new NextRequest('http://localhost/api/signals/NVDA'), { params: Promise.resolve({ symbol: 'NVDA' }) });
  return (await res.json()) as { outcome: { summary: string; sampleSize: number | null; state: string } };
};
const drawer = async () => {
  const reply = await drawerReply();
  vi.stubGlobal('fetch', vi.fn(async (url: unknown) => new Response(JSON.stringify(String(url).endsWith('/api/signals') ? reply : { ok: false }))));
  render(<SignalDrawer signal={live} onClose={() => {}} />);
  const heading = await screen.findByText('How setups like this resolved');
  return heading.parentElement!.parentElement!.textContent ?? '';
};
const plan = async () => {
  render(await PlanPage({}));
  if (!screen.queryByLabelText(/^Get out at/)) fireEvent.click(screen.getByRole('button', { name: /^NVDA/ }));
  fireEvent.change(screen.getByLabelText(/^Get out at/), { target: { value: '90' } });
  fireEvent.click(screen.getByText('More'));
  return screen.getByRole('link', { name: /^Past signals like this/ }).textContent ?? '';
};
const ask = async () => (await readTradePlan({ symbol: 'NVDA', stopPrice: 90 })) as { hasPlan: boolean; note?: string; text: string; pastSignals: Record<string, unknown> };

beforeEach(() => {
  installMemoryStorage();
  world.fail = null;
  world.goodClients = 0;
  world.rows = [];
  vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'https://example.supabase.co');
  vi.stubEnv('NEXT_PUBLIC_SUPABASE_ANON_KEY', 'anon');
  vi.stubGlobal('fetch', vi.fn(async () => new Response('{}', { status: 200 })));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.useRealTimers();
});

const counts = [
  { measured: 0, rose: 0, words: 'No past signal like this has a 20-day result yet.', short: 'None yet' },
  { measured: 1, rose: 0, words: 'The one past signal like this did not rise above costs after 20 trading days.', short: '0 of 1 rose' },
  { measured: 6, rose: 4, words: '4 of 6 past signals like this rose above costs after 20 trading days.', short: '4 of 6 rose' },
  { measured: 19, rose: 11, words: '11 of 19 past signals like this rose above costs after 20 trading days.', short: '11 of 19 rose' },
  { measured: 20, rose: 12, words: '12 of 20 past signals like this rose above costs after 20 trading days.', short: '12 of 20 rose' },
];
const failures: Failure[] = ['error', 'throw', 'no client'];

describe.each(readers)('%s', (reader) => {
  beforeEach(() => be(reader));

  it.each(counts)('the drawer shows the real count: $measured', async ({ measured, rose, words }) => {
    world.rows = history(measured, rose);
    const text = await drawer();
    expect(text).not.toMatch(INVENTED);
    if (measured < 20) {
      expect(text).toContain(words);
      expect(text).not.toContain('%');
    } else {
      expect(text).toContain('20 past signals');
      expect(text).toContain('60%');
      expect(text).toContain('Small sample - low confidence.');
    }
    // The badge vouches for a figure, so it is there only when there is one.
    expect(text.includes('measured history')).toBe(measured > 0);
  });

  it.each(failures)('the drawer says a read that failed (%s) could not be read', async (fail) => {
    world.rows = history(6, 4);
    world.fail = fail;
    const text = await drawer();
    expect(text).toContain('Lyra could not read how past signals like this turned out.');
    expect(text).not.toMatch(INVENTED);
    expect(text).not.toContain('measured history');
    expect((await drawerReply()).outcome).toMatchObject({ state: 'unread', sampleSize: null });
  });

  it.each(counts)('the plan shows the real count: $measured', async ({ measured, rose, short }) => {
    world.rows = history(measured, rose);
    expect(await plan()).toBe(`Past signals like thisAfter costs, 20 days on${short}`);
    expect(document.body.textContent).not.toMatch(INVENTED);
  });

  it.each([...failures, 'no count', 'one count'] as Failure[])('the plan says a read that failed (%s) could not be read', async (fail) => {
    world.rows = history(6, 4);
    world.fail = fail;
    expect(await plan()).toBe('Past signals like thisAfter costs, 20 days onCould not be read');
    expect(document.body.textContent).not.toMatch(INVENTED);
  });
});

describe('the copied plan', () => {
  it('carries the same count, and no expectancy', async () => {
    be('signed in');
    world.rows = history(6, 4);
    const writeText = vi.fn(async (_text: string) => {});
    vi.stubGlobal('navigator', { ...window.navigator, clipboard: { writeText } });
    await plan();
    fireEvent.click(screen.getByRole('button', { name: 'Copy these numbers' }));
    expect(writeText.mock.calls[0]![0]).toContain('- 4 of 6 past signals like this rose above costs after 20 trading days.');
    expect(writeText.mock.calls[0]![0]).not.toMatch(/Expectancy|illustrative/i);
  });
});

describe('Ask, signed in', () => {
  beforeEach(() => be('signed in'));

  it.each(counts)('hands the model the real count: $measured', async ({ measured, rose, words }) => {
    world.rows = history(measured, rose);
    const result = await ask();
    expect(result.hasPlan).toBe(true);
    expect(result.text).toContain(`- ${words}`);
    expect(result.pastSignals).toEqual(measured ? { state: 'counted', measured, rose, words: words.slice(0, -1) } : { state: 'none', words: words.slice(0, -1) });
    expect(JSON.stringify(result)).not.toMatch(INVENTED);
    expect(result.text).not.toContain('Expectancy');
  });

  it.each([...failures, 'no count', 'one count'] as Failure[])('tells the model a read that failed (%s) could not be read', async (fail) => {
    world.rows = history(6, 4);
    world.fail = fail;
    const result = await ask();
    expect(result.pastSignals).toEqual({ state: 'unread', words: 'Lyra could not read how past signals like this turned out' });
    expect(result.text).toContain('- Lyra could not read how past signals like this turned out.');
    expect(JSON.stringify(result)).not.toMatch(INVENTED);
  });

  it('never says there is no signal when the signals themselves could not be read', async () => {
    world.data = { ...(world.data as DashboardData), signals: [], unavailable: true };
    const result = (await readTradePlan({ symbol: 'NVDA', entryPrice: 100, stopPrice: 90 })) as Awaited<ReturnType<typeof ask>>;
    expect(result.pastSignals).toMatchObject({ state: 'unread' });
    expect(result.text).not.toContain('no scored signal');
  });

  it('counts nothing for a name Lyra has not scored, or a sample row', async () => {
    world.rows = history(6, 4);
    for (const signals of [[], [{ ...live, sample: true }]]) {
      world.data = { ...(world.data as DashboardData), signals };
      const result = (await readTradePlan({ symbol: 'NVDA', entryPrice: 100, stopPrice: 90 })) as Awaited<ReturnType<typeof ask>>;
      expect(result.pastSignals).toMatchObject({ state: 'no_signal' });
      expect(result.text).not.toContain('4 of 6');
    }
  });
});

describe('Ask, on Look around', () => {
  it('has no account to size against, so it hands the model no plan and no results', async () => {
    be('Look around');
    world.rows = history(6, 4);
    const result = await ask();
    expect(result.hasPlan).toBe(false);
    expect(JSON.stringify(result)).not.toMatch(INVENTED);
  });
});

describe('the count itself', () => {
  it('gives up on a read that never answers, and says so', async () => {
    vi.useFakeTimers();
    world.rows = history(6, 4);
    world.fail = 'hang';
    const read = readSignalHistory(['strong_setup', 'watchlist_setup']);
    await vi.advanceTimersByTimeAsync(5_000);
    expect(await read).toEqual({ strong_setup: { state: 'unread' }, watchlist_setup: { state: 'unread' } });
  });

  it('counts each status apart, and asks for nothing when there is nothing to ask', async () => {
    world.rows = history(6, 4);
    expect(await readSignalHistory(['strong_setup', 'watchlist_setup', 'strong_setup'])).toEqual({
      strong_setup: { state: 'counted', measured: 6, rose: 4 },
      watchlist_setup: { state: 'counted', measured: 30, rose: 30 },
    });
    expect(await readSignalHistory([])).toEqual({});
  });
});
