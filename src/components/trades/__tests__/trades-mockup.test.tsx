// @vitest-environment jsdom
/**
 * The Trade log mockup: the Solo empty state (one line, one more line, one button), each trade's cash,
 * company and day, and the reason prompt in an opened trade ("Why did you buy it?"). Undo's confirm and
 * the Log a trade sheet are covered in trade-log-undo-648.
 */
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TradeLogView } from '@/components/trades/TradeLogView';
import { saveOnboardingSummary } from '@/lib/onboarding-summary';
import { loadLocalTradeLogs } from '@/lib/local-trades';
import { installMemoryStorage } from '../../../../tests/setup/memory-storage';

beforeEach(() => {
  installMemoryStorage();
  saveOnboardingSummary({ onboarded: true, tradedBefore: 'yes', portfolioCount: 0, watchlistCount: 0, capital: { baseCurrency: 'USD', cashAvailable: 1000 } });
  vi.stubGlobal('fetch', vi.fn(async (url: string) => {
    if (url === '/api/trades') return { json: async () => ({ demo: true }) };
    if (url === '/api/trades/reasons') return { json: async () => ({ ok: true, reasons: [] }) };
    return { json: async () => ({ valid: true, price: 150 }) };
  }));
});
/** The fx endpoint answers with this AUD-per-USD close of 17 Jul; everything else as before. */
function withRate(audPerUsd: number | null, source?: string) {
  vi.stubGlobal('fetch', vi.fn(async (url: string) => {
    if (url === '/api/portfolio/fx') return { ok: true, json: async () => ({ audPerUsd, rateSession: audPerUsd ? '2026-07-17' : null, ...(source ? { source } : {}) }) };
    if (url === '/api/trades') return { json: async () => ({ demo: true }) };
    if (url === '/api/trades/reasons') return { json: async () => ({ ok: true, reasons: [] }) };
    return { json: async () => ({ valid: true, price: 150 }) };
  }));
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('the Trade log, as drawn', () => {
  it('on Solo with nothing logged: one line, one more line, one Log a trade button', () => {
    render(<TradeLogView solo />);
    expect(screen.getByText('No trades logged yet.')).toBeTruthy();
    expect(screen.getByText('Log a buy or a sell to keep your record.')).toBeTruthy();
    expect(screen.getAllByRole('button', { name: 'Log a trade' })).toHaveLength(1);
    expect(document.body.textContent).not.toMatch(/Use the form above|tell Lyra/);
  });

  describe('each trade', () => {
    const trade = (extra: object) => ({
      id: 'local-1', symbol: 'NVDA', side: 'buy', notional_value: 2404, quantity_delta: 20, fill_price: 120.2, cash_delta: -2404,
      status: 'applied', source: 'form', created_at: '2026-12-08T03:00:00Z', undone_at: null, currency: 'USD', ...extra,
    });
    const show = (...logs: object[]) => {
      vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-21T01:00:00Z') });
      window.localStorage.setItem('lyra.trades.logs', JSON.stringify(logs));
      return render(<TradeLogView solo names={{ NVDA: 'NVIDIA · Semiconductors' }} />);
    };
    afterEach(() => vi.useRealTimers());

    it('writes whole cash without cents, and keeps the cents a fee adds', () => {
      show(trade({ id: 'local-1' }), trade({ id: 'local-2', cash_delta: -2413.5 }));
      expect(screen.getByText('US$2,404')).toBeTruthy();
      expect(screen.getByText('US$2,413.50')).toBeTruthy();
      expect(screen.getAllByText('US$120.20')).toHaveLength(2);
    });

    it('says the company and the day given, the year only for an older trade, and that no day was given where none was', () => {
      const { container } = show(trade({ id: 'local-1', traded_on: '2026-12-08' }), trade({ id: 'local-2', traded_on: '2025-03-10' }), trade({ id: 'local-3' }));
      expect(container.textContent).toContain('NVIDIA · Semiconductors · Tue 8 Dec');
      expect(container.textContent).toContain('NVIDIA · Semiconductors · 10 Mar 2025');
      expect(container.textContent).toContain('NVIDIA · Semiconductors · day not given');
    });

    it('names the day in the Undo sheet, and the time it was logged in the opened row', async () => {
      show(trade({ traded_on: '2026-12-08' }));
      fireEvent.click(screen.getByRole('button', { name: /^BUY NVDA/ }));
      expect(await screen.findByText(/^Logged on 8 Dec at \d{1,2}:\d{2} [ap]m\.$/)).toBeTruthy();
      fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
      // The sheet joins a sentence's last two words with a no-break space (keepLastWords); read here as a plain one.
      const sheet = (screen.getByRole('dialog', { name: 'Undo this trade?' }).textContent ?? '').replace(/\s+/g, ' ');
      expect(sheet).toContain('Bought 20 NVDA at US$120.20 on Tue 8 Dec.');
    });

    it('does not say a day in the Undo sheet that was never given', () => {
      show(trade({}));
      fireEvent.click(screen.getByRole('button', { name: /^BUY NVDA.*day not given, logged Tue 8 Dec/ }));
      fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
      const sheet = (screen.getByRole('dialog', { name: 'Undo this trade?' }).textContent ?? '').replace(/\s+/g, ' ');
      expect(sheet).toContain('Bought 20 NVDA at US$120.20, day not given.');
    });
  });

  it('keeps one gradient button: Log a trade turns quiet while its sheet is open', () => {
    const { container } = render(<TradeLogView solo />);
    const open = screen.getByRole('button', { name: 'Log a trade' });
    expect(open.className).toContain('--lyra-brand-gradient');
    fireEvent.click(open);
    const behind = [...container.querySelectorAll('button')].find((button) => button.textContent === 'Log a trade')!;
    expect(screen.getByRole('button', { name: 'Log trade' }).className).toContain('--lyra-brand-gradient');
    expect(behind.className).not.toContain('--lyra-brand-gradient');
  });

  it('asks "Why did you buy it?" in an opened bought trade', async () => {
    render(<TradeLogView />);
    fireEvent.click(await screen.findByRole('button', { name: 'Log a trade' }));
    fireEvent.change(screen.getByLabelText('Ticker'), { target: { value: 'NVDA' } });
    fireEvent.change(screen.getByLabelText('Shares'), { target: { value: '1' } });
    fireEvent.change(screen.getByLabelText('Price per share'), { target: { value: '150' } });
    fireEvent.click(screen.getByRole('button', { name: 'Log trade' }));
    await screen.findByText('Logged: bought 1 NVDA at US$150.00. Undo it from the list below.');
    const row = await screen.findByRole('button', { name: /^BUY NVDA 1 shares at .*, reason$/ });
    fireEvent.click(row);
    expect(await screen.findByText('Why did you buy it?')).toBeTruthy();
    expect(screen.getByLabelText('Your reason for the NVDA trade')).toBeTruthy();
  });

  it('says a buy larger than the saved cash is refused for that reason, not for the ticker', async () => {
    render(<TradeLogView />);
    fireEvent.click(await screen.findByRole('button', { name: 'Log a trade' }));
    fireEvent.change(screen.getByLabelText('Ticker'), { target: { value: 'NVDA' } });
    fireEvent.change(screen.getByLabelText('Shares'), { target: { value: '20' } });
    fireEvent.change(screen.getByLabelText('Price per share'), { target: { value: '150' } });
    fireEvent.click(screen.getByRole('button', { name: 'Log trade' }));
    expect(await screen.findByText('This buy costs more than the cash you have saved in Lyra, so it was not logged.')).toBeTruthy();
    expect(screen.queryByText(/Check the ticker is one Lyra can read/)).toBeNull();
  });

  async function logBuy(shares: string) {
    fireEvent.click(await screen.findByRole('button', { name: 'Log a trade' }));
    fireEvent.change(screen.getByLabelText('Ticker'), { target: { value: 'NVDA' } });
    fireEvent.change(screen.getByLabelText('Shares'), { target: { value: shares } });
    fireEvent.change(screen.getByLabelText('Price per share'), { target: { value: '150' } });
    fireEvent.click(screen.getByRole('button', { name: 'Log trade' }));
  }

  it('says the device would not save it when the cash balance cannot be stored, not that cash is short', async () => {
    const setItem = window.localStorage.setItem.bind(window.localStorage);
    vi.spyOn(window.localStorage, 'setItem').mockImplementation((key: string, value: string) => {
      if (key === 'lyra.onboarding.summary') throw new Error('QuotaExceededError');
      setItem(key, value);
    });
    render(<TradeLogView />);
    await logBuy('1');
    expect(await screen.findByText('Lyra could not save this on your device, so it was not logged.')).toBeTruthy();
    expect(screen.queryByText(/costs more than the cash/)).toBeNull();
  });

  it('says the device would not save it when the trade itself cannot be stored', async () => {
    vi.spyOn(window.localStorage, 'setItem').mockImplementation(() => { throw new Error('QuotaExceededError'); });
    render(<TradeLogView />);
    await logBuy('1');
    expect(await screen.findByText('Lyra could not save this on your device, so it was not logged.')).toBeTruthy();
    expect(screen.queryByText(/Check the ticker/)).toBeNull();
  });

  it('compares a US buy with cash saved in AUD only once converted, and names the amount and the rate', async () => {
    saveOnboardingSummary({ onboarded: true, tradedBefore: 'yes', portfolioCount: 0, watchlistCount: 0, capital: { baseCurrency: 'AUD', cashAvailable: 1000 } });
    withRate(1.544);
    render(<TradeLogView />);
    await logBuy('20');
    expect(await screen.findByText('This buy comes to A$4,632.00 at 1.544 AUD per USD, more than the cash you have saved in Lyra, so it was not logged.')).toBeTruthy();
  });

  it('shows on a logged row what it took from cash saved in AUD, at which rate and day', async () => {
    saveOnboardingSummary({ onboarded: true, tradedBefore: 'yes', portfolioCount: 0, watchlistCount: 0, capital: { baseCurrency: 'AUD', cashAvailable: 10000 } });
    withRate(1.544);
    render(<TradeLogView />);
    await logBuy('1');
    await screen.findByText(/Logged: bought 1 NVDA/);
    expect(screen.getByText('A$231.60 of your cash, at 1.544 AUD per USD (Yahoo Finance, Fri 17 Jul)')).toBeTruthy();
  });

  it("names on a logged row the source saved with the trade's rate, whoever published it", async () => {
    saveOnboardingSummary({ onboarded: true, tradedBefore: 'yes', portfolioCount: 0, watchlistCount: 0, capital: { baseCurrency: 'AUD', cashAvailable: 10000 } });
    withRate(1.544, 'European Central Bank');
    render(<TradeLogView />);
    await logBuy('1');
    await screen.findByText(/Logged: bought 1 NVDA/);
    expect(screen.getByText('A$231.60 of your cash, at 1.544 AUD per USD (European Central Bank, Fri 17 Jul)')).toBeTruthy();
    expect(screen.queryByText(/Yahoo Finance, Fri 17 Jul/)).toBeNull();
  });

  it('says on the form and on the row when there is no rate, and leaves the cash alone', async () => {
    saveOnboardingSummary({ onboarded: true, tradedBefore: 'yes', portfolioCount: 0, watchlistCount: 0, capital: { baseCurrency: 'AUD', cashAvailable: 1000 } });
    withRate(null);
    render(<TradeLogView />);
    await logBuy('1');
    expect(await screen.findByText(/Lyra could not convert USD to AUD, so your cash was not changed\./)).toBeTruthy();
    expect(screen.getByText('Your saved cash was not changed, since Lyra could not read a USD to AUD rate')).toBeTruthy();
  });

  it('names the amount, the rate and its day in the form confirmation', async () => {
    saveOnboardingSummary({ onboarded: true, tradedBefore: 'yes', portfolioCount: 0, watchlistCount: 0, capital: { baseCurrency: 'AUD', cashAvailable: 10000 } });
    withRate(1.544);
    render(<TradeLogView />);
    await logBuy('1');
    const done = (await screen.findByText(/Logged: bought 1 NVDA/)).textContent!.replace(/\s+/g, ' ');
    expect(done).toContain('Took A$231.60 from your cash at 1.544 AUD per USD, the rate of Fri 17 Jul.');
  });

  it('logs one trade for a double tap on Log trade', async () => {
    withRate(null);
    render(<TradeLogView />);
    fireEvent.click(await screen.findByRole('button', { name: 'Log a trade' }));
    fireEvent.change(screen.getByLabelText('Ticker'), { target: { value: 'NVDA' } });
    fireEvent.change(screen.getByLabelText('Shares'), { target: { value: '1' } });
    fireEvent.change(screen.getByLabelText('Price per share'), { target: { value: '150' } });
    const submit = screen.getByRole('button', { name: 'Log trade' });
    fireEvent.click(submit);
    fireEvent.click(submit);
    await screen.findByText(/Logged: bought 1 NVDA/);
    expect(loadLocalTradeLogs()).toHaveLength(1);
  });

  it('keeps the first undo\'s message for a double tap on Undo trade, never "Already undone."', async () => {
    withRate(null);
    render(<TradeLogView />);
    await logBuy('1');
    await screen.findByText(/Logged: bought 1 NVDA/);
    const row = screen.getByRole('button', { name: /BUY NVDA/ }).closest('tr')!;
    fireEvent.click(within(row).getByRole('button', { name: 'Undo' }));
    const confirm = screen.getByRole('button', { name: 'Undo trade' });
    fireEvent.click(confirm);
    fireEvent.click(confirm);
    await screen.findByText(/Trade undone for NVDA/);
    expect(screen.queryByText('Already undone.')).toBeNull();
    expect(loadLocalTradeLogs()[0]!.status).toBe('undone');
  });
});
