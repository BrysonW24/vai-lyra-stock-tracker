// @vitest-environment jsdom
/**
 * The Trade log's undo words on Solo say what the undo really does: the holding goes back whole only
 * while it is as the trade left it; once changed, only the trade's shares move, and the line after the
 * undo matches its note. A refusal gives both share counts. Saved cash goes back in every case.
 */
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TradeLogView } from '@/components/trades/TradeLogView';
import { addLocalHolding, loadLocalHoldings } from '@/lib/local-portfolio';
import { addLocalTradeLog } from '@/lib/local-trades';
import { loadOnboardingSummary, saveOnboardingSummary } from '@/lib/onboarding-summary';

const held = () => loadLocalHoldings().find((h) => h.symbol === 'NVDA');
const cash = () => loadOnboardingSummary()?.capital?.cashAvailable;

beforeEach(() => {
  saveOnboardingSummary({
    onboarded: true,
    tradedBefore: 'yes',
    portfolioCount: 0,
    watchlistCount: 0,
    capital: { baseCurrency: 'USD', cashAvailable: 5000 },
  });
  vi.stubGlobal('fetch', vi.fn(async (url: string) => {
    if (url === '/api/trades') return { json: async () => ({ demo: true }) };
    if (url === '/api/trades/reasons') return { json: async () => ({ ok: true, reasons: [] }) };
    return { json: async () => ({ valid: true, price: 150, currency: 'USD' }) };
  }));
});

afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.unstubAllGlobals();
});

async function buy(shares: number) {
  const log = await addLocalTradeLog({ side: 'buy', symbol: 'NVDA', notional: 0, shares, price: 150 });
  expect(log).toBeTruthy();
}

/** Opens the undo sheet for the NVDA buy and returns it. */
async function openUndo() {
  render(<TradeLogView solo />);
  const row = (await screen.findByRole('button', { name: /BUY NVDA/ })).closest('tr')!;
  fireEvent.click(within(row).getByRole('button', { name: 'Undo' }));
  return screen.getByRole('dialog', { name: 'Undo this trade?' });
}

/** Text with the sheet's no-break spaces read as plain spaces. */
const text = (el: Element) => (el.textContent ?? '').replace(/\s+/g, ' ');

const status = () => screen.findByText(/Trade undone for NVDA/).then((el) => el.closest('[role="status"]') as HTMLElement);

describe('undo on the Trade log, with cash saved', () => {
  it('says the holding goes back whole while it is as the trade left it, and the cash comes back', async () => {
    addLocalHolding({ symbol: 'NVDA', quantity: 10, averageBuyPrice: 120 });
    await buy(5);
    expect(cash()).toBe(4250);
    const sheet = await openUndo();
    expect(text(sheet)).toContain('Your holding and any saved cash balance go back to what they were.');
    fireEvent.click(within(sheet).getByRole('button', { name: 'Undo trade' }));
    expect(text(await status())).toContain('Your holdings and any saved cash balance have been restored.');
    expect(held()).toMatchObject({ quantity: 10, averageBuyPrice: 120 });
    expect(cash()).toBe(5000);
  });

  it('says only the trade\'s shares come off once the holding was changed, and the line after matches the note', async () => {
    await buy(10);
    addLocalHolding({ ...held()!, quantity: 12 });
    const sheet = await openUndo();
    expect(text(sheet)).toContain('You changed NVDA since this trade, so only its 10 shares come off.');
    expect(text(sheet)).not.toContain('go back to what they were');
    fireEvent.click(within(sheet).getByRole('button', { name: 'Undo trade' }));
    const said = text(await status());
    expect(said).toContain("so Lyra only took the trade's shares off");
    expect(said).not.toContain('restored');
    expect(held()).toMatchObject({ quantity: 2 });
    expect(cash()).toBe(5000);
  });

  it('gives both share counts when the undo would be refused, and changes nothing', async () => {
    await buy(10);
    addLocalHolding({ ...held()!, quantity: 7 });
    const sheet = await openUndo();
    expect(text(sheet)).toContain('You hold 7 NVDA and this trade bought 10.');
    expect(text(sheet)).toContain("Lyra can't undo it.");
    fireEvent.click(within(sheet).getByRole('button', { name: 'Undo trade' }));
    expect(text(await screen.findByRole('alert'))).toBe(["You hold 7 NVDA and this trade bought 10.", "Lyra can't undo it.", 'Nothing was changed.'].join(' '));
    expect(held()).toMatchObject({ quantity: 7 });
    expect(cash()).toBe(3500);
  });
});
