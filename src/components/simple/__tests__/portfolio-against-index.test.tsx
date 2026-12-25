// @vitest-environment jsdom
/** Home's first card (home-v3.html): the day's move, your portfolio against the S&P 500 over a span, and the total. */
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PortfolioAgainstIndex } from '@/components/simple/PortfolioAgainstIndex';
import { requestHoldingActions } from '@/lib/request-holding-actions';
import { requestHoldingCloses } from '@/lib/request-holding-closes';
import { requestPortfolioFrame } from '@/lib/request-portfolio-frame';
import type { PortfolioHolding } from '@/types/scanner';

vi.mock('@/lib/request-portfolio-frame', () => ({ requestPortfolioFrame: vi.fn() }));
vi.mock('@/lib/request-holding-closes', () => ({ requestHoldingCloses: vi.fn() }));
vi.mock('@/lib/request-holding-actions', async (original) => ({
  ...(await original<typeof import('@/lib/request-holding-actions')>()),
  requestHoldingActions: vi.fn(),
}));

const DAYS = ['2025-12-04', '2026-11-04', '2026-11-27', '2026-12-02', '2026-12-03', '2026-12-04'];
const on = (closes: number[]) => ({ dates: DAYS, closes });
// Over the month to 4 December NVDA gains a fifth and the S&P 500 a tenth.
const nvda = on([50, 100, 104, 110, 115, 120]);
const index = on([80, 100, 101, 104, 108, 110]);
const held = (patch: Partial<PortfolioHolding>): PortfolioHolding =>
  ({ symbol: 'NVDA', quantity: 10, averagePrice: 100, currentPrice: 120, marketValue: 1200, currency: 'USD', purchaseDate: '2025-12-04', ...patch }) as PortfolioHolding;
const CBA = held({ symbol: 'CBA.AX', currency: 'AUD', quantity: 10, averagePrice: 150, currentPrice: 150, marketValue: 1500 });

const frame = vi.mocked(requestPortfolioFrame);
const closes = vi.mocked(requestHoldingCloses);
const actions = vi.mocked(requestHoldingActions);
const market = { audPerUsd: 1.5, rateSession: '2026-12-04', indices: { USD: index, AUD: on([1, 2, 4, 8, 16, 32]) } };

beforeEach(() => {
  frame.mockResolvedValue(market);
  closes.mockResolvedValue({ NVDA: nvda });
  actions.mockResolvedValue(null);
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

const card = (holdings: PortfolioHolding[] | null) => (
  <PortfolioAgainstIndex
    account
    holdings={holdings}
    head={{ label: 'Your portfolio today', value: '+0.7%', tone: 'up', line: { figure: '+A$600', tone: 'up', words: '· S&P 500 +0.3%' } }}
    total={{ value: 'A$86,400', second: 'In 4 holdings' }}
  />
);
const keys = async () => within(await screen.findByRole('list', { name: 'Lines in the chart' })).getAllByRole('listitem').map((key) => key.textContent);
const plot = () => screen.queryByRole('img');

describe("Home's first card", () => {
  it('leads with the day, opens on a month against the S&P 500, and the total opens Portfolio', async () => {
    const { container } = render(card([held({})]));
    expect(await keys()).toEqual(['Your portfolio+20.0%', 'S&P 500+10.0%']);
    expect(plot()?.getAttribute('aria-label')).toContain('over the month');
    expect(screen.getByRole('radio', { name: '1M' }).getAttribute('aria-checked')).toBe('true');
    expect(screen.getAllByRole('radio').map((span) => span.textContent)).toEqual(['1W', '1M', '1Y', 'Since bought']);
    expect(screen.getByRole('link', { name: /A\$86,400\s*In 4 holdings/ }).getAttribute('href')).toBe('/portfolio');
    // The figures have their day and their source on the card, not behind a tap.
    expect(container.querySelector('summary')?.textContent).toBe('Daily closes to Fri 4 Dec, Yahoo Finance');
    expect(container.textContent).toContain('Both lines are in US dollars.');
    // Dividends are only in "since bought", so a month does not ask for them.
    expect(actions).not.toHaveBeenCalled();
  });

  it('draws another span when it is picked, and reads the dividends for since bought', async () => {
    render(card([held({})]));
    await keys();
    fireEvent.click(screen.getByRole('radio', { name: 'Since bought' }));
    await waitFor(async () => expect(await keys()).toEqual(['Your portfolio+20.0%', 'S&P 500+37.5%']));
    expect(actions).toHaveBeenCalledWith('NVDA', true);
    expect(plot()?.getAttribute('aria-label')).toContain('since you bought');
  });

  it('sets nothing against the S&P 500 when no holding is in US dollars, says so, and asks for no prices', () => {
    const { container } = render(card([CBA]));
    expect(container.textContent).toContain('Not set against the S&P 500 yet, as not every holding is in US dollars. Portfolio has a line for each one.');
    expect(container.textContent).toContain('+0.7%');
    expect(container.querySelector('[aria-busy]')).toBeNull();
    // No switch that would change nothing, no empty chart, and the total still opens Portfolio.
    expect([...container.querySelectorAll('a, button, summary, svg[role="img"]')].map((part) => part.getAttribute('href'))).toEqual(['/portfolio']);
    expect(frame).not.toHaveBeenCalled();
    expect(closes).not.toHaveBeenCalled();
  });

  it("draws US and Australian shares as one line in Australian dollars, each day at that day's rate, and names the rates' source", async () => {
    // The US dollar is A$1.50 until the last day, then A$1.65.
    frame.mockResolvedValue({ ...market, rates: { dates: DAYS, audPerUsd: [1.5, 1.5, 1.5, 1.5, 1.5, 1.65], source: 'European Central Bank', readOn: '2026-12-05' } });
    closes.mockResolvedValue({ NVDA: nvda, 'CBA.AX': on([150, 150, 150, 150, 150, 150]) });
    const { container } = render(card([held({}), CBA]));
    // A$1,500 of each a month ago. NVDA is now 10 x 120 x 1.65 = A$1,980, so A$3,480 on A$3,000; the index is 110 x 1.65 on 100 x 1.5.
    expect(await keys()).toEqual(['Your portfolio+16.0%', 'S&P 500+21.0%']);
    expect(screen.getAllByRole('radio')).toHaveLength(4);
    for (const said of ["Both lines are in Australian dollars, each day at that day's exchange rate.", "Today's values use the rate of 4 Dec, the day the S&P 500 last closed.", 'Exchange rates: European Central Bank.', 'Daily rates, worked out by Lyra from the euro rate of each dollar.']) {
      expect(container.textContent).toContain(said);
    }
    expect(container.textContent).not.toContain('Both lines are in US dollars.');
    expect(container.textContent).not.toContain('ASX 200');
  });

  it("says the rate's own day when the bank published none on the day the S&P 500 last closed", async () => {
    // New York closed on 4 Dec; the bank's last rate is from 3 Dec.
    frame.mockResolvedValue({ ...market, rates: { dates: DAYS.slice(0, 5), audPerUsd: [1.5, 1.5, 1.5, 1.5, 1.5], source: 'European Central Bank', readOn: '2026-12-05' } });
    closes.mockResolvedValue({ NVDA: nvda, 'CBA.AX': on([150, 150, 150, 150, 150, 150]) });
    const { container } = render(card([held({}), CBA]));
    await keys();
    expect(container.textContent).toContain("Today's values use the rate of 3 Dec, the last one published before the S&P 500 closed on 4 Dec.");
    expect(container.textContent).not.toContain('the day the S&P 500 last closed');
  });

  it('keeps the room and says why when the daily rates could not be read: no line from a single rate', async () => {
    closes.mockResolvedValue({ NVDA: nvda, 'CBA.AX': on([150, 150, 150, 150, 150, 150]) });
    for (const rates of [null, undefined]) {
      frame.mockResolvedValue({ ...market, ...(rates === null ? { rates } : {}) });
      const drawn = render(card([held({}), CBA]));
      expect(await screen.findByText('The daily exchange rates could not be read just now, so no chart is drawn.')).toBeTruthy();
      expect(plot()).toBeNull();
      expect(screen.getAllByRole('radio')).toHaveLength(4);
      drawn.unmount();
    }
  });

  it('names a holding in a third currency as left out, and draws the rest', async () => {
    frame.mockResolvedValue({ ...market, rates: { dates: DAYS, audPerUsd: [1.5, 1.5, 1.5, 1.5, 1.5, 1.5], source: 'European Central Bank', readOn: '2026-12-05' } });
    closes.mockResolvedValue({ NVDA: nvda, 'SHEL.L': nvda });
    const { container } = render(card([held({}), held({ symbol: 'SHEL.L', currency: 'GBP' })]));
    expect(await keys()).toEqual(['Your portfolio+20.0%', 'S&P 500+10.0%']);
    expect(container.textContent).toContain('Left out, priced in another currency: SHEL.L.');
  });

  it('says why there is no chart, and draws none: no market, no purchase date', async () => {
    frame.mockResolvedValue(null);
    const none = render(card([held({})]));
    expect(await screen.findByText('The S&P 500 could not be read just now, so no chart is drawn.')).toBeTruthy();
    expect(plot()).toBeNull();
    none.unmount();

    frame.mockResolvedValue(market);
    const { container } = render(card([held({ purchaseDate: undefined })]));
    expect(await screen.findByText(/Left out: NVDA \(no purchase date\)\./)).toBeTruthy();
    expect(plot()).toBeNull();
    expect(container.querySelector('details a')?.textContent).toBe('Open NVDA');
  });

  it('says when a line is only part of the holdings, and names what is left out', async () => {
    const { container } = render(card([held({}), held({ symbol: 'AMD', purchaseDate: undefined })]));
    expect((await keys())[0]).toBe('Part of yours+20.0%');
    expect(container.querySelector('summary')?.textContent).toBe('Part of your holdings to Fri 4 Dec, Yahoo Finance');
    expect(container.textContent).toContain('AMD (no');
  });

  it('draws your line alone, and says so, when only the S&P 500 was not read', async () => {
    frame.mockResolvedValue({ ...market, indices: { USD: null, AUD: null } });
    render(card([held({})]));
    expect(await keys()).toEqual(['Your portfolio+20.0%', 'S&P 500not read']);
  });

  it('has everything that can be pressed, and the room for each part, before anything is read', async () => {
    const parts = (root: Element) => [...root.querySelectorAll('a, button, summary')].map((part) => part.getAttribute('href') ?? (part.tagName === 'SUMMARY' ? 'summary' : part.textContent));
    const room = (root: Element) => [...root.querySelectorAll('[class*="min-h-"]')].filter((part) => !part.closest('[aria-label="Lines in the chart"]')).map((part) => (part.getAttribute('class')!.match(/\S*min-h-\S+/g) ?? []).join(' '));
    const before = document.createElement('div');
    before.innerHTML = renderToStaticMarkup(<PortfolioAgainstIndex account holdings={null} head={null} total={null} waiting="Loading your portfolio" />);
    expect(before.querySelector('[role="status"]')?.textContent).toBe('Loading your portfolio');
    expect(before.textContent).not.toMatch(/\d%|\$/);
    const { container } = render(card([held({})]));
    await keys();
    expect(parts(container)).toEqual(parts(before));
    expect(room(container)).toEqual(room(before));
  });
});
