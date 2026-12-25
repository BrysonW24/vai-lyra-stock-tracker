/**
 * A device trade in another currency than the saved cash (row: AUD cash, US shares). The cash moves by
 * the trade's amount converted at the rate the holdings use (/api/portfolio/fx), and the log keeps the
 * converted amount, the rate and its day. Undo gives back exactly that amount, never a fresh
 * conversion; a log from before this undoes as it was taken. With no rate, no saved currency or a
 * currency Lyra cannot name, the trade is still logged, the cash is left alone, and the reader is told.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { addLocalTradeLog, loadLocalTradeLogs, RATE_TIMEOUT_MS, tradeCurrency, undoLocalTradeLog, type LocalTradeLog } from '@/lib/local-trades';
import { loadLocalHoldings } from '@/lib/local-portfolio';
import { loadOnboardingSummary, saveOnboardingSummary } from '@/lib/onboarding-summary';
import { buildSoloDeviceGrounding } from '@/lib/ai/chat-context';
import { demoDashboardData } from '@/lib/demo-data';

let store: Map<string, string>;
let failing: (key: string, call: number) => boolean;
function makeWindow() {
  store = new Map();
  const calls = new Map<string, number>();
  failing = () => false;
  return {
    localStorage: {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => {
        const n = (calls.get(k) ?? 0) + 1;
        calls.set(k, n);
        if (failing(k, n)) throw new Error('QuotaExceededError');
        store.set(k, v);
      },
      removeItem: (k: string) => void store.delete(k),
    },
    dispatchEvent: () => true,
  };
}

/** What the rate's reply says about its source, beside the rate. Empty is a reply from before it said. */
let rateSource: { source?: unknown } = {};

/** The quote is 150 in `quoteCurrency` (none when null); the rate is `audPerUsd` AUD per USD, read 17 Jul. */
function stub(audPerUsd: number | null, quoteCurrency: string | null = 'USD') {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) =>
      url === '/api/portfolio/fx'
        ? { ok: true, json: async () => ({ audPerUsd, rateSession: audPerUsd ? '2026-07-17' : null, ...rateSource }) }
        : { ok: true, json: async () => ({ valid: true, price: 150, ...(quoteCurrency ? { currency: quoteCurrency } : {}) }) },
    ),
  );
}

const cash = (cashAvailable: number, baseCurrency?: string) =>
  saveOnboardingSummary({ onboarded: true, tradedBefore: 'yes', portfolioCount: 0, watchlistCount: 0, capital: { cashAvailable, ...(baseCurrency ? { baseCurrency } : {}) } });
const saved = () => loadOnboardingSummary()?.capital?.cashAvailable;
const buy = (symbol: string, shares: number, extra: Partial<Parameters<typeof addLocalTradeLog>[0]> = {}) =>
  addLocalTradeLog({ side: 'buy', symbol, notional: 0, shares, price: 150, ...extra });

beforeEach(() => {
  vi.stubGlobal('window', makeWindow());
  vi.useFakeTimers({ now: new Date('2026-07-20T00:00:00Z') });
});
afterEach(() => {
  rateSource = {};
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('a trade in another currency than the saved cash', () => {
  it("keeps the rate's source on the log as the rate's reply named it", async () => {
    cash(10_000, 'AUD');
    rateSource = { source: 'Yahoo Finance' };
    stub(1.544);
    expect(await buy('NVDA', 10)).toMatchObject({ fx_rate: 1.544, fx_session: '2026-07-17', fx_source: 'Yahoo Finance' });
  });

  it('keeps no source when the reply names none, or names something that is not plain words: none is filled in', async () => {
    for (const source of [undefined, null, 42, '', '<b>Yahoo</b>', 'x'.repeat(80)]) {
      cash(10_000, 'AUD');
      rateSource = source === undefined ? {} : { source };
      stub(1.544);
      const log = await buy('NVDA', 1);
      expect(log?.fx_rate, String(source)).toBe(1.544);
      expect(log && 'fx_source' in log, String(source)).toBe(false);
    }
  });

  it('takes the converted amount: A$10,000 less 10 NVDA at US$150 at 1.5440 is A$7,684, with the rate and its day on the log', async () => {
    cash(10_000, 'AUD');
    stub(1.544);
    const log = await buy('NVDA', 10);
    expect(log).toMatchObject({ currency: 'USD', cash_delta: -1500, cash_moved: -2316, cash_currency: 'AUD', fx_rate: 1.544, fx_session: '2026-07-17' });
    expect(saved()).toBe(7684);
  });

  it('compares converted amounts: US$3,000 is A$4,632, more than A$1,000, so nothing is logged and it says so', async () => {
    cash(1_000, 'AUD');
    stub(1.544);
    const refused: string[] = [];
    expect(await buy('NVDA', 20, { onRefused: (reason) => refused.push(reason) })).toBeNull();
    expect(refused).toEqual(['This buy comes to A$4,632.00 at 1.544 AUD per USD, more than the cash you have saved in Lyra, so it was not logged.']);
    expect(saved()).toBe(1_000);
    expect(loadLocalTradeLogs()).toEqual([]);
    expect(loadLocalHoldings()).toEqual([]);
  });

  it('logs a buy that fits once converted, even though its raw number is larger than the cash', async () => {
    cash(2_000, 'USD');
    stub(1.544, 'AUD');
    const log = await addLocalTradeLog({ side: 'buy', symbol: 'BHP.AX', notional: 0, shares: 20, price: 150 });
    // A$3,000 / 1.544, with the unrounded rate: US$1,943.01 (a rate rounded to 0.647668 gave 1,943.00).
    expect(log?.fx_rate).toBe(1 / 1.544);
    expect(log?.cash_moved).toBe(-1943.01);
    expect(saved()).toBe(56.99);
  });

  it('gives back exactly the saved amount on undo, after the rate has moved', async () => {
    cash(10_000, 'AUD');
    stub(1.544);
    const log = await buy('NVDA', 10);
    stub(1.6);
    expect(undoLocalTradeLog(log!.id).ok).toBe(true);
    expect(saved()).toBe(10_000);
  });

  it('undoes a log from before this the way it was taken: the same raw number', () => {
    cash(8_500, 'AUD');
    const old: LocalTradeLog = {
      id: 'local-old', symbol: 'NVDA', side: 'buy', notional_value: 1500, quantity_delta: 10, fill_price: 150, cash_delta: -1500,
      status: 'applied', source: 'form', created_at: '2026-07-01T00:00:00Z', undone_at: null, currency: 'USD',
    };
    store.set('lyra.trades.logs', JSON.stringify([old]));
    store.set('lyra.portfolio.holdings', JSON.stringify([{ symbol: 'NVDA', quantity: 10, averageBuyPrice: 150 }]));
    expect(undoLocalTradeLog('local-old').ok).toBe(true);
    expect(saved()).toBe(10_000);
  });

  it('with no rate, logs the trade, leaves the cash alone, says so, and undo leaves it alone too', async () => {
    cash(10_000, 'AUD');
    stub(null);
    const notes: string[] = [];
    const log = await buy('NVDA', 10, { onNotice: (words) => notes.push(words) });
    expect(log?.cash_moved).toBeNull();
    expect(notes).toEqual(['Lyra could not convert USD to AUD, so your cash was not changed.']);
    expect(saved()).toBe(10_000);
    expect(loadLocalHoldings().map((h) => h.symbol)).toEqual(['NVDA']);
    expect(undoLocalTradeLog(log!.id).ok).toBe(true);
    expect(saved()).toBe(10_000);
  });

  it('treats cash with no saved currency as unknown, never as US dollars', async () => {
    cash(10_000);
    stub(1.544);
    const notes: string[] = [];
    const log = await buy('NVDA', 10, { onNotice: (words) => notes.push(words) });
    expect(log?.cash_moved).toBeNull();
    expect(notes).toEqual(['Your saved cash has no currency, so Lyra did not change it.']);
    expect(saved()).toBe(10_000);
    expect(undoLocalTradeLog(log!.id).ok).toBe(true);
    expect(saved()).toBe(10_000);
  });

  it('leaves the cash alone for a currency Lyra cannot name, such as pence', async () => {
    cash(10_000, 'GBP');
    stub(1.544, 'GBp');
    const notes: string[] = [];
    const log = await buy('VOD.L', 10, { onNotice: (words) => notes.push(words) });
    expect(log).toMatchObject({ currency: 'unknown', cash_moved: null });
    expect(notes).toEqual(['Lyra could not tell which currency this trade is in, so your cash was not changed.']);
    expect(saved()).toBe(10_000);
  });

  it('moves a same-currency trade by its own amount, with no rate on the log', async () => {
    cash(10_000, 'USD');
    stub(1.544);
    const log = await buy('NVDA', 10);
    expect(log).toMatchObject({ cash_moved: -1500, cash_currency: 'USD' });
    expect(log?.fx_rate).toBeUndefined();
    expect(saved()).toBe(8_500);
    expect(undoLocalTradeLog(log!.id).ok).toBe(true);
    expect(saved()).toBe(10_000);
  });
});

describe('the second round of checks (#1110)', () => {
  it('names the amount, the rate and its day once a converted trade is logged', async () => {
    cash(10_000, 'AUD');
    stub(1.544);
    const notes: string[] = [];
    await buy('NVDA', 10, { onNotice: (words) => notes.push(words) });
    expect(notes).toEqual(['Took A$2,316.00 from your cash at 1.544 AUD per USD, the rate of Fri 17 Jul.']);
  });

  it('says a back-dated trade used the latest rate, not the rate on its day', async () => {
    cash(10_000, 'AUD');
    stub(1.544);
    const notes: string[] = [];
    await buy('NVDA', 10, { tradedOn: '2026-07-13', onNotice: (words) => notes.push(words) });
    expect(notes).toEqual(['Took A$2,316.00 from your cash at 1.544 AUD per USD, the latest rate Lyra has (Fri 17 Jul), not the rate on Mon 13 Jul.']);
  });

  it('leaves the cash alone on undo when the saved cash is now in another currency, and says so', async () => {
    cash(10_000, 'AUD');
    stub(1.544);
    const log = await buy('NVDA', 10);
    expect(saved()).toBe(7684);
    cash(7684, 'USD');
    const undone = undoLocalTradeLog(log!.id);
    expect(undone).toEqual({ ok: true, note: 'Your saved cash is now in USD, not AUD as when this was logged, so Lyra did not change it.' });
    expect(saved()).toBe(7684);
    expect(loadLocalHoldings()).toEqual([]);
  });

  it('leaves the cash alone on undo when the saved cash has lost its currency', async () => {
    cash(10_000, 'AUD');
    stub(1.544);
    const log = await buy('NVDA', 10);
    cash(7684);
    expect(undoLocalTradeLog(log!.id).note).toBe('Your saved cash no longer has a currency, so Lyra did not give back the AUD this trade took.');
    expect(saved()).toBe(7684);
  });

  it('says undo left the cash alone when the trade left it alone too', async () => {
    cash(10_000, 'AUD');
    stub(null);
    const log = await buy('NVDA', 10);
    expect(undoLocalTradeLog(log!.id).note).toBe('Lyra did not change your cash when this was logged, so it left it alone again.');
  });

  it('gives up on a hung rate read after a short wait and logs with the cash left alone', async () => {
    cash(10_000, 'AUD');
    vi.stubGlobal('fetch', vi.fn((url: string) =>
      url === '/api/portfolio/fx'
        ? new Promise(() => {})
        : Promise.resolve({ ok: true, json: async () => ({ valid: true, price: 150, currency: 'USD' }) }),
    ));
    const notes: string[] = [];
    const pending = buy('NVDA', 10, { onNotice: (words) => notes.push(words) });
    await vi.advanceTimersByTimeAsync(RATE_TIMEOUT_MS);
    const log = await pending;
    expect(log?.cash_moved).toBeNull();
    expect(notes).toEqual(['Lyra could not convert USD to AUD, so your cash was not changed.']);
    expect(saved()).toBe(10_000);
  });

  it('treats a London or Toronto name with no quote currency as unknown, never as US dollars', async () => {
    expect(tradeCurrency('VOD.L')).toBe('unknown');
    expect(tradeCurrency('RY.TO')).toBe('unknown');
    expect(tradeCurrency('NVDA')).toBe('USD');
    expect(tradeCurrency('BRK-B')).toBe('USD');
    expect(tradeCurrency('BHP.AX')).toBe('AUD');
    expect(tradeCurrency('VOD.L', 'GBp')).toBe('unknown');
    expect(tradeCurrency('VOD.L', 'GBP')).toBe('GBP');
    cash(10_000, 'AUD');
    stub(1.544, null);
    const log = await buy('RY.TO', 10);
    expect(log).toMatchObject({ currency: 'unknown', cash_moved: null });
    expect(saved()).toBe(10_000);
  });
});

describe('a trade the device cannot finish saving', () => {
  it('says it could not save, not the ticker, when the holdings will not store', async () => {
    cash(10_000, 'USD');
    stub(null);
    failing = (key) => key === 'lyra.portfolio.holdings';
    const refused: string[] = [];
    expect(await buy('NVDA', 1, { onRefused: (reason) => refused.push(reason) })).toBeNull();
    expect(refused).toEqual(['Lyra could not save this on your device, so it was not logged.']);
    expect(loadLocalTradeLogs()).toEqual([]);
  });

  it('says the figures may be out of step when putting things back fails too', async () => {
    cash(10_000, 'USD');
    stub(null);
    // The log saves, the holdings will not, and the log cannot be put back.
    failing = (key, call) => key === 'lyra.portfolio.holdings' || (key === 'lyra.trades.logs' && call > 1);
    const refused: string[] = [];
    expect(await buy('NVDA', 1, { onRefused: (reason) => refused.push(reason) })).toBeNull();
    expect(refused).toEqual(['Lyra could not save this on your device, and could not put back what it had changed, so your figures may be out of step.']);
  });

  it('says the same on an undo whose put-back fails', async () => {
    cash(10_000, 'USD');
    stub(null);
    const log = await buy('NVDA', 1);
    // The first log save is the undo itself: let it through once, then fail the holdings and the put-back.
    let first = true;
    failing = (key) => {
      if (key === 'lyra.trades.logs' && first) {
        first = false;
        return false;
      }
      return key === 'lyra.portfolio.holdings' || key === 'lyra.trades.logs';
    };
    expect(undoLocalTradeLog(log!.id)).toEqual({ ok: false, error: 'Could not update holdings on this device, and could not put back what it had changed, so your figures may be out of step.' });
  });
});

describe('the chat grounding', () => {
  it('sends saved cash with no currency as a number, never as US dollars', () => {
    const g = buildSoloDeviceGrounding({ holdings: [], watchlist: [], capital: { cashAvailable: 10_000 } }, demoDashboardData);
    expect(g).toContain('cash 10,000.00 (currency not saved)');
    expect(g).not.toMatch(/cash (US)?\$10,000/);
  });
});
