// @vitest-environment jsdom
/**
 * "Past your limit" on Home (goal-limit-home-card-v3.html), as Next for you draws it above its own card. The rules have
 * their own tests (lib/next-rows pastLimit); here is what is said, what each button does, and what is never said.
 */
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { renderToString } from 'react-dom/server';
import type { ComponentProps } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { NextForYou } from '@/components/simple/NextForYou';
import { OPEN_LAUNCHER_EVENT, type LauncherRequest } from '@/lib/launcher-events';
import { marksIn, NEXT_AWAY_COOKIE } from '@/lib/next-away';
import type { PortfolioHolding } from '@/types/scanner';

type Props = ComponentProps<typeof NextForYou>;

const held = (symbol: string, marketValue: number, over: Partial<PortfolioHolding> = {}) =>
  ({
    symbol, quantity: 10, averagePrice: 100, currentPrice: 110, marketValue, unrealisedPnl: 100, unrealisedPnlPercent: 10, portfolioWeight: marketValue / 400,
    currency: 'AUD', riskState: 'neutral', priceAsOf: '2026-12-23T05:10:00Z', purchaseDate: '2024-03-04', ...over,
  }) as PortfolioHolding;
/** A$40,000 in all, as drawn. */
const ONE = [held('CBA.AX', 15_200), held('BHP.AX', 6_400), held('WES.AX', 6_400), held('CSL.AX', 6_000), held('NAB.AX', 6_000)];
const TWO = [held('CBA.AX', 15_200), held('BHP.AX', 9_600), held('WES.AX', 5_200), held('CSL.AX', 5_000), held('NAB.AX', 5_000)];

/** An account with a limit of 20% and nothing else to say. Thu 24 Dec 2026, 2pm in Sydney. */
const props = (over: Partial<Props> = {}): Props => ({
  place: 'account', mode: 'supabase', reader: 'one', away: [], nowIso: '2026-12-24T03:00:00Z', holdings: ONE, signals: [], maxPositionPct: 20, baseCurrency: 'AUD',
  // A level on the largest holding, so there is no row to set one.
  watchlist: [{ symbol: 'CBA.AX', targetBuyZone: 90, currentPrice: 110, priceAsOf: '2026-12-23T05:10:00Z' }] as Props['watchlist'], watchedSymbols: ['CBA.AX'], calendarSource: 'live',
  events: [{ id: 'z', date: '2026-12-29', type: 'earnings', ticker: 'ZZZ', title: 'ZZZ results', importance: 'medium' }] as Props['events'],
  account: { telegramConnected: true, setupDone: true, failedMessage: 'none' }, ...over,
});
const card = () => screen.queryByRole('region', { name: 'Past your limit' });
const kept = () => marksIn(document.cookie.match(new RegExp(`${NEXT_AWAY_COOKIE}=([^;]*)`))?.[1]);
const press = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));

afterEach(() => {
  cleanup();
  document.cookie = `${NEXT_AWAY_COOKIE}=; path=/; max-age=0`;
});

describe('the card', () => {
  it('says one fact, the limit and the day of the prices, and draws the share against the limit', () => {
    render(<NextForYou {...props()} />);
    expect(card()!.textContent).toContain('CBA.AX is 38% of your portfolioYour limit is 20% · prices Wed 23 Dec');
    const bar = within(card()!).getByRole('img', { name: 'CBA.AX is 38% of your portfolio, past your limit of 20%' });
    expect(bar.querySelector<HTMLElement>('[data-range-fill]')?.style.width).toBe('38%');
    expect(bar.querySelector<HTMLElement>('[data-range-mark]')?.style.left).toBe('20%');
    expect(screen.queryByText('Nothing needs you today')).toBeNull();
  });

  it('is the same for an account, for Solo and for a visitor with their own names', () => {
    for (const over of [{}, { place: 'solo', mode: 'solo', account: undefined }, { place: 'visitor', mode: 'solo', account: undefined }] as Partial<Props>[]) {
      render(<NextForYou {...props(over)} />);
      expect(card()!.textContent).toContain('CBA.AX is 38% of your portfolio');
      cleanup();
    }
  });

  it('is not there for a reader who set no limit, and nothing holds them to Lyra\'s 20%', () => {
    const { container } = render(<NextForYou {...props({ maxPositionPct: null })} />);
    expect(card()).toBeNull();
    expect(container.textContent).not.toMatch(/CBA\.AX|20%/);
    expect(screen.getByText('Nothing needs you today')).toBeTruthy();
  });

  it('is not there when nothing is past the limit, nor while a device is being read', () => {
    const { container, rerender } = render(<NextForYou {...props({ maxPositionPct: 40 })} />);
    expect(container.querySelector('[data-past-limit]')).toBeNull();
    rerender(<NextForYou {...props()} reading />);
    expect(container.textContent).toBe('');
  });

  it('never says what to do with the holding, on the card or behind it', () => {
    render(<NextForYou {...props({ holdings: TWO })} />);
    press(/^CBA\.AX is 38%/);
    expect(document.body.textContent).not.toMatch(/\b(?:sell|buy|trim|trimming|reduce|cut|rebalance|too (?:much|big|large)|concentrated|should|consider)\b/i);
  });
});

describe('What it means', () => {
  it('gives the gap in money and in points, and where each figure comes from', () => {
    render(<NextForYou {...props()} />);
    press('What it means');
    const sheet = screen.getByRole('dialog', { name: 'CBA.AX and your limit' });
    expect(sheet.textContent).toContain('Prices Wed 23 Dec');
    expect(sheet.textContent).toContain('Past your limit byA$7,20018 points over 20%');
    expect(Array.from(sheet.querySelectorAll('[data-key-value]'), (row) => row.textContent)).toEqual(['You holdA$15,200', 'Your limit20% of A$40,000A$8,000']);
    expect(within(sheet).getByRole('link', { name: /^Change my limit/ }).getAttribute('href')).toBe('/onboarding?beat=capital&only=1');
    fireEvent.click(within(sheet).getByRole('button', { name: 'Back' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(card()).not.toBeNull();
  });

  it('gives points alone where the money cannot be worked out', () => {
    const holdings = [held('CBA.AX', 1000, { portfolioWeight: Number.NaN }), held('NVDA', 1000, { portfolioWeight: Number.NaN, currency: 'USD' })];
    render(<NextForYou {...props({ holdings, fx: { asOf: '24 Dec', usdPer: { AUD: 0.25 } }, baseCurrency: null })} />);
    expect(card()!.textContent).toMatch(/NVDA is 80% of your portfolioYour limit is 20% · prices .* · rate 24 Dec/);
    press('What it means');
    const sheet = screen.getByRole('dialog');
    expect(sheet.textContent).toContain('Past your limit by60points');
    expect(sheet.textContent).not.toMatch(/\$/);
  });

  it('says whose exchange rate the share is worked out at, on the card and behind it, only where one was used', () => {
    const fx = { asOf: '24 Dec', usdPer: { AUD: 0.25 }, source: 'European Central Bank, worked out by Lyra from euro rates' };
    const said = 'Exchange rate: European Central Bank, worked out by Lyra from euro rates';
    const holdings = [held('CBA.AX', 1000, { portfolioWeight: Number.NaN }), held('NVDA', 1000, { portfolioWeight: Number.NaN, currency: 'USD' })];
    render(<NextForYou {...props({ holdings, fx })} />);
    expect(within(card()!).getAllByText(said)).toHaveLength(1);
    press('What it means');
    expect(within(screen.getByRole('dialog')).getByText(said)).toBeTruthy();
    cleanup();
    render(<NextForYou {...props({ fx })} />);
    expect(card()!.textContent).not.toContain('Exchange rate');
  });

  it('asks Ask about it without the name going into an address, and only for an account, whose holdings Ask is given', () => {
    const asked = vi.fn();
    const listen = (event: Event) => asked((event as CustomEvent<LauncherRequest>).detail);
    window.addEventListener(OPEN_LAUNCHER_EVENT, listen);
    render(<NextForYou {...props()} />);
    const before = window.location.href;
    press('What it means');
    press(/^Ask about it/);
    window.removeEventListener(OPEN_LAUNCHER_EVENT, listen);
    expect(asked).toHaveBeenCalledWith({ slot: 'chat', ask: { card: 'Past your limit', question: 'How much of my portfolio is CBA.AX, and what limit did I set?', about: 'CBA.AX' } });
    expect(window.location.href).toBe(before);
    expect(screen.queryByRole('dialog')).toBeNull();
    cleanup();
    render(<NextForYou {...props({ place: 'solo', mode: 'solo', account: undefined })} />);
    press('What it means');
    expect(screen.queryByRole('button', { name: /^Ask about it/ })).toBeNull();
  });
});

describe('Not now', () => {
  it('leaves one row that shows it again, and keeps no name in the cookie', () => {
    render(<NextForYou {...props()} />);
    press('Not now');
    expect(card()).toBeNull();
    expect(document.activeElement?.hasAttribute('data-past-limit')).toBe(true);
    expect(document.cookie).not.toMatch(/CBA|limit:/);
    expect(screen.queryByText('Nothing needs you today')).toBeNull();
    const back = screen.getByRole('button', { name: /^1 flag put away/ });
    expect(back.textContent).toBe('1 flag put awayCBA.AX · press to show it again');
    fireEvent.click(back);
    expect(card()).not.toBeNull();
    expect(kept()).toEqual([]);
  });

  it('lasts on the next visit until the share changes, and is that reader\'s alone', () => {
    render(<NextForYou {...props()} />);
    press('Not now');
    const away = kept();
    const visit = (over: Partial<Props>) => renderToString(<NextForYou {...props({ away, ...over })} />);
    const drifted = (share: number) => ONE.map((h) => (h.symbol === 'CBA.AX' ? { ...h, portfolioWeight: share } : h));
    expect(visit({})).not.toContain('CBA.AX is');
    expect(visit({ holdings: drifted(38.3) })).not.toContain('CBA.AX is');
    expect(visit({ holdings: drifted(39) })).toContain('CBA.AX is 39% of your portfolio');
    expect(visit({ reader: 'two' })).toContain('CBA.AX is 38% of your portfolio');
  });
});

describe('two holdings past the limit', () => {
  it('counts them, opens each on its own, and puts both away with one press', () => {
    render(<NextForYou {...props({ holdings: TWO })} />);
    expect(within(card()!).getByText('2 holdings')).toBeTruthy();
    expect(within(card()!).getAllByRole('button').map((button) => button.textContent)).toEqual([
      expect.stringContaining('CBA.AX is 38%'), expect.stringContaining('BHP.AX is 24%'), 'Not now',
    ]);
    press(/^BHP\.AX is 24%/);
    expect(screen.getByRole('dialog', { name: 'BHP.AX and your limit' }).textContent).toContain('A$1,600');
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    press('Not now');
    expect(card()).toBeNull();
    const back = screen.getByRole('button', { name: /^2 flags put away/ });
    expect(back.textContent).toContain('CBA.AX, BHP.AX · press to show them again');
    fireEvent.click(back);
    expect(within(card()!).getByText('2 holdings')).toBeTruthy();
  });

  it('Stop flagging takes that one name away for good, and leaves the other', async () => {
    render(<NextForYou {...props({ holdings: TWO })} />);
    press(/^CBA\.AX is 38%/);
    press(/^Stop flagging CBA\.AX/);
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(card()!.textContent).toContain('BHP.AX is 24%');
    expect(card()!.textContent).not.toContain('CBA.AX');
    const away = kept();
    cleanup();
    // Its share has moved since, and it is still not flagged. The way back is still there.
    render(<NextForYou {...props({ away, holdings: TWO.map((h) => (h.symbol === 'CBA.AX' ? { ...h, portfolioWeight: 45 } : h)) })} />);
    expect(card()!.textContent).not.toContain('CBA.AX');
    press(/^1 flag put away/);
    expect(card()!.textContent).toContain('CBA.AX is 45%');
  });
});
