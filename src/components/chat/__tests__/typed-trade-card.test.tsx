// @vitest-environment jsdom
/** The confirm card says the typed count and price, and Confirm sends exactly those. */
/** The reader's own question is drawn in the gradient too, so these count gradient buttons and links only. */
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ChatWidget } from '@/components/chat/ChatWidget';

// These cases are about what is posted, so they run as a deploy with accounts: Solo posts no trade.
vi.mock('@/lib/supabase/client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/supabase/client')>()),
  isSupabaseConfigured: () => true,
}));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

/** Says one trade, with the reply and the log's answer stubbed, up to the confirm card. */
async function toCard(action: Record<string, unknown>, logged: Record<string, unknown>) {
  const saved: unknown[] = [];
  Element.prototype.scrollTo = () => {};
  Object.defineProperty(window, 'localStorage', { configurable: true, value: { getItem: () => null, setItem: () => {}, removeItem: () => {} } });
  vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
    if (url === '/api/ai/status') return Response.json({ freeAvailable: true, authenticated: false });
    if (url === '/api/trades') {
      saved.push(JSON.parse(String(init?.body)));
      return Response.json({ ok: true, data: logged });
    }
    return Response.json({ ok: true, text: 'Check the card.', action: { type: 'log_trade', symbol: 'NVDA', side: 'buy', ...action } });
  }));

  render(<ChatWidget open onClose={() => {}} />);
  await screen.findByText(/Free answers are written by/);
  const box = screen.getByPlaceholderText(/Ask a /);
  fireEvent.change(box, { target: { value: 'log it' } });
  fireEvent.keyDown(box, { key: 'Enter' });
  await screen.findByText('Check the card.');
  return saved;
}
const confirm = () => fireEvent.click(screen.getByText('Confirm', { selector: 'button' }));

describe('ChatWidget trade card', () => {
  it('keeps one gradient button: Send until a card is open, then only the newest Confirm', async () => {
    const gradient = () => [...document.querySelectorAll('button[class*="brand-gradient"], a[class*="brand-gradient"]')];
    await toCard({ notional: 500 }, {});
    expect(gradient()).toEqual([screen.getByText('Confirm', { selector: 'button' })]);
    const box = screen.getByLabelText('Message to Lyra');
    fireEvent.change(box, { target: { value: 'log it again' } });
    fireEvent.keyDown(box, { key: 'Enter' });
    await waitFor(() => expect(screen.getAllByText('Confirm', { selector: 'button' })).toHaveLength(2));
    expect(gradient()).toEqual([screen.getAllByText('Confirm', { selector: 'button' })[1]]);
    fireEvent.click(screen.getByText('log it again'));
    fireEvent.click(screen.getByText('New chat', { selector: 'button' }));
    expect(gradient()).toEqual([screen.getByLabelText('Send')]);
  });

  it('says the typed count and price before and after Confirm, and posts them', async () => {
    const saved = await toCard({ notional: 123.5, typedShares: 1000, typedPrice: 0.1235 }, { id: 'log-1', quantity: 1000, fillPrice: 0.1235 });
    expect(screen.getByText("Records 1,000 shares at $0.1235, with today's date.")).toBeTruthy();
    expect(screen.getByLabelText<HTMLInputElement>('Shares').value).toBe('1000');
    expect(screen.getByLabelText<HTMLInputElement>('Price per share').value).toBe('0.1235');
    confirm();
    await screen.findByText(/Recorded 1,000 shares at US\$0\.1235\./);
    expect(saved[0]).toMatchObject({ symbol: 'NVDA', notional: 123.5, shares: 1000, price: 0.1235 });
  });

  it('will not confirm a sale whose fee is more than it brings in, until the figures are put right', async () => {
    // 1 at 5 is 5, less than the 9.50 fee. 2 at 5 is 10.
    const saved = await toCard({ side: 'sell', notional: 5, typedShares: 1, typedPrice: 5, typedFee: 9.5 }, { id: 'log-4', quantity: 2, fillPrice: 5 });
    expect(screen.getByText('A fee cannot be more than the sale itself.')).toBeTruthy();
    expect(screen.getByText<HTMLButtonElement>('Confirm', { selector: 'button' }).disabled).toBe(true);
    confirm();
    expect(saved).toHaveLength(0);
    fireEvent.change(screen.getByLabelText('Shares'), { target: { value: '2' } });
    expect(screen.queryByText('A fee cannot be more than the sale itself.')).toBeNull();
    confirm();
    await waitFor(() => expect(saved).toHaveLength(1));
    expect(saved[0]).toMatchObject({ side: 'sell', shares: 2, price: 5, fee: 9.5 });
  });

  it('requires the actual count and price when quote proof is absent, and posts those entries', async () => {
    const saved = await toCard({ notional: 500 }, { id: 'log-2', quantity: 2.5, fillPrice: 200 });
    expect(screen.getByText(/Enter the shares and actual fill price you paid before confirming/)).toBeTruthy();
    // Confirm stays dim until both figures are in; the line under a box says which one is missing.
    expect(screen.getByText<HTMLButtonElement>('Confirm', { selector: 'button' }).disabled).toBe(true);
    confirm();
    expect(saved).toHaveLength(0);
    fireEvent.change(screen.getByLabelText('Shares'), { target: { value: '2.5' } });
    expect(screen.getByText('Enter the price you paid.', { selector: '[role="alert"]' })).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Price per share'), { target: { value: '200' } });
    expect(screen.getByText("Records 2.5 shares at $200, with today's date.")).toBeTruthy();
    confirm();
    await screen.findByText(/Recorded 2\.5 shares at US\$200\./);
    expect(saved[0]).toMatchObject({ shares: 2.5, price: 200 });
  });

  it('does not treat a preview without source and time as a fill', async () => {
    const saved = await toCard({ notional: 500, estShares: 2.5, estPrice: 200 }, {});
    expect(document.body.textContent).not.toContain('Quote reference:');
    confirm();
    expect(saved).toHaveLength(0);
  });

  it('shows only a sourced, dated quote as a reference, never as the recorded fill', async () => {
    const saved = await toCard({ notional: 500, estShares: 2.5, estPrice: 200, estPriceAsOf: '2026-12-10T21:00:00Z', estPriceSource: 'Some Feed' }, { id: 'log-quoted', quantity: 2, fillPrice: 250 });
    expect(screen.getByText(/Quote reference: about 2\.5 shares at \$200 \(Some Feed, /)).toBeTruthy();
    expect(document.body.textContent).toContain('This is not the recorded fill.');
    fireEvent.change(screen.getByLabelText('Shares'), { target: { value: '2' } });
    fireEvent.change(screen.getByLabelText('Price per share'), { target: { value: '250' } });
    expect(screen.getByText("Records 2 shares at $250, with today's date.")).toBeTruthy();
    confirm();
    await screen.findByText(/Recorded 2 shares at US\$250\./);
    expect(saved[0]).toMatchObject({ shares: 2, price: 250 });
    cleanup();
    await toCard({ notional: 500, estShares: 2.5, estPrice: 200, estPriceAsOf: '2026-12-10T21:00:00Z' }, {});
    expect(document.body.textContent).not.toContain('Quote reference:');
    expect(document.body.textContent).not.toContain('Yahoo');
  });

  it('keeps invalid amount-only drafts visible and does not post them', async () => {
    const saved = await toCard({ notional: 500 }, {});
    const shares = screen.getByLabelText<HTMLInputElement>('Shares');
    const price = screen.getByLabelText<HTMLInputElement>('Price per share');
    for (const [count, fill] of [['', '200'], ['2', ''], ['0', '200'], ['2', '-'], ['1000000001', '200']]) {
      fireEvent.change(shares, { target: { value: count } });
      fireEvent.change(price, { target: { value: fill } });
      confirm();
      expect(saved).toHaveLength(0);
      expect(screen.getByText<HTMLButtonElement>('Confirm', { selector: 'button' }).disabled).toBe(true);
      expect(document.querySelector('[role="alert"]')?.textContent).toMatch(/^Enter /);
      expect(shares.value).toBe(count);
      expect(price.value).toBe(fill);
    }
  });

  it('gives the Open trade log link and Undo a 44px hit area at every width', async () => {
    await toCard({ notional: 500, estShares: 2.5, estPrice: 200 }, { id: 'log-3', quantity: 2.5, fillPrice: 200 });
    fireEvent.change(screen.getByLabelText('Shares'), { target: { value: '2.5' } });
    fireEvent.change(screen.getByLabelText('Price per share'), { target: { value: '200' } });
    confirm();
    const link = await screen.findByText(/Open trade log/);
    expect(link.closest('a')?.className).toMatch(/(^|\s)min-h-11(\s|$)/);
    expect(screen.getByText('Undo').closest('button')?.className).toMatch(/(^|\s)min-h-11(\s|$)/);
  });

  it('posts the fee, the day and the reader\'s zone to /api/trades (row 396)', async () => {
    const saved = await toCard({ notional: 600, typedShares: 5, typedPrice: 120, typedFee: 9.5, typedDate: '2026-12-02' }, { id: 'log-3', quantity: 5, fillPrice: 120 });
    confirm();
    await screen.findByText(/Recorded 5 shares/);
    expect(saved[0]).toMatchObject({ symbol: 'NVDA', shares: 5, price: 120, fee: 9.5, tradedOn: '2026-12-02', timezone: Intl.DateTimeFormat().resolvedOptions().timeZone });
  });
});
