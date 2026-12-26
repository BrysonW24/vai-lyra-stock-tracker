/** @vitest-environment jsdom */
import { cleanup, render, screen } from '@testing-library/react';
import { isValidElement, type ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const at = vi.hoisted(() => ({ data: {} as Record<string, unknown>, saved: {} as Record<string, unknown>, money: null as unknown, market: null as unknown, fall: { state: 'none' } as unknown }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), back: vi.fn() }), usePathname: () => '/goal/pictures' }));
vi.mock('@/components/AppShell', () => ({ AppShell: ({ children }: { children: ReactNode }) => <main>{children}</main> }));
vi.mock('@/lib/data', () => ({ getDashboardData: async () => at.data }));
vi.mock('@/lib/ai/user-context', () => ({ getUserConstraints: async () => at.money }));
vi.mock('@/lib/goal-saved', () => ({ readSavedGoal: async () => at.saved }));
vi.mock('@/lib/goal-road-read', () => ({ readGoalRoad: async () => ({}) }));
vi.mock('@/components/goal/RoadPage', () => ({ RoadPage: () => <p>the road</p> }));
vi.mock('@/lib/goal-pictures-read', () => ({ readMarketPictures: async () => at.market, readFallLimit: async () => at.fall }));
import { demoDashboardData } from '@/lib/demo-data';
import { marketPictures } from '@/lib/goal-pictures';
const { default: GoalPicturesPage } = await import('../page');
const { default: GoalPage } = await import('../../page');

/** A part of the page that waits for a read: found by its name and awaited, since this renderer can't. */
async function partOf(node: ReactNode, name: string): Promise<ReactNode> {
  const all: unknown[] = [node];
  for (const next of all) {
    if (Array.isArray(next)) all.push(...next);
    else if (isValidElement<Record<string, unknown>>(next)) {
      if (typeof next.type === 'function' && next.type.name === name) return (next.type as (props: object) => Promise<ReactNode>)(next.props);
      all.push(next.props.children, next.props.fallback);
    }
  }
  throw new Error(`no ${name} on the page`);
}
const open = (params: Record<string, string>) => GoalPicturesPage({ searchParams: Promise.resolve(params) });
const text = () => document.body.textContent ?? '';
const hrefOf = (name: string) => screen.getByRole('link', { name }).getAttribute('href');

const goal = { kind: 'amount', targetValue: 250_000, targetDate: '2034-06-30', startAmount: 82_000, startDate: '2026-06-24', monthlyAddition: 500, additionDay: 24, currency: 'AUD' };
/** Five years of -15%, then fifteen of +25%, from 2000. */
const market = marketPictures({ firstMonth: '2000-01', moves: [...Array.from({ length: 5 }, () => 0.85), ...Array.from({ length: 15 }, () => 1.25)].flatMap((move) => [...Array.from({ length: 11 }, () => 1), move]) })!;

beforeEach(() => {
  at.data = { mode: 'supabase', portfolio: [] };
  at.saved = { state: 'saved', goal };
  at.money = { baseCurrency: 'AUD', cashAvailable: 0, maxPositionSizePct: 25 };
  at.market = { market, lastMonth: 'Oct 2026' };
  at.fall = { state: 'none' };
});
afterEach(cleanup);

describe('/goal/pictures, the six cards', () => {
  it('opens on the first card, worked out from the reader’s own goal, with Next to the second', async () => {
    render(await open({}));
    expect(screen.getByRole('heading', { name: 'Growth on growth' })).toBeTruthy();
    expect(text()).toContain('Your goal in six pictures · 1 of 6');
    expect(text()).toContain('Growth in year 8');
    expect(text()).toMatch(/Arithmetic on your answers at \d+(\.\d)?% a year, from the day you set your goal\s+Not a forecast/);
    expect(hrefOf('Next')).toBe('/goal/pictures?card=2');
    expect(screen.queryByRole('link', { name: 'Set a goal' })).toBeNull();
  });

  it('with no goal, runs on the example, says so and offers Set a goal', async () => {
    at.saved = { state: 'none' };
    render(await open({}));
    expect(text()).toContain('A goal in six pictures · 1 of 6');
    expect(text()).toContain('A$1,370');
    expect(text()).toContain('An example: A$10,000 at 8% a year');
    expect(hrefOf('Set a goal')).toBe('/goal/set');
  });

  it('a goal with no date has no growth to draw, so it is the example with Change your goal', async () => {
    at.saved = { state: 'saved', goal: { ...goal, targetDate: null } };
    render(await open({ card: '3' }));
    expect(text()).toContain('A 1% yearly fee takes');
    expect(text()).toContain('An example: A$10,000 at 8% a year');
    expect(hrefOf('Change your goal')).toBe('/goal/set');
  });

  it.each([['0'], ['7'], ['two'], ['1.5']])('an address that names no card (%s) opens the first', async (card) => {
    render(await open({ card }));
    expect(screen.getByRole('heading', { name: 'Growth on growth' })).toBeTruthy();
  });

  it('card 4 is the reader’s own biggest holding, and with none the spreads alone', async () => {
    render(await open({ card: '4' }));
    expect(text()).toContain('If your only share halved');
    cleanup();
    at.data = { mode: 'supabase', portfolio: [{ ...demoDashboardData.portfolio[0]!, symbol: 'NVDA', currency: 'USD' }] };
    at.money = { baseCurrency: 'USD', cashAvailable: 0 };
    render(await open({ card: '4' }));
    expect(text()).toContain('If NVDA halved');
    expect(text()).toContain('Off everything you hold, at 100% in one share');
  });

  it('the sample’s holdings are nobody’s: signed out, card 4 names no share', async () => {
    at.data = { mode: 'demo', portfolio: demoDashboardData.portfolio };
    at.saved = { state: 'signed_out' };
    render(await open({ card: '4' }));
    expect(text()).toContain('If your only share halved');
    expect(text()).not.toContain('NVDA');
  });

  it('a goal that could not be read is not "no goal": cards 1 to 3 say so, with no example and no Set a goal', async () => {
    at.saved = { state: 'unread' };
    for (const card of ['1', '2', '3']) {
      render(await open({ card }));
      expect(text()).toContain('Your goal could not be read just now.');
      expect(text()).toContain('No figure is shown in its place.');
      expect(text()).toContain(`Your goal in six pictures · ${card} of 6`);
      expect(text()).not.toMatch(/An example|A\$\d/);
      expect(screen.queryByRole('link', { name: 'Set a goal' })).toBeNull();
      expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy();
      expect(hrefOf('Next')).toBe(`/goal/pictures?card=${Number(card) + 1}`);
      cleanup();
    }
  });

  it('with the goal unread, cards 5 and 6 keep the market’s years and leave out the lines about the goal', async () => {
    at.saved = { state: 'unread' };
    render(await partOf(await open({ card: '5' }), 'MarketCard'));
    expect(text()).toContain('5 of 20 years');
    expect(text()).not.toContain('would take');
    expect(screen.queryByRole('link', { name: 'Set a goal' })).toBeNull();
    cleanup();
    render(await partOf(await open({ card: '6' }), 'MarketCard'));
    expect(text()).toContain('13.5% a year');
    expect(text()).not.toMatch(/The example uses|Your goal needs/);
  });

  it('cards 5 and 6 come from the market’s years and name their source', async () => {
    render(await partOf(await open({ card: '5' }), 'MarketCard'));
    expect(text()).toContain('5 of 20 years');
    expect(text()).toMatch(/to Oct 2026\s+US shares with dividends, in US dollars/);
    expect(hrefOf('Next')).toBe('/goal/pictures?card=6');
    cleanup();
    render(await partOf(await open({ card: '6' }), 'MarketCard'));
    expect(text()).toContain('13.5% a year');
    expect(hrefOf('Back to your goal')).toBe('/goal');
  });

  it('when the market history did not load, says so, shows no figure, and Next still works', async () => {
    at.market = null;
    render(await partOf(await open({ card: '5' }), 'MarketCard'));
    expect(text()).toContain('The market history did not load.');
    expect(text()).toContain('No figure is shown in its place.');
    expect(text()).not.toMatch(/\d+ of \d+ years/);
    expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy();
    expect(hrefOf('Next')).toBe('/goal/pictures?card=6');
  });
});

describe('/goal/pictures, what each limit means', () => {
  it('the first limit is the reader’s own answer, with where to change it', async () => {
    render(await open({ limit: 'one-share' }));
    expect(screen.getByRole('heading', { name: 'Most in one share' })).toBeTruthy();
    expect(text()).toContain('What it means');
    expect(text()).toContain('Your limit');
    expect(text()).toContain('25%');
    expect(hrefOf('Change my limit')).toBe('/onboarding?beat=capital&only=1');
  });

  it('settings that were not read give no limit and no figure', async () => {
    at.money = null;
    render(await open({ limit: 'one-share' }));
    expect(text()).toContain('Your limit could not be read.');
    expect(text()).not.toMatch(/\d%/);
  });

  it('settings whose read failed give no limit, and never say the reader set none', async () => {
    at.money = { unread: true };
    render(await open({ limit: 'one-share' }));
    expect(text()).toContain('Your limit could not be read.');
    expect(text()).not.toContain('You set none');
    expect(text()).not.toMatch(/\d%/);
    expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy();
  });

  it('when only the currency was not read, that is what is named, and no share is worked out', async () => {
    at.money = { fromProfile: true, unread: true, maxPositionSizePct: 25 };
    render(await open({ limit: 'one-share' }));
    expect(text()).toContain('Your currency could not be read.');
    expect(text()).not.toContain('Your limit could not be read.');
    expect(text()).not.toMatch(/\d%/);
  });

  it('holdings that were not read are named as the thing that failed', async () => {
    at.data = { mode: 'supabase', portfolio: [], unavailable: true };
    render(await open({ limit: 'one-share' }));
    expect(text()).toContain('Your holdings could not be read.');
    expect(text()).not.toContain('Your limit could not be read.');
    expect(text()).not.toMatch(/\d%/);
  });

  it('holdings with no price are not "no shares", and a priced one beside them names what was left out', async () => {
    const held = { ...demoDashboardData.portfolio[0]!, currency: 'AUD' };
    const unpriced = { ...held, symbol: 'XRO.AX', marketValue: Number.NaN, currentPrice: Number.NaN };
    at.data = { mode: 'supabase', portfolio: [unpriced] };
    render(await open({ limit: 'one-share' }));
    expect(text()).toContain('Your holdings could not be counted');
    expect(text()).not.toContain('You hold no shares yet');
    cleanup();
    at.data = { mode: 'supabase', portfolio: [{ ...held, symbol: 'CBA.AX', marketValue: 5_000 }, unpriced] };
    render(await open({ limit: 'one-share' }));
    expect(text()).toContain('CBA is 100%');
    expect(text()).not.toContain('100% today');
    expect(text()).toContain('Prices: ');
    expect(text()).toMatch(/Not counted: XRO\s+Each part is of the rest/);
    cleanup();
    render(await open({ card: '4' }));
    expect(text()).toMatch(/Not counted: XRO\s+Each part is of the rest/);
  });

  it('a share in a currency with no rate is left out and named, and is never said to have no price', async () => {
    const held = { ...demoDashboardData.portfolio[0]!, currency: 'AUD', symbol: 'CBA.AX', marketValue: 5_000 };
    // No rate is read here, so the US share cannot be brought into an Australian-dollar total.
    at.data = { mode: 'supabase', portfolio: [held, { ...held, symbol: 'NVDA', currency: 'USD', marketValue: 5_000 }] };
    render(await open({ limit: 'one-share' }));
    expect(text()).toContain('CBA is 100%');
    expect(text()).not.toContain('100% today');
    expect(text()).toContain('Prices: ');
    expect(text()).toMatch(/Not counted: NVDA\s+Each part is of the rest/);
    expect(text()).not.toContain('no price');
    cleanup();
    render(await open({ card: '4' }));
    expect(text()).toMatch(/Not counted: NVDA\s+Each part is of the rest/);
  });

  it('card 4 with holdings that could not be counted or read says so under the general picture', async () => {
    const unpriced = { ...demoDashboardData.portfolio[0]!, currency: 'AUD', symbol: 'XRO.AX', marketValue: Number.NaN, currentPrice: Number.NaN };
    at.data = { mode: 'supabase', portfolio: [unpriced] };
    render(await open({ card: '4' }));
    expect(text()).toContain('If your only share halved');
    expect(text()).toContain('Your holdings could not be counted');
    cleanup();
    at.data = { mode: 'supabase', portfolio: [], unavailable: true };
    render(await open({ card: '4' }));
    expect(text()).toContain('Your holdings could not be counted');
    cleanup();
    at.data = { mode: 'supabase', portfolio: [] };
    render(await open({ card: '4' }));
    expect(text()).not.toContain('Your holdings could not be counted');
  });

  it('the second limit never writes a money figure: it counts from the highest point, not from today', async () => {
    at.data = { mode: 'supabase', portfolio: [{ ...demoDashboardData.portfolio[0]!, currency: 'AUD', symbol: 'CBA.AX', marketValue: 85_000 }] };
    at.fall = { state: 'set', pct: 25 };
    render(await partOf(await open({ limit: 'fall' }), 'FallLimit'));
    expect(text()).toContain('Below the highest your holdings have been');
    expect(text()).not.toMatch(/A\$\d|down to/);
  });

  it('the second limit: set, not set, and a read that failed are three different things', async () => {
    at.fall = { state: 'set', pct: 25 };
    render(await partOf(await open({ limit: 'fall' }), 'FallLimit'));
    expect(text()).toContain('25%');
    expect(hrefOf('Change my limit')).toBe('/portfolio');
    cleanup();
    at.fall = { state: 'none' };
    render(await partOf(await open({ limit: 'fall' }), 'FallLimit'));
    expect(text()).toContain('Not set');
    expect(hrefOf('Set my limit')).toBe('/portfolio');
    cleanup();
    at.fall = { state: 'unread' };
    render(await partOf(await open({ limit: 'fall' }), 'FallLimit'));
    expect(text()).toContain('Your limit could not be read.');
    expect(text()).not.toContain('Not set');
  });

  it('signed out there are no limits of the reader’s to show', async () => {
    at.data = { mode: 'demo', portfolio: demoDashboardData.portfolio };
    at.saved = { state: 'signed_out' };
    render(await open({ limit: 'one-share' }));
    expect(text()).toContain('Your limits are kept with your account.');
    expect(hrefOf('Sign in')).toBe('/auth/login');
  });
});

describe('/goal, one tap down', () => {
  it('has a row to the six pictures and one to each limit', async () => {
    render(await GoalPage({}));
    const row = screen.getByRole('link', { name: /^See it in six pictures/ });
    // The page opens on the first card, so a card in this address would change nothing.
    expect(row.getAttribute('href')).toBe('/goal/pictures');
    expect(row.textContent).toContain('Growth, adding, fees, spread, falls, the long run');
    expect(screen.getByRole('link', { name: /^Most in one share/ }).getAttribute('href')).toBe('/goal/pictures?limit=one-share');
    expect(screen.getByRole('link', { name: /^Deepest fall you would sit through/ }).getAttribute('href')).toBe('/goal/pictures?limit=fall');
  });

  it('signed out there are no rows', async () => {
    at.data = { mode: 'demo', portfolio: [] };
    at.saved = { state: 'signed_out' };
    render(await GoalPage({}));
    expect(screen.queryByRole('link', { name: /six pictures/ })).toBeNull();
  });
});
