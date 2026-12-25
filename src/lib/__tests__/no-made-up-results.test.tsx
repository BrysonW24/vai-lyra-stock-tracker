// @vitest-environment jsdom
/**
 * Made-up results never reach a reader (Lyra-comms, 24 Dec 2026). A table of invented win rates used to stand in when
 * the real history was short or could not be read, and three places read it: the signal drawer, Plan a trade and Ask.
 * Each is run here end to end over one fake database that pages and counts as the real one does, for 0, 1, 6, 19 and 20 results and for
 * every way a read fails, signed in and on Look around.
 */
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { NextRequest } from 'next/server';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { demoDashboardData } from '@/lib/demo-data';
import type { DashboardData } from '@/types/scanner';
import { installMemoryStorage } from '../../../tests/setup/memory-storage';

interface Row { id: string; symbol: string; signal_status: string; return_5d: number | null; return_20d: number | null; signal_candle_time: string }
type Failure = 'error' | 'throw' | 'no client' | 'no count' | 'rows missing' | 'hang' | null;

const world = vi.hoisted(() => ({ rows: [] as unknown[], fail: null as string | null, data: null as unknown, constraints: null as unknown, goodClients: 0, asked: 0, status: 'strong_setup' }));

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
vi.mock('@/lib/live-signals', async (original) => ({ ...(await original<object>()), buildLiveSignal: async () => ({ status: world.status }) }));
vi.mock('@/lib/trading/paper-account-repo', () => ({ getPaperAccountSummaryAuthAware: async () => ({ positions: [] }) }));
vi.mock('@/components/AppShell', () => ({ AppShell: ({ children }: { children: ReactNode }) => <main>{children}</main> }));
vi.mock('@/components/TickerLogo', () => ({ TickerLogo: () => null }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }), usePathname: () => '/plan' }));

import { GET } from '@/app/api/signals/[symbol]/route';
import PlanPage from '@/app/plan/page';
import { SignalDrawer } from '@/components/SignalDrawer';
import { readTradePlan } from '@/lib/ai/tools';
import { resetCacheForTests } from '@/lib/cache';
import { testScore, type ScoreTestRow } from '@/lib/score-test';
import { readSignalHistory } from '@/lib/signal-history';

/** Pages and counts the way the real client does: 1,000 rows at most, and a count only when one is asked for. */
function query(table: string) {
  const rows = table === 'signal_outcomes' ? (world.rows as Row[]) : [];
  let counting = false;
  const chain = {
    select: (_columns: string, options?: { count?: string }) => ((counting = options?.count === 'exact'), chain),
    eq: () => chain,
    order: () => chain,
    range: async (from: number, to: number) => {
      world.asked += 1;
      if (world.fail === 'hang') await new Promise(() => {});
      if (world.fail === 'throw') throw new Error('the network dropped');
      if (world.fail === 'error') return { data: null, count: null, error: { code: '57014', message: 'canceling statement due to statement timeout' } };
      const kept = world.fail === 'rows missing' ? rows.slice(1) : rows;
      return { data: kept.slice(from, Math.min(to + 1, from + 1000)), count: counting && world.fail !== 'no count' ? rows.length : null, error: null };
    },
    maybeSingle: async () => ({ data: table === 'stock_tickers' ? { is_active: true } : null, error: null }),
  };
  return chain;
}

const outcome = (id: string, status: string, return20d: number | null): Row => ({
  id, symbol: id.toUpperCase(), signal_status: status, return_5d: 0.4, return_20d: return20d, signal_candle_time: '2026-11-03T19:30:00Z',
});
/** `measured` strong flags of which `rose` cleared costs, each a different stock, among rows no count may take in. */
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
  return screen.getByRole('link', { name: /^Separate past setups/ }).textContent ?? '';
};
const ask = async () => (await readTradePlan({ symbol: 'NVDA', stopPrice: 90 })) as { hasPlan: boolean; note?: string; text: string; pastSignals: Record<string, unknown> };

beforeEach(() => {
  installMemoryStorage();
  world.fail = null;
  world.goodClients = 0;
  world.asked = 0;
  world.status = 'strong_setup';
  resetCacheForTests();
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
  { measured: 0, rose: 0, words: 'No past setup like this has a 20-day result yet.', short: 'None yet' },
  { measured: 1, rose: 0, words: 'The one past setup like this did not rise above costs after 20 trading days.', short: '0 of 1 rose' },
  { measured: 6, rose: 4, words: '4 of 6 separate setups like this rose above costs after 20 trading days.', short: '4 of 6 rose' },
  { measured: 19, rose: 11, words: '11 of 19 separate setups like this rose above costs after 20 trading days.', short: '11 of 19 rose' },
  { measured: 20, rose: 12, words: '12 of 20 separate setups like this rose above costs after 20 trading days.', short: '12 of 20 rose' },
];
const failures: Failure[] = ['error', 'throw', 'no client', 'no count', 'rows missing'];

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
      expect(text).toContain('20 separate setups like this');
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
    expect(text).toContain('Lyra could not read how past setups like this turned out.');
    expect(text).not.toMatch(INVENTED);
    expect(text).not.toContain('measured history');
    expect((await drawerReply()).outcome).toMatchObject({ state: 'unread', sampleSize: null });
  });

  it.each(counts)('the plan shows the real count: $measured', async ({ measured, rose, short }) => {
    world.rows = history(measured, rose);
    expect(await plan()).toBe(`Separate past setupsAfter costs, 20 days on${short}`);
    expect(document.body.textContent).not.toMatch(INVENTED);
  });

  it.each(failures)('the plan says a read that failed (%s) could not be read', async (fail) => {
    world.rows = history(6, 4);
    world.fail = fail;
    expect(await plan()).toBe('Separate past setupsAfter costs, 20 days onCould not be read');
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
    expect(writeText.mock.calls[0]![0]).toContain('- 4 of 6 separate setups like this rose above costs after 20 trading days.');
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

  it.each(failures)('tells the model a read that failed (%s) could not be read', async (fail) => {
    world.rows = history(6, 4);
    world.fail = fail;
    const result = await ask();
    expect(result.pastSignals).toEqual({ state: 'unread', words: 'Lyra could not read how past setups like this turned out' });
    expect(result.text).toContain('- Lyra could not read how past setups like this turned out.');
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

  it('counts a stock once in four weeks however many hours it was flagged, in the drawer, the plan and Ask alike', async () => {
    be('signed in');
    const at = (day: number, hour: number) => new Date(Date.UTC(2026, 6, 6 + day, 14 + hour, 30)).toISOString().replace('.000Z', '+00:00');
    const flagged = (id: string, symbol: string, day: number, hour: number, return20d: number | null): Row => ({ ...outcome(id, 'strong_setup', return20d), symbol, signal_candle_time: at(day, hour) });
    world.rows = [
      // One stock, six hours in a day: flagged first at a loss, then five times at a gain. It counts once, as the loss.
      ...Array.from({ length: 6 }, (_, hour) => flagged(`a${hour}`, 'AAA', 0, hour, hour ? 5 : -2)),
      // The same stock five weeks on is a new setup.
      ...Array.from({ length: 6 }, (_, hour) => flagged(`b${hour}`, 'AAA', 35, hour, 6)),
      // Its first flag has no result yet, so a later hour's result does not stand in for it.
      flagged('c0', 'CCC', 40, 0, null), flagged('c1', 'CCC', 40, 1, 7),
      flagged('d0', 'DDD', 3, 2, 4),
    ];
    const words = '2 of 3 separate setups like this rose above costs after 20 trading days.';
    expect((await drawerReply()).outcome).toMatchObject({ sampleSize: 3, summary: expect.stringContaining(words) });
    expect((await ask()).text).toContain(words);
    expect(await plan()).toContain('2 of 3 rose');
    // The same setups the Track Record's score test counts, with the one still waiting among them.
    const band = testScore(world.rows as ScoreTestRow[]).bands.find((of) => of.signalStatus === 'strong_setup')!;
    expect(band.setups).toBe(4);
  });

  it('reads every page, and never takes the first thousand rows for the whole', async () => {
    world.rows = Array.from({ length: 2300 }, (_, i) => outcome(`p${i}`, 'strong_setup', i < 1500 ? 4 : -4));
    expect((await readSignalHistory(['strong_setup'])).strong_setup).toMatchObject({ measured: 2300, rose: 1500 });
    expect(world.asked).toBe(3);
  });

  it('is kept for the next caller when it was read, and asked again when it was not', async () => {
    world.rows = history(6, 4);
    world.fail = 'error';
    expect((await readSignalHistory(['strong_setup'])).strong_setup!.state).toBe('unread');
    world.fail = null;
    expect((await readSignalHistory(['strong_setup'])).strong_setup).toMatchObject({ measured: 6 });
    const asked = world.asked;
    expect((await readSignalHistory(['strong_setup'])).strong_setup).toMatchObject({ measured: 6 });
    expect(world.asked).toBe(asked);
  });

  it('says a stock that is not a setup is not counted, and shows no panel for it in the drawer', async () => {
    be('signed in');
    world.rows = history(6, 4);
    world.data = { ...(world.data as DashboardData), signals: [{ ...live, status: 'no_signal' }] };
    expect((await ask()).pastSignals).toEqual({ state: 'not_counted', words: 'Lyra counts past results for setups only, and this is not one now' });
    expect(await plan()).toContain('Not a setup now');
    world.status = 'no_signal';
    expect((await drawerReply()).outcome).toBeNull();
  });

  it('counts each status apart, and asks for nothing when there is nothing to ask', async () => {
    world.rows = history(6, 4);
    expect(await readSignalHistory(['strong_setup', 'watchlist_setup', 'strong_setup'])).toMatchObject({
      strong_setup: { state: 'counted', measured: 6, rose: 4 },
      watchlist_setup: { state: 'counted', measured: 30, rose: 30 },
    });
    expect(await readSignalHistory([])).toEqual({});
  });
});
