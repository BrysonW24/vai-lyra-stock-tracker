// @vitest-environment jsdom
/**
 * Plan said "Lyra has no price for this name" for BHP.AX while the name's own page showed A$58.66: it never asked.
 * A name outside the scan is now looked up by the read its page uses, with the ticker in the request's body.
 */
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TradePlanCard, type PlanSymbolContext } from '@/components/plan/TradePlanCard';
import { installMemoryStorage } from '../../../../tests/setup/memory-storage';

vi.mock('@/lib/supabase/client', () => ({ isSupabaseConfigured: () => false, createSupabaseBrowserClient: () => null }));

const LOOKUP = '/api/ticker-lookup';
const NONE = 'Lyra has no price for this name.';
const scanned: PlanSymbolContext[] = [
  { symbol: 'AMD', name: 'Advanced Micro Devices', close: 160, status: 'strong_setup', outcome: null },
  { symbol: 'NVDA', name: 'Nvidia', close: 200, status: 'strong_setup', outcome: null },
];
const quote = (symbol: string, price: number, currency: string, more: object = {}) => ({ valid: true, symbol, name: symbol, price, currency, asOf: '2026-12-24T03:10:04.000Z', source: 'Yahoo Finance', ...more });
const LIVE: Record<string, object> = {
  'BHP.AX': quote('BHP.AX', 58.66, 'AUD'),
  CBA: quote('CBA.AX', 161.1, 'AUD', { asOf: '2026-12-24T03:11:55.000Z' }),
  KO: quote('KO', 94.045, 'USD', { asOf: '2026-12-24T15:20:19.000Z' }),
  'CSL.AX': quote('CSL.AX', 199.85, 'AUD', { asOf: null, sessionDate: '2026-12-23', source: 'EODHD · ASX' }),
  'VOD.L': quote('VOD.L', 127.05, 'GBp'),
  ZZZZQ: { valid: false, symbol: 'ZZZZQ', price: null, notFound: true },
  SLOW: { valid: false, symbol: 'SLOW', price: null, error: 'No dated market price found for SLOW.' },
  ANSS: { valid: false, symbol: 'ANSS', price: null, retired: true },
};

let calls: Array<{ url: string; init?: RequestInit }>;
let held: Array<() => void> | null;
const lookups = () => calls.filter(({ url }) => url.includes('ticker-lookup'));

beforeEach(() => {
  installMemoryStorage();
  calls = [];
  held = null;
  vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
    calls.push({ url: String(url), init });
    if (url === '/api/portfolio/fx') return Response.json({ audPerUsd: 1.5, rateSession: new Date().toISOString().slice(0, 10) });
    const { symbol } = JSON.parse(String(init?.body)) as { symbol: string };
    if (held) await new Promise<void>((done) => held!.push(done));
    return Response.json(LIVE[symbol] ?? {});
  }));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const card = (baseCurrency: string | null, soloMode = false) =>
  render(<TradePlanCard symbols={scanned} defaultAccountSize={10000} baseCurrency={baseCurrency} defaultMaxPositionPct={20} hasCapitalOnFile={baseCurrency !== null} soloMode={soloMode} />);
const pick = (ticker: string) => {
  const box = screen.queryByLabelText('Ticker or company');
  if (!box) fireEvent.click(screen.getByRole('button', { name: /^Change ticker/ }));
  fireEvent.change(screen.getByLabelText('Ticker or company'), { target: { value: ticker } });
  fireEvent.keyDown(screen.getByLabelText('Ticker or company'), { key: 'Enter' });
};
const entry = () => (screen.getByLabelText(/^Price you would buy at/) as HTMLInputElement).value;
const nameRow = () => screen.getByRole('button', { name: /^Change ticker/ });

describe('a name outside the scan', () => {
  it('shows the price of an ASX name with its currency and time, and starts the plan from it', async () => {
    card('AUD');
    pick('bhp.ax');
    await waitFor(() => expect(entry()).toBe('58.66'));
    expect(nameRow().textContent).toContain('A$58.66');
    expect(nameRow().querySelector('time')?.getAttribute('datetime')).toBe('2026-12-24T03:10:04.000Z');
    expect(screen.getByText(/^Prices: Yahoo Finance/)).toBeTruthy();
    expect(screen.queryByText(NONE)).toBeNull();
    expect(screen.getByRole('region', { name: 'Plan for BHP.AX' })).toBeTruthy();
  });

  it('turns a US price into Australian dollars, and an ASX price into US dollars', async () => {
    card('AUD');
    pick('ko');
    // 94.045 x 1.5 = 141.07.
    await waitFor(() => expect(entry()).toBe('141.07'));
    expect(nameRow().textContent).toContain('$94.0');
    expect(screen.getByText('US prices use 1.5 AUD per USD.')).toBeTruthy();
    cleanup();
    card('USD');
    pick('bhp.ax');
    // 58.66 / 1.5 = 39.11.
    await waitFor(() => expect(entry()).toBe('39.11'));
    expect(nameRow().textContent).toContain('A$58.66');
    expect(screen.getByText('ASX prices use 1.5 AUD per USD.')).toBeTruthy();
  });

  it('plans the listing that was priced: CBA is CBA.AX, in Australian dollars', async () => {
    card(null);
    pick('cba');
    await waitFor(() => expect(entry()).toBe('161.1'));
    expect(screen.getByRole('button', { name: 'Change ticker, currently CBA.AX' })).toBeTruthy();
    expect(nameRow().textContent).toContain('A$161.10');
  });

  it('dates a closing price by its exchange day and names its source', async () => {
    card('AUD');
    pick('csl.ax');
    await waitFor(() => expect(entry()).toBe('199.85'));
    expect(nameRow().textContent).toContain('Close, Wed 23 Dec');
    expect(screen.getByText(/^Prices: EODHD · ASX/)).toBeTruthy();
  });

  it('names a unit it cannot convert, and leaves the buy price to the reader', async () => {
    card('AUD');
    pick('vod.l');
    await waitFor(() => expect(nameRow().textContent).toContain('127.05 GBp'));
    expect(entry()).toBe('');
  });
});

describe('no price', () => {
  it.each([
    ['ZZZZQ', NONE],
    ['SLOW', "SLOW's price could not be read just now."],
    ['ANSS', 'Lyra no longer covers this name.'],
  ])('%s: %s', async (ticker, words) => {
    card('AUD');
    pick(ticker);
    expect(await screen.findByText(words)).toBeTruthy();
    expect(entry()).toBe('');
  });

  it('says which currency the example amount is in, with no currency saved and none known', async () => {
    card(null);
    pick('ZZZZQ');
    expect(await screen.findByText(NONE)).toBeTruthy();
    expect(screen.getByText("Lyra is using an example 10,000 in this share's currency.")).toBeTruthy();
    expect(screen.getByRole('button', { name: /^Your limits/ }).textContent).toContain("10,000 example account in this share's currency");
    // Known, it takes its own sign and needs no words.
    pick('BHP.AX');
    expect(screen.getByText('Lyra is using an example A$10,000.')).toBeTruthy();
    expect(document.body.textContent).not.toContain("in this share's currency");
  });

  it('claims nothing while the price is being read, and never replaces a price already typed', async () => {
    held = [];
    card('AUD');
    pick('bhp.ax');
    expect(screen.queryByText(NONE)).toBeNull();
    expect(screen.getByText('Reading the price of BHP.AX...')).toBeTruthy();
    fireEvent.change(screen.getByLabelText(/^Price you would buy at/), { target: { value: '55' } });
    held.forEach((done) => done());
    await waitFor(() => expect(nameRow().textContent).toContain('A$58.66'));
    expect(entry()).toBe('55');
  });

  it('drops a late answer for the name before', async () => {
    held = [];
    card('AUD');
    pick('bhp.ax');
    pick('zzzzq');
    held.forEach((done) => done());
    expect(await screen.findByText(NONE)).toBeTruthy();
    expect(nameRow().textContent).not.toContain('58.66');
  });
});

describe('what is asked', () => {
  it('sends the ticker in the body, never in a web address', async () => {
    card('AUD');
    pick('bhp.ax');
    await waitFor(() => expect(entry()).toBe('58.66'));
    expect(lookups().map(({ url, init }) => [url, init?.method, init?.body])).toEqual([[LOOKUP, 'POST', '{"symbol":"BHP.AX"}']]);
    expect(calls.some(({ url }) => /bhp/i.test(url))).toBe(false);
  });

  it('sends the session only for an account, which the ASX feed needs', async () => {
    card('AUD');
    pick('bhp.ax');
    await waitFor(() => expect(entry()).toBe('58.66'));
    cleanup();
    card('AUD', true);
    pick('bhp.ax');
    await waitFor(() => expect(entry()).toBe('58.66'));
    expect(lookups().map(({ init }) => init?.credentials)).toEqual(['same-origin', 'omit']);
  });

  it('asks nothing for a name the scan has priced', async () => {
    card('USD');
    pick('nvda');
    expect(entry()).toBe('200');
    expect(lookups()).toEqual([]);
  });
});

describe("a scanned name's time", () => {
  const show = (over: Partial<PlanSymbolContext>) => {
    vi.useFakeTimers({ now: new Date('2026-12-23T15:30:00Z'), toFake: ['Date'] });
    try {
      return render(<TradePlanCard symbols={[{ ...scanned[0], lastUpdated: '2026-12-23T15:00:00Z', ...over }]} defaultAccountSize={10000} baseCurrency="USD" defaultMaxPositionPct={20} hasCapitalOnFile soloMode={false} />).container.textContent;
    } finally {
      vi.useRealTimers();
    }
  };

  it('is called a read while its session is open, and a close once it has one', () => {
    expect(show({ priceDay: '2026-12-23', priceFinal: false })).toContain('Prices: Yahoo Finance, read at 10:00 New York');
    cleanup();
    const closed = show({ priceDay: '2026-12-22', priceFinal: true });
    expect(closed).toContain('Prices: Yahoo Finance, Tue close');
    expect(closed).not.toContain('read at');
  });
});
