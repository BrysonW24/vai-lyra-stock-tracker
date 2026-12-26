// @vitest-environment jsdom
/**
 * The ticker page drawn to its render (mockups/ticker.html, approved 13 Dec 2026): the render's sections in
 * its order, real figures or "-", one gradient, and a red notice when the live read failed.
 */
import { PriceSourceLine } from '@/components/tickers/PriceSourceLine';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TickerDetail } from '@/components/TickerDetail';
import { TickerActions } from '@/components/tickers/TickerActions';
import { ScoreFiguresPanel, SetupReadPanel } from '@/components/tickers/ScoreDetail';
import { demoDashboardData } from '@/lib/demo-data';
import { addLocalWatchItem, loadLocalWatchlist } from '@/lib/local-watchlist';
import { readClock, priceTime } from '@/lib/ticker-screen';
import type { PaperTryOffer } from '@/lib/trading/paper-try';
import type { SignalRow } from '@/types/scanner';
import type { IntelligenceItem } from '@/lib/intelligence';
import { installMemoryStorage } from '../../../../tests/setup/memory-storage';

// A closed session goes by its weekday for a week and by its date after that, so these days are read soon after.
beforeEach(() => void vi.useFakeTimers({ now: new Date('2026-12-14T10:41:00Z'), toFake: ['Date'] }));
afterEach(() => void vi.useRealTimers());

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
const intel = { news: [], newsSource: 'live' as const, pageMode: 'supabase' as const };
const newsFor = (symbol: string): IntelligenceItem => ({
  id: `story-${symbol}`,
  tickers: [symbol],
  sourceType: 'news',
  sourceName: 'Reuters',
  sourceDomain: 'reuters.com',
  sourceUrl: 'https://www.reuters.com/technology/supplier-outlook',
  category: 'Guidance',
  headline: 'Supplier lifts its outlook for next year',
  summary: 'One line.',
  publishedAt: '2026-12-14T08:41:00Z',
  sentiment: 'neutral',
  relevance: 'high',
  hypeImpact: 'steady',
});
const page = (signal: SignalRow, extra: Partial<React.ComponentProps<typeof TickerDetail>> = {}) =>
  renderToStaticMarkup(
    <TickerDetail signal={signal} intel={intel} now={NOW} book={<div data-testid="book-slot" />} {...extra} />,
  );
const section = (html: string, testId: string) => html.match(new RegExp(`data-testid="${testId}"[^>]*>([\\s\\S]*?)</section>`))?.[1] ?? '';

beforeEach(() => {
  installMemoryStorage();
  save.mockReset();
});
afterEach(cleanup);

describe('the ticker page, as its render draws it', () => {
  it('runs who, price, the two buttons, the score with what moves it, how it is doing, news, what is new, your book, More about, then ends on the source line', () => {
    const html = page(read, { doing: <div data-testid="doing-slot" />, whatIsNew: <div data-testid="new-slot" />, intel: { news: [newsFor('NVDA')], newsSource: 'live', pageMode: 'supabase' } });
    const at = (needle: string) => html.indexOf(needle);
    // Save and Share, the chart with indicators, earnings, outcomes, filings, research, the setup read and the
    // figures behind the score are on More about (the who row opens it); your book and the More about row are the last cards above
    // the source line, which ends the page (ticker-v3.html, approved 24 Dec 2026).
    const order = ['ticker-who', 'ticker-price', 'ticker-actions', 'ticker-score', 'ticker-drivers', 'doing-slot', 'ticker-news', 'new-slot', 'book-slot', 'ticker-about-row', 'ticker-source'].map(at);
    expect(order.every((position) => position > -1)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
    for (const moved of ['Setup read', 'Current metrics', 'Triggered because', 'More detail']) expect(html).not.toContain(moved);
    expect(html).toMatch(/<h1[^>]*>NVDA<\/h1>/);
    expect(html).toContain('NVIDIA Corporation');
    // Who is the logo, the symbol and the company, and it opens More about this name.
    expect(html.slice(at('ticker-who'), at('ticker-price'))).not.toContain('research queue');
    expect(html).toContain('href="/tickers/NVDA/more"');
    expect(html).not.toContain('Save to your research queue');
  });

  it('puts what could go wrong right under the price, ahead of the buttons, and draws no card when nothing was passed to it', () => {
    const doc = new DOMParser().parseFromString(page(read, { risks: [{ fact: 'NVDA is 26% of your portfolio', from: 'Above your limit of 20% in one name' }] }), 'text/html');
    const card = doc.querySelector('[aria-label="What could go wrong"]')!;
    expect(card.previousElementSibling!.getAttribute('data-testid')).toBe('ticker-price');
    expect(doc.querySelector('[data-testid="ticker-quote"]')!.contains(card)).toBe(true);
    expect(card.compareDocumentPosition(doc.querySelector('[data-testid="ticker-actions"]')!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(card.textContent).toContain('Above your limit of 20% in one name');
    expect(page(read)).not.toContain('What could go wrong');
  });

  it('is two columns under the name on a laptop: the price and the reading left; the buttons, your book, More about and the source right', () => {
    const html = page(read, { intel: { news: [newsFor('NVDA')], newsSource: 'live', pageMode: 'supabase' } });
    const doc = new DOMParser().parseFromString(html, 'text/html');
    const piece = (id: string) => doc.querySelector(`[data-testid="${id}"]`)!;
    expect(piece('ticker-who').className).toContain('lg:col-span-2 lg:row-start-1');
    expect(piece('ticker-quote').className).toContain('lg:col-start-1 lg:row-span-2 lg:row-start-2');
    expect(piece('ticker-actions').closest('[class*="lg:col-start-"]')!.className).toContain('lg:col-start-2 lg:row-start-2');
    expect(piece('ticker-reading').className).toContain('lg:col-start-1 lg:row-start-4');
    expect(piece('ticker-yours').className).toContain('lg:col-start-2 lg:row-span-2 lg:row-start-3');
    // The last row takes what is left over, so neither a tall price card nor a tall right column pushes the other
    // column's cards apart (the price card's side is measured at 1280 in tests/e2e/ticker-width.e2e.ts).
    expect(piece('ticker-screen').className).toContain('lg:grid-rows-[auto_auto_auto_1fr]');
    for (const id of ['ticker-score', 'ticker-news']) expect(piece('ticker-reading').contains(piece(id)), id).toBe(true);
    for (const id of ['book-slot', 'ticker-about-row', 'ticker-source']) expect(piece('ticker-yours').contains(piece(id)), id).toBe(true);
  });

  it('puts what the company does, who runs it, where it sits, then how it makes money, between the score and how it is doing, on a phone', () => {
    const html = page(read, { whatItDoes: <div data-testid="does-slot" />, whoRunsIt: <div data-testid="runs-slot" />, whereItSits: <div data-testid="where-slot" />, money: <div data-testid="money-slot" />, doing: <div data-testid="doing-slot" /> });
    const doc = new DOMParser().parseFromString(html, 'text/html');
    const inReading = [...doc.querySelectorAll('[data-testid="ticker-reading"] [data-testid]')].map((piece) => piece.getAttribute('data-testid'));
    const order = ['ticker-score', 'does-slot', 'runs-slot', 'where-slot', 'money-slot', 'doing-slot'].map((id) => inReading.indexOf(id));
    expect(order.every((place) => place > -1)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
  });

  it('on a laptop draws who runs it, then how it makes money, in the right column under your position, and never at the same time as the phone’s', () => {
    const doc = new DOMParser().parseFromString(page(read, { whoRunsIt: <div data-testid="runs-slot" />, whereItSits: <div data-testid="where-slot" />, money: <div data-testid="money-slot" /> }), 'text/html');
    for (const card of ['who-runs', 'where', 'money']) {
      expect(doc.querySelector(`[data-testid="ticker-${card}-phone"]`)!.className.split(' '), card).toContain('lg:hidden');
      expect(doc.querySelector(`[data-testid="ticker-${card}-laptop"]`)!.className.split(' '), card).toContain('max-lg:hidden');
    }
    const right = [...doc.querySelectorAll('[data-testid="ticker-yours"] [data-testid]')].map((piece) => piece.getAttribute('data-testid'));
    expect(right.indexOf('book-slot')).toBeLessThan(right.indexOf('ticker-who-runs-laptop'));
    expect(right.indexOf('ticker-who-runs-laptop')).toBeLessThan(right.indexOf('ticker-where-laptop'));
    expect(right.indexOf('ticker-where-laptop')).toBeLessThan(right.indexOf('ticker-money-laptop'));
    expect(right.indexOf('ticker-money-laptop')).toBeLessThan(right.indexOf('ticker-about-row'));
  });

  it('leaves no gap where a company has no such card', () => {
    const doc = new DOMParser().parseFromString(page(read), 'text/html');
    for (const id of ['ticker-money-phone', 'ticker-money-laptop', 'ticker-who-runs-phone', 'ticker-who-runs-laptop', 'ticker-where-phone', 'ticker-where-laptop']) expect(doc.querySelector(`[data-testid="${id}"]`), id).toBeNull();
  });

  it('ends on a row to More about this name, over the source line', () => {
    const doc = new DOMParser().parseFromString(page(read), 'text/html');
    const link = doc.querySelector('[data-testid="ticker-about-row"] a')!;
    expect(link.getAttribute('href')).toBe('/tickers/NVDA/more');
    expect(link.textContent).toContain('More about NVDA');
    expect(link.textContent).toContain('Every figure, filing and trade');
  });

  it('prices the name with the day move in dollars and percent, and the session it is from', () => {
    const price = section(page(read), 'ticker-price');
    expect(price).toContain('US$182.40');
    expect(price).toContain('+US$2.16 (+1.2%) on Friday');
    expect(price).toContain('At the close, Fri 11 Dec');
    expect(section(page({ ...read, priceChange1d: -4 }), 'ticker-price')).toContain('-US$7.60 (-4.0%) on Friday');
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

  it("gives a stored scan its own bar's day or time, never as when the price was read", () => {
    const stored = { ...read, scoredOn: undefined, priceDay: undefined, scoredDay: undefined, priceFinal: undefined };
    const words = (signal: typeof stored, now: Date) => renderToStaticMarkup(<PriceSourceLine {...priceTime(signal, 'supabase', now)} now={now} />).replace(/\u00a0/g, ' ');
    // The bar of Friday 11 December's close in New York, seen on Monday morning in Sydney.
    const closed = words({ ...stored, lastUpdated: '2026-12-11T21:00:00Z' }, new Date('2026-12-13T22:00:00Z'));
    expect(closed).toContain('Prices: Yahoo Finance, Fri close');
    expect(closed).not.toContain('read ');
    // 2:30pm on Friday in New York, half an hour later: the bar's own time, on its exchange's clock.
    const open = words({ ...stored, lastUpdated: '2026-12-11T19:30:00Z' }, new Date('2026-12-11T20:00:00Z'));
    expect(open).toContain('Prices: Yahoo Finance, 14:30 New York');
    const more = renderToStaticMarkup(<ScoreFiguresPanel signal={{ ...stored, lastUpdated: '2026-12-11T21:00:00Z' }} mode="supabase" />);
    expect(more).toMatch(/Source: Yahoo Finance, [^<]*close/);
    expect(more.split('Current metrics')[0]).not.toContain('read <');
  });

  it('never shows a sample score in words without saying it is a sample', () => {
    expect(renderToStaticMarkup(<SetupReadPanel signal={{ ...read, sample: true }} solo={false} />)).toContain(`Sample score ${read.score} out of 100`);
    const real = renderToStaticMarkup(<SetupReadPanel signal={read} solo={false} />);
    expect(real).toContain(`Score ${read.score} out of 100`);
    expect(real).not.toContain('Sample');
  });

  it('gives the score its own close beside a price that is still moving', () => {
    const open = { ...read, priceFinal: false, priceDay: '2026-12-11', scoredDay: '2026-12-10' };
    const line = (signal: typeof open) => renderToStaticMarkup(<PriceSourceLine {...priceTime(signal, 'supabase', NOW)} now={NOW} />).replace(/\u00a0/g, ' ');
    expect(line(open)).toMatch(/Prices: Yahoo Finance, read [^·]+ · Score: Lyra, Thu 10 Dec close · Research, not advice/);
    // No score, or no day kept for it: none is claimed.
    expect(line({ ...open, score: null } as unknown as typeof open)).not.toContain('Score:');
    expect(line({ ...open, scoredDay: undefined } as unknown as typeof open)).not.toContain('Score:');
    const more = renderToStaticMarkup(<ScoreFiguresPanel signal={open} mode="supabase" />).replace(/&#x27;/g, "'");
    expect(more).toContain('Source: Yahoo Finance, readings to Thu 10 Dec');
    expect(more).toContain("Two daily reads - the previous trading day and Thu 10 Dec's close");
  });

  it('a live read carries no notice', () => {
    expect(page(read)).not.toContain('role="alert"');
  });

  // ticker-v3.html, frame 6 (approved 24 Dec 2026): the last price stays with its day, and its old move goes.
  it('on an account whose live read failed, keeps the last price with its day and shows no move', () => {
    // 1:30am on 12 Dec in Sydney is still Friday 11 Dec in New York, where NVDA trades.
    const card = section(page({ ...read, scoredOn: undefined, lastUpdated: '2026-12-11T14:30:00Z' }), 'ticker-price');
    expect(card).toContain('$182.40');
    expect(card).toContain('At the last price Lyra read, Fri 11 Dec');
    expect(card.replace(/\u00a0/g, ' ')).toMatch(/role="status"[^>]*>[\s\S]*The price could not be read just now/);
    expect(card.replace(/\u00a0/g, ' ')).toContain('today&#x27;s move is not shown');
    expect(card).not.toMatch(/\([+-]\d/);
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

  it('keeps what the page leaves off one tap deeper, on More about, with nothing dropped', () => {
    const signal: SignalRow = { ...read, lifecycleState: 'new_signal' };
    const html = page(signal);
    const more = renderToStaticMarkup(
      <>
        <SetupReadPanel signal={signal} solo={false} />
        <ScoreFiguresPanel signal={signal} mode="supabase" />
      </>,
    );
    // Where each old header figure comes from, one control apiece, on More about: the stock page's cards carry none.
    for (const label of ['the price', 'the price movement', 'the score', 'score change']) {
      expect(more).toContain(`aria-label="Where ${label} comes from"`);
      expect(html).not.toContain(`aria-label="Where ${label} comes from"`);
    }
    // The score in words, with its band and the signal state: read as text they follow each other, and on the
    // screen each sentence has a line of its own (lyra-ux/PATTERNS.md).
    expect(more.replace(/<[^>]+>/g, '')).toContain('Score 61 out of 100, in the watchlist band, the middle of the scale. Signal state: new signal. This is the oversold-recovery score');
    for (const line of ['Score 61 out of 100, in the watchlist band, the middle of the scale.', 'Signal state: new signal.', 'It is research, not a call to buy or sell.']) {
      expect(more).toMatch(new RegExp(`<span class="[^"]*\\bblock\\b[^"]*">${line.replace(/[.]/g, '\\.')}</span>`));
    }
    // The link to the original quote page.
    expect(more).toContain('href="https://finance.yahoo.com/quote/NVDA"');
    // The who row is the tap that reaches More about.
    expect(html).toContain('href="/tickers/NVDA/more"');
  });
});

describe('trying it with pretend money', () => {
  const TRY = 'Try it with pretend money';
  const shown = (signal: SignalRow, extra: Partial<React.ComponentProps<typeof TickerDetail>> = {}) => {
    render(<TickerDetail signal={signal} intel={intel} now={NOW} {...extra} />);
    return screen.queryByRole('button', { name: TRY });
  };
  afterEach(() => vi.unstubAllGlobals());

  it('comes straight after the two buttons, and asks about this stock only once it is pressed', async () => {
    const asked = vi.fn((_address: string, _init: RequestInit) => answer({ ok: false, reason: 'Sign in to keep a pretend trade.', signIn: true }, 401));
    vi.stubGlobal('fetch', asked);
    const press = shown(read)!;
    const row = screen.getByTestId('ticker-actions');
    expect(row.compareDocumentPosition(press) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(press.compareDocumentPosition(screen.getByTestId('ticker-score')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    const tries = () => asked.mock.calls.filter(([address]) => address === '/api/trading/paper-try').map(([, init]) => JSON.parse(String(init.body)));
    expect(tries()).toEqual([]);
    fireEvent.click(press);
    // A visitor is told to sign in, inside the sheet.
    const sheet = await screen.findByRole('dialog', { name: TRY });
    expect((await within(sheet).findByRole('link', { name: 'Sign in' })).getAttribute('href')).toBe('/auth/login');
    expect(tries()).toEqual([{ action: 'offer', symbol: 'NVDA' }]);
  });

  it('says a buy came from the stock page', async () => {
    const size = { amount: 1000, shares: 3, cost: 850, costOwn: 552, currencyCost: 5.52, cashLeft: 9150, accountShare: 8.5, mostShares: false, token: 't' };
    const offer: PaperTryOffer = {
      ok: true, id: 'i', symbol: 'NVDA', company: 'NVIDIA Corporation', price: 182.4, priceFrom: 'Yahoo Finance', priceDay: '2026-12-23', currency: 'USD', move: { text: '+1.2% today', tone: 'up' }, reasons: [],
      risk: { fact: 'Its biggest fall in the past year was 23%.', from: 'US$212.40 on 14 July to US$163.50 on 9 Oct (Yahoo).' },
      account: 'AUD', cash: 10_000, rate: { rate: 1.5385, day: '2026-12-11' }, oneCosts: 283, smallest: 500, sizes: [size],
    };
    const bodies: Array<{ action?: string; idea?: unknown }> = [];
    vi.stubGlobal('fetch', vi.fn((address: string, init?: RequestInit) => {
      if (address !== '/api/trading/paper-try') return answer({});
      bodies.push(JSON.parse(String(init!.body)));
      return answer(bodies.length === 1 ? offer : { ok: false, reason: 'Nothing was bought.' });
    }));
    fireEvent.click(shown(read)!);
    fireEvent.click(await screen.findByRole('button', { name: 'Buy 3 with pretend money' }));
    await waitFor(() => expect(bodies[1]).toMatchObject({ action: 'buy', symbol: 'NVDA', quantity: 3, idea: { cameFrom: 'stock_page' } }));
  });

  it.each<[string, Partial<SignalRow>]>([
    ['with no score', { score: Number.NaN }],
    ['with no price', { close: Number.NaN }],
    ['whose figures are a sample', { sample: true }],
    ['priced in a currency Lyra cannot name', { symbol: 'VOD.L' }],
  ])('is left off a stock %s, since it could only be refused', (_, over) => {
    expect(shown({ ...read, ...over })).toBeNull();
    // The other two stay.
    expect(screen.getByRole('link', { name: 'Log a trade' })).toBeTruthy();
  });

  it('says why in the button\'s place, for no score and for a price from before the last close', () => {
    const { container, rerender } = render(<TickerDetail signal={{ ...read, score: Number.NaN }} intel={intel} now={NOW} />);
    const said = () => container.querySelector('[data-cannot-try]')?.textContent;
    expect(said()).toBe("You can't try this one with pretend money yet, because it has no score.");
    rerender(<TickerDetail signal={{ ...read, priceDay: '2026-12-10' }} intel={intel} now={NOW} />);
    expect(said()).toBe("You can't try this one with pretend money yet, because Lyra's latest price for it is from 10 Dec.");
    expect(screen.queryByRole('button', { name: TRY })).toBeNull();
    // The sample's days are made up, so there the button stays, and opens on Sign in.
    rerender(<TickerDetail signal={{ ...read, priceDay: '2026-12-10' }} intel={{ ...intel, pageMode: 'demo' }} now={NOW} />);
    expect(screen.getByRole('button', { name: TRY })).toBeTruthy();
  });

  it('is there for an Australian share, and for one whose day change is not known', () => {
    expect(shown({ ...read, symbol: 'BHP.AX', priceDay: '2026-12-14', priceChange1d: Number.NaN })).toBeTruthy();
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
    // Nothing was added just now, so nothing is said.
    expect(screen.getByRole('status').textContent).toBe('');
  });

  it('keeps a keyboard\'s place and says the add aloud, when the button becomes a link', async () => {
    save.mockImplementation(() => answer({ ok: true }));
    render(<TickerActions symbol="nvda" watching={false} mode="supabase" />);
    const button = screen.getByRole('button', { name: 'Add to watchlist' });
    expect(screen.getByRole('status').textContent).toBe('');
    button.focus();
    fireEvent.click(button);
    const link = await screen.findByRole('link', { name: 'On your watchlist' });
    await waitFor(() => expect(document.activeElement).toBe(link));
    expect(screen.getByRole('status').textContent).toBe('NVDA is on your watchlist.');
  });

  it('leaves focus alone when the tap came from elsewhere', async () => {
    save.mockImplementation(() => answer({ ok: true }));
    render(<><input aria-label="Elsewhere" /><TickerActions symbol="NVDA" watching={false} mode="supabase" /></>);
    const elsewhere = screen.getByLabelText('Elsewhere');
    elsewhere.focus();
    fireEvent.click(screen.getByRole('button', { name: 'Add to watchlist' }));
    await screen.findByRole('link', { name: 'On your watchlist' });
    await waitFor(() => expect(screen.getByRole('status').textContent).toBe('NVDA is on your watchlist.'));
    expect(document.activeElement).toBe(elsewhere);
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
