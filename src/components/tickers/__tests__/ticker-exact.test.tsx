// @vitest-environment jsdom
/**
 * The ticker page drawn to its render (mockups/ticker.html, approved 13 Dec 2026): the render's sections in
 * its order, real figures or "-", one gradient, and a red notice when the live read failed.
 */
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TickerDetail } from '@/components/TickerDetail';
import { TickerActions } from '@/components/tickers/TickerActions';
import { demoDashboardData } from '@/lib/demo-data';
import { addLocalWatchItem, loadLocalWatchlist } from '@/lib/local-watchlist';
import { readClock } from '@/lib/ticker-screen';
import type { SignalRow } from '@/types/scanner';
import { installMemoryStorage } from '../../../../tests/setup/memory-storage';

const save = vi.hoisted(() => vi.fn());
vi.mock('@/lib/account-save', () => ({ accountSave: save }));

const answer = (body: object, status = 200) => Promise.resolve(new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } }));

// Monday 14 Dec 2026, 9:41pm in Sydney: the US close of Friday 11 Dec is the newest session.
const NOW = new Date('2026-12-14T10:41:00Z');
const read: SignalRow = {
  ...demoDashboardData.signals[0]!,
  symbol: 'NVDA',
  companyName: 'NVIDIA Corporation',
  close: 182.4,
  priceChange1d: 1.2,
  score: 61,
  status: 'watchlist_setup',
  scoredOn: 'daily',
  priceDay: '2026-12-11',
  scoredDay: '2026-12-11',
  priceFinal: true,
  sample: undefined,
  lastUpdated: '2026-12-14T10:41:00Z',
};
// Feeds that answered with nothing for this name: no card of theirs raises an alert of its own.
const intel = { news: [], newsSource: 'live' as const, events: [], eventsSource: 'live' as const, pageMode: 'supabase' as const };
const page = (signal: SignalRow, extra: Partial<React.ComponentProps<typeof TickerDetail>> = {}) =>
  renderToStaticMarkup(
    <TickerDetail signal={signal} intel={intel} now={NOW} chart={<div data-testid="chart-slot" />} book={<div data-testid="book-slot" />} more={<div data-testid="more-slot" />} {...extra} />,
  );
const section = (html: string, testId: string) => html.match(new RegExp(`data-testid="${testId}"[^>]*>([\\s\\S]*?)</section>`))?.[1] ?? '';

beforeEach(() => {
  installMemoryStorage();
  save.mockReset();
});
afterEach(cleanup);

describe('the ticker page, as its render draws it', () => {
  it('runs who, price, the two buttons, score, your book, then the source line, with the extras below it', () => {
    const html = page(read);
    const at = (needle: string) => html.indexOf(needle);
    // Save and Share, the chart, news and earnings, outcomes, filings and research stay below the source line
    // until a "More about" screen is drawn and approved (Lyra-comms ruling, 15 Dec 2026).
    const order = ['ticker-who', 'ticker-price', 'ticker-actions', 'ticker-score', 'book-slot', 'ticker-source', 'ticker-save-share', 'chart-slot', 'News &amp; intelligence', 'ticker-more', 'more-slot'].map(at);
    expect(order.every((position) => position > -1)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
    expect(html).toMatch(/<h1[^>]*>NVDA<\/h1>/);
    expect(html).toContain('NVIDIA Corporation');
    // Who is the logo, the symbol and the company: Save sits below the source line.
    expect(html.slice(at('ticker-who'), at('ticker-price'))).not.toContain('research queue');
    expect(at('Save to your research queue')).toBeGreaterThan(at('ticker-source'));
  });

  it('prices the name with the day move in dollars and percent, and the session it is from', () => {
    const price = section(page(read), 'ticker-price');
    expect(price).toContain('$182.40');
    expect(price).toContain('+$2.16 (+1.2%) today');
    expect(price).toContain('At the close, Fri 11 Dec');
    expect(section(page({ ...read, priceChange1d: -4 }), 'ticker-price')).toContain('-$7.60 (-4.0%) today');
    expect(section(page({ ...read, symbol: 'BHP.AX', close: 45.1 }), 'ticker-price')).toContain('A$45.10');
    expect(section(page({ ...read, priceFinal: false, priceDay: '2026-12-14' }), 'ticker-price')).toContain('Session open, Mon 14 Dec');
  });

  it('shows a missing figure as "-", never 0', () => {
    const price = section(page({ ...read, priceChange1d: Number.NaN }), 'ticker-price');
    expect(price).toContain('>-<');
    expect(price).not.toMatch(/\$0\.00|0\.0%/);
    expect(section(page({ ...read, score: Number.NaN }), 'ticker-score')).toMatch(/>-<\/span>/);
  });

  it('gives the score its band as a tag and the line it is judged against', () => {
    const score = (status: SignalRow['status'], value: number) => section(page({ ...read, status, score: value }), 'ticker-score');
    expect(score('watchlist_setup', 61)).toMatch(/>61<\/span>/);
    expect(score('watchlist_setup', 61)).toContain('>Watch<');
    expect(score('strong_setup', 82)).toContain('>Strong<');
    expect(score('no_signal', 12)).not.toMatch(/>(Strong|Watch)</);
    expect(score('no_signal', 12)).toContain('Strong setups start at 75');
  });

  it('has one gradient, Add to watchlist, and none once the name is watched', () => {
    const gradients = (html: string) => html.split('lyra-brand-gradient').length - 1;
    const fresh = page(read);
    expect(gradients(fresh)).toBe(1);
    expect(fresh).toContain('Add to watchlist');
    const watched = page(read, { watching: true });
    expect(gradients(watched)).toBe(0);
    expect(watched).toContain('On your watchlist');
    expect(watched).toMatch(/href="\/trades"[^>]*>Log a trade</);
  });

  it('names where the prices came from and when they were read', () => {
    expect(page(read)).toContain('Prices: Yahoo Finance, read 9:41pm');
    expect(readClock('2026-12-14T10:41:00Z', 'Australia/Sydney', new Date('2026-12-15T01:00:00Z'))).toBe('14 Dec, 9:41pm');
    expect(readClock('2026-12-14T10:41:00Z', 'America/New_York', NOW)).toBe('5:41am');
    expect(readClock('not a time', 'Australia/Sydney', NOW)).toBeNull();
  });

  it('a live read carries no notice', () => {
    expect(page(read)).not.toContain('role="alert"');
  });

  it('on an account whose live read failed, says so above the price with the last scan', () => {
    const html = page({ ...read, scoredOn: undefined, lastUpdated: new Date(Date.now() - 2 * 3_600_000).toISOString() });
    expect(html).toMatch(/role="alert"[^>]*>[\s\S]*Prices did not load just\snow\.[\s\S]*Last scan 2 hours ago/);
    expect(html.indexOf('role="alert"')).toBeLessThan(html.indexOf('ticker-price'));
  });

  it('in Solo, a failed read shows no example figure', () => {
    const html = page({ ...read, sample: true }, { intel: { ...intel, pageMode: 'solo' } });
    expect(html).toMatch(/Prices did not load just\snow\./);
    expect(section(html, 'ticker-price')).not.toContain('$182.40');
    expect(section(html, 'ticker-score')).toMatch(/>-<\/span>/);
    expect(section(html, 'ticker-score')).not.toContain('>Watch<');
    expect(html).not.toContain('Prices: Yahoo Finance');
  });

  it('a session more than a weekday old is out of date', () => {
    const html = page({ ...read, priceDay: '2026-12-08', scoredDay: '2026-12-08' });
    // The render: the red notice above the price card, with the last good read as its small line.
    expect(html).toMatch(/role="alert"[^>]*>[\s\S]*These prices are out of\sdate\.[\s\S]*Last close Tue 8 Dec/);
    expect(html.indexOf('These prices are out of')).toBeLessThan(html.indexOf('data-testid="ticker-price"'));
  });

  it('keeps what the render leaves off one tap deeper, in More detail', () => {
    const html = page({ ...read, lifecycleState: 'new_signal' });
    const more = html.slice(html.indexOf('data-testid="ticker-more"'));
    expect(html.indexOf('data-testid="ticker-more"')).toBeGreaterThan(-1);
    // Where each old header figure comes from, one control apiece, first met inside More detail: the cards carry none.
    for (const label of ['the price', 'the price movement', 'the score', 'score change']) {
      expect(html.indexOf(`aria-label="Where ${label} comes from"`)).toBeGreaterThan(html.indexOf('data-testid="ticker-more"'));
    }
    // The score in words, with its band and the signal state.
    expect(more.replace(/<!-- -->/g, '')).toContain('Score 61 out of 100, in the watchlist band, the middle of the scale. Signal state: new signal.');
    // The link to the original quote page.
    expect(more).toContain('href="https://finance.yahoo.com/quote/NVDA"');
  });
});

describe('the two buttons', () => {
  it('with no database, adds the name to this device and turns quiet', async () => {
    save.mockImplementation(() => answer({ ok: false, demo: true }));
    render(<TickerActions symbol="nvda" watching={false} mode="solo" />);
    fireEvent.click(screen.getByRole('button', { name: 'Add to watchlist' }));
    const link = await screen.findByRole('link', { name: 'On your watchlist' });
    expect(link.getAttribute('href')).toBe('/watchlist');
    expect(loadLocalWatchlist().map((item) => item.symbol)).toEqual(['NVDA']);
    expect(screen.getByRole('link', { name: 'Log a trade' }).getAttribute('href')).toBe('/trades');
  });

  it('reads the device list, and never saves over a level already set', async () => {
    addLocalWatchItem({ symbol: 'NVDA', targetBuyPrice: 170 });
    render(<TickerActions symbol="NVDA" watching={false} mode="solo" />);
    await screen.findByRole('link', { name: 'On your watchlist' });
    expect(loadLocalWatchlist()[0]?.targetBuyPrice).toBe(170);
  });

  it('on an account, saves to the account', async () => {
    save.mockImplementation(() => answer({ ok: true }));
    render(<TickerActions symbol="NVDA" watching={false} mode="supabase" />);
    fireEvent.click(screen.getByRole('button', { name: 'Add to watchlist' }));
    await screen.findByRole('link', { name: 'On your watchlist' });
    expect(save).toHaveBeenCalledWith('/api/watchlist', expect.objectContaining({ method: 'POST', body: JSON.stringify({ symbol: 'NVDA' }) }));
    expect(loadLocalWatchlist()).toEqual([]);
  });

  it('says why when the account refuses, and keeps the button', async () => {
    save.mockImplementation(() => answer({ ok: false, error: 'Sign in to save your watchlist.' }, 401));
    render(<TickerActions symbol="NVDA" watching={false} mode="supabase" />);
    fireEvent.click(screen.getByRole('button', { name: 'Add to watchlist' }));
    await waitFor(() => expect(screen.getByRole('alert').textContent).toBe('Sign in to save your watchlist.'));
    expect(screen.getByRole('button', { name: 'Add to watchlist' })).toBeTruthy();
  });
});
