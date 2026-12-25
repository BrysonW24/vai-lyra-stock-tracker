// @vitest-environment jsdom
/** A person's own pretend trades on Track Record, as practice-track-record-pretend-trades-v3-logos.html draws them. */
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PretendTradesCard, countWords, type PretendTradesState } from '@/components/track-record/PretendTrades';
import { TrackRecordView } from '@/components/track-record/TrackRecordView';
import { countPretendTrades, pretendTrade, type IdeaRow } from '@/lib/trading/pretend-trades';

// Thursday 24 December 2026, 9am in Sydney: still Wednesday 23 December in New York.
const NOW = new Date('2026-12-23T22:00:00Z');

const row = (symbol: string, bought_at: string, entry_price: number, over: Partial<IdeaRow> = {}): IdeaRow => ({
  paper_trade_id: `id-${symbol}`, symbol, bought_at, reason: null, currency: symbol.endsWith('.AX') ? 'AUD' : 'USD', entry_price,
  stop_price: null, target_price: null, index_symbol: symbol.endsWith('.AX') ? 'STW.AX' : 'QQQ', index_entry_price: 600, index_exit_price: null,
  stop_reached_on: null, target_reached_on: null, levels_checked_to: null,
  return_5d: null, return_20d: null, return_60d: null, index_return_5d: null, index_return_20d: null, index_return_60d: null,
  paper_trades: { entry_price, exit_time: null, exit_price: null },
  ...over,
});

/** The drawing's six, as the database would hold them. */
const SIX: IdeaRow[] = [
  row('AAPL', '2026-12-21T15:00:00Z', 198.4),
  row('AMD', '2026-12-16T15:00:00Z', 120, { return_5d: -2.4, index_return_5d: 0.6 }),
  row('NVDA', '2026-11-23T15:00:00Z', 182, {
    reason: 'Data centre orders are growing',
    return_5d: 1.1, index_return_5d: 0.4, return_20d: 4.2, index_return_20d: 3.1,
    index_exit_price: 609, paper_trades: { entry_price: 182, exit_time: '2026-12-11T18:00:00Z', exit_price: 185.64 },
    target_price: 196, stop_price: 168, target_reached_on: '2026-12-18', levels_checked_to: '2026-12-23',
  }),
  row('BHP.AX', '2026-11-23T01:00:00Z', 41.2, { index_entry_price: null, return_20d: 1.9 }),
  row('MSFT', '2026-11-02T15:00:00Z', 400, { return_20d: -0.8, index_return_20d: 2.6 }),
  row('TXN', '2026-09-28T15:00:00Z', 170, { return_60d: 9.6, index_return_60d: 6.3 }),
];
const ready = (rows: IdeaRow[]): PretendTradesState => {
  const trades = rows.map((each) => pretendTrade(each, NOW));
  return { state: 'ready', trades, counts: countPretendTrades(trades) };
};
const show = (read: PretendTradesState, onRetry = () => {}) => render(<PretendTradesCard read={read} onRetry={onRetry} now={NOW} />);
const plain = (element: Element | null) => element?.textContent?.replace(/\u00a0/g, ' ') ?? '';
const list = () => screen.getByRole('list', { name: 'Your pretend trades, newest first', hidden: true });
const tradeRow = (symbol: string) => within(list()).getByText(symbol, { exact: true }).closest('li') as HTMLElement;
const opened = (symbol: string) => screen.getByRole('list', { name: `${symbol} pretend trade`, hidden: true });
const lines = (symbol: string) => Array.from(opened(symbol).children).map((line) => plain(line));

beforeEach(() => {
  Element.prototype.scrollIntoView = vi.fn();
});
afterEach(() => {
  cleanup();
  window.location.hash = '';
  vi.unstubAllGlobals();
});

describe('the ideas kept', () => {
  it("counts a result's days from the day the price was from, and dates the buy on its own day", () => {
    // Bought before the open on Monday 7 December, at Friday's close.
    show(ready([row('AMD', '2026-12-07T14:00:00Z', 120, { return_5d: 1, index_return_5d: 0.5, paper_trades: { entry_price: 120, price_day: '2026-12-04', exit_time: null, exit_price: null } })]));
    expect(plain(tradeRow('AMD'))).toContain('5 days from 4 Dec');
    expect(lines('AMD')[0]).toContain('Bought Mon 7 Dec');
  });

  it('names the fund a trade is measured against, and both when the trades are in two markets', () => {
    const nasdaq = row('AMD', '2026-12-16T15:00:00Z', 120, { index_symbol: 'QQQ' });
    const asx = row('BHP.AX', '2026-11-23T01:00:00Z', 41.2, { index_symbol: 'STW.AX' });
    const label = (rows: IdeaRow[]) => {
      show(ready(rows));
      const words = plain(screen.getByRole('region', { name: 'Your pretend trades' }));
      cleanup();
      return words;
    };
    expect(label([nasdaq])).toContain('Against the Nasdaq-100 fund, same days');
    expect(label([nasdaq, asx])).toContain('Against the Nasdaq-100 or ASX 200 fund, same days');
    expect(label([row('AMD', '2026-12-16T15:00:00Z', 120, { index_symbol: null })])).toContain('Against the index, same days');
  });

  it('counts them against the index, with no rate and no average', () => {
    show(ready(SIX));
    const card = plain(screen.getByRole('region', { name: 'Your pretend trades' }));
    expect(card).toContain('6 ideas kept');
    expect(card).toContain('2 ahead, 2 behind');
    expect(card).toContain('Of 6 ideas you have kept. One has no result yet, one has no index price.');
    expect(card).toContain('Price moves only, from Yahoo Finance, before dividends and fees.');
    expect(card).not.toMatch(/average|win rate|record|of the time/i);
  });

  it('gives each its latest result beside the index over the same days, newest first', () => {
    show(ready(SIX));
    expect(list().children).toHaveLength(6);
    expect(plain(tradeRow('AMD'))).toContain('5 days from 16 Dec');
    expect(plain(tradeRow('AMD'))).toContain('-2.4%Index +0.6%');
    expect(plain(tradeRow('NVDA'))).toContain('20 days from 23 Nov');
    // NVDA was sold: its row says so, and the index for those 20 days is one tap down.
    expect(plain(tradeRow('NVDA'))).toContain('+4.2%Sold 11 Dec');
    expect(plain(tradeRow('BHP.AX'))).toContain('+1.9%No index price');
    expect(plain(tradeRow('TXN'))).toContain('60 days from 28 Sep');
    const order = ['AAPL', 'AMD', 'NVDA', 'BHP.AX', 'MSFT', 'TXN'].map((symbol) => Array.from(list().children).indexOf(tradeRow(symbol)));
    expect(order).toEqual([0, 1, 2, 3, 4, 5]);
  });

  it('shows the price paid and the day the first result is due, never 0%, before there is one', () => {
    show(ready(SIX));
    const apple = plain(tradeRow('AAPL'));
    expect(apple).toContain('First result due 29 Dec');
    expect(apple).toContain('US$198.40Bought 21 Dec');
    expect(apple).not.toContain('%');
    expect(lines('AAPL')).toEqual(['Bought Mon 21 DecUS$198.40', "Lyra's reasonsNo reason kept", 'After 5 daysDue 29 Dec', expect.stringMatching(/^After 20 daysDue \d+ Jan$/), expect.stringMatching(/^After 60 daysDue \d+ Mar$/), 'Did it pay?']);
  });

  it('opens one to its reason, its other results, its sale and its levels', () => {
    show(ready(SIX));
    const button = screen.getByRole('button', { name: 'NVDA details', hidden: true });
    expect(button.getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(button);
    expect(button.getAttribute('aria-expanded')).toBe('true');
    expect(lines('NVDA')).toEqual([
      'Bought Mon 23 NovUS$182.00',
      "Lyra's reasonsNo reason kept",
      'Your reasonData centre orders are growing',
      'After 5 days+1.1% Index +0.4%',
      'After 20 days+4.2% Index +3.1%',
      expect.stringMatching(/^After 60 daysDue \d+ Feb$/),
      'Sold Fri 11 Dec+2.0% Index +1.5%',
      'Target US$196.00Reached 18 Dec',
      'Stop US$168.00Not reached by 23 Dec',
      'Did it pay?',
    ]);
    // Each opened trade links to its own page, by the trade's id: no stock in the address.
    expect(within(opened('NVDA')).getByRole('link', { name: 'Did it pay?', hidden: true }).getAttribute('href')).toBe('/track-record/trade/id-NVDA');
  });

  it('says nothing of a stop or target nobody has checked, and gives no reason where none was given', () => {
    show(ready([row('AMD', '2026-12-16T15:00:00Z', 120, { stop_price: 100, target_price: 150 })]));
    expect(plain(opened('AMD'))).not.toMatch(/Stop|Target|Your reason/);
  });

  it('says a late result was not read, and never calls it due', () => {
    show(ready([row('AMD', '2026-12-01T15:00:00Z', 120)]));
    expect(plain(tradeRow('AMD'))).toContain('5-day result not read yet');
    expect(lines('AMD')[2]).toBe('After 5 daysNot read yet');
  });

  it('never names a due day that has passed as still to come', () => {
    // Bought Friday 11 December: due Friday 18 December, and by Wednesday 23 December the nightly read has not come.
    show(ready([row('AMD', '2026-12-11T15:00:00Z', 120)]));
    expect(plain(tradeRow('AMD'))).toContain('5-day result due since 18 Dec');
    expect(plain(tradeRow('AMD'))).not.toContain('First result due');
    expect(lines('AMD')[2]).toBe('After 5 daysDue since 18 Dec');
  });

  it("shows the tags Lyra's scan showed at the buy, with the day they are from", () => {
    const reasons = [{ short: 'Volume 2.4x usual', long: 'Volume 2.4 times its 20-day average' }, { short: 'Near its 60-day low', long: '3% above its 60-day low' }];
    // Bought before the open on Monday 7 December, at Friday's close: the scan and its price are Friday's.
    show(ready([row('AMD', '2026-12-07T14:00:00Z', 120, { paper_trades: { entry_price: 120, price_day: '2026-12-04', reasons, exit_time: null, exit_price: null } })]));
    expect(lines('AMD').slice(0, 3)).toEqual(['Bought Mon 7 DecUS$120.00', 'Price fromFri 4 Dec', "Lyra's scan showed, Fri 4 DecVolume 2.4x usual, Near its 60-day low"]);
  });

  it('says only that no tags were shown when the kept list is empty, which is not the same as no reason kept', () => {
    show(ready([row('AMD', '2026-12-16T15:00:00Z', 120, { paper_trades: { entry_price: 120, price_day: '2026-12-16', reasons: [], exit_time: null, exit_price: null } })]));
    // Never "nothing to flag": the sheet also shows no tags for a name that is not a strong setup, whatever its volume.
    expect(lines('AMD')[1]).toBe("Lyra's reasonsNo tags were shown");
    expect(plain(opened('AMD'))).not.toContain('Price from');
  });

  it('never prints -0.0%, and gives a move of nothing no colour', () => {
    show(ready([row('AMD', '2026-12-16T15:00:00Z', 120, { return_5d: -0.04, index_return_5d: -0.01 })]));
    expect(plain(tradeRow('AMD'))).toContain('0.0%Index 0.0%');
    expect(plain(list())).not.toContain('-0.0%');
    expect(screen.getByText('0 ahead, 0 behind, 1 level')).toBeTruthy();
  });

  it("names the year of a buy far enough back to be read as this year's", () => {
    show(ready([row('AMD', '2025-11-24T15:00:00Z', 120, { return_60d: 3, index_return_60d: 1 })]));
    expect(plain(tradeRow('AMD'))).toContain('60 days from 24 Nov 2025');
  });

  it('names no stock in any address', () => {
    // Each kept idea links to its own page by the trade's id, which the database makes up: as production holds them.
    const uuid = (place: number) => `3f6f2a51-6a0e-4a4f-9f6d-0d1c6c1f0a0${place}`;
    const kept = SIX.map((idea, place) => ({ ...idea, paper_trade_id: uuid(place) }));
    const { container } = show(ready(kept));
    const addresses = [...container.querySelectorAll('a')].map((link) => link.getAttribute('href') ?? '');
    // The only links are those six, one for each idea, and nothing follows the id: no query, no name.
    expect([...addresses].sort()).toEqual(kept.map((idea) => `/track-record/trade/${idea.paper_trade_id}`).sort());
    for (const address of addresses) {
      for (const idea of kept) expect(address.toUpperCase()).not.toContain(idea.symbol.toUpperCase());
    }
  });
});

describe('the count in words', () => {
  const none = { kept: 0, ahead: 0, behind: 0, level: 0, noResult: 0, noIndex: 0 };
  it('says so when there is nothing to compare', () => {
    expect(countWords({ ...none, kept: 1, noResult: 1 })).toEqual({ lead: 'No result yet', note: 'You have kept 1 idea.' });
    expect(countWords({ ...none, kept: 3, noResult: 2, noIndex: 1 })).toEqual({ lead: 'Nothing to compare yet', note: 'Of 3 ideas you have kept. Two have no result yet, one has no index price.' });
  });
  it('leaves nothing out of the note, and adds nothing when all are compared', () => {
    expect(countWords({ ...none, kept: 12, ahead: 2, noResult: 10 }).note).toBe('Of 12 ideas you have kept. 10 have no result yet.');
    expect(countWords({ ...none, kept: 2, ahead: 1, behind: 1 })).toEqual({ lead: '1 ahead, 1 behind', note: 'Of 2 ideas you have kept.' });
  });
});

describe('with nothing to list', () => {
  it('leads someone who has kept none to a real idea', () => {
    show({ state: 'none' });
    expect(screen.getByText('None kept yet')).toBeTruthy();
    expect(screen.getByText('No pretend trades yet')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Find an idea to try', hidden: true }).getAttribute('href')).toBe('/radar');
  });

  it('says it is still reading, and shows no count while it does', () => {
    show({ state: 'loading' });
    expect(screen.getByRole('status', { name: 'Reading your trades', hidden: true })).toBeTruthy();
    expect(plain(screen.getByRole('region', { name: 'Your pretend trades' }))).toBe('Your pretend tradesReading your trades');
  });

  it('says a failed read failed, and tries again', () => {
    const retry = vi.fn();
    show({ state: 'failed' }, retry);
    expect(screen.getByText('Could not be read')).toBeTruthy();
    expect(screen.queryByText('No pretend trades yet')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Try again', hidden: true }));
    expect(retry).toHaveBeenCalledTimes(1);
  });

  it('draws nothing for a visitor', () => {
    expect(show({ state: 'signed_out' }).container.innerHTML).toBe('');
  });

  it('says the sign-in has ended, with a way back in, for someone who was signed in', () => {
    render(<PretendTradesCard read={{ state: 'signed_out' }} onRetry={() => {}} mine now={NOW} />);
    expect(screen.getByText('Sign in to see them')).toBeTruthy();
    expect(screen.getByText('You are signed out')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Sign in', hidden: true }).getAttribute('href')).toBe('/auth/login');
    expect(screen.queryByText('No pretend trades yet')).toBeNull();
  });
});

describe('its own address', () => {
  const row0 = () => document.querySelector('#pretend-trades details') as HTMLDetailsElement;
  it('stays closed on the page itself, and opens on its link, on arrival and after', () => {
    show(ready(SIX));
    expect(row0().open).toBe(false);
    window.location.hash = '#pretend-trades';
    act(() => void window.dispatchEvent(new Event('hashchange')));
    expect(row0().open).toBe(true);
    cleanup();
    show(ready(SIX));
    expect(row0().open).toBe(true);
    expect(Element.prototype.scrollIntoView).toHaveBeenCalled();
  });
});

describe('on Track Record', () => {
  const trades = ready(SIX);
  const answers = (record: () => { ok: boolean; body?: unknown }) =>
    vi.fn(async (url: string) => {
      const { ok, body } = url === '/api/trading/pretend-trades' ? { ok: true, body: trades } : record();
      return { ok, status: ok ? 200 : 500, json: async () => body };
    });

  it('asks for nobody’s trades when the reader has no account here', async () => {
    const fetched = answers(() => ({ ok: false }));
    vi.stubGlobal('fetch', fetched);
    render(<TrackRecordView />);
    expect(await screen.findByText('Could not load the track record.')).toBeTruthy();
    expect(fetched.mock.calls.map(([url]) => url)).toEqual(['/api/track-record']);
    expect(screen.queryByText('Your pretend trades')).toBeNull();
  });

  it('stops waiting for trades that never answer, and offers Try again', async () => {
    const limit = new AbortController();
    const timeout = vi.spyOn(AbortSignal, 'timeout').mockReturnValue(limit.signal);
    vi.stubGlobal('fetch', vi.fn((url: string, init?: RequestInit) => (url === '/api/trading/pretend-trades'
      ? new Promise((_, fail) => init!.signal!.addEventListener('abort', () => fail(new Error('timed out'))))
      : Promise.resolve({ ok: false, status: 500 }))));
    render(<TrackRecordView mine />);
    expect(await screen.findByText('Could not load the track record.')).toBeTruthy();
    expect(screen.getByText('Reading your trades')).toBeTruthy();
    act(() => limit.abort());
    expect(await screen.findByText('Could not be read')).toBeTruthy();
    timeout.mockRestore();
  });

  it("still shows a person's own trades when the public record cannot be read", async () => {
    vi.stubGlobal('fetch', answers(() => ({ ok: false })));
    render(<TrackRecordView mine />);
    expect(await screen.findByText('Could not load the track record.')).toBeTruthy();
    expect(await screen.findByText('6 ideas kept')).toBeTruthy();
  });

  it('calls a reply with trades and no count of them a failed read, and draws no trade from it', async () => {
    const part = { state: 'ready', trades: [{ id: 'a', symbol: 'NVDA' }] };
    vi.stubGlobal('fetch', vi.fn(async (url: string) => (url === '/api/trading/pretend-trades' ? { ok: true, status: 200, json: async () => part } : { ok: false, status: 500, json: async () => ({}) })));
    render(<TrackRecordView mine />);
    expect(await screen.findByText('Could not be read')).toBeTruthy();
    expect(screen.queryByText('NVDA')).toBeNull();
  });

  it('still shows the public record when their own trades cannot be read', async () => {
    const horizon = { n: 40, winRatePct: 55, avgReturnPct: 1, medianReturnPct: 1 };
    const record = {
      ok: true, provenance: 'measured', totalOutcomes: 40, signalTypes: ['recovery'], window: { from: '2026-01-01', to: '2026-12-22' },
      groups: [{ signalStatus: 'strong_setup', totalRows: 40, horizons: ['1d', '5d', '20d', '60d'].map((h) => ({ horizon: h, ...horizon })) }],
    };
    vi.stubGlobal('fetch', vi.fn(async (url: string) => (url === '/api/track-record' ? { ok: true, json: async () => record } : { ok: false, status: 503, json: async () => ({ state: 'failed' }) })));
    render(<TrackRecordView mine />);
    expect(await screen.findByText('By score band')).toBeTruthy();
    expect(await screen.findByText('Could not be read')).toBeTruthy();
    expect(screen.queryByText('Could not load the track record.')).toBeNull();
  });
});
