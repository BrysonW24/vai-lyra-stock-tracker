// @vitest-environment jsdom
/** The confirm card says the typed count and price, and Confirm sends exactly those. */
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ChatWidget } from '@/components/chat/ChatWidget';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('ChatWidget typed trade', () => {
  it('shows the typed count and price and posts them on confirm', async () => {
    const saved: unknown[] = [];
    Element.prototype.scrollTo = () => {};
    Object.defineProperty(window, 'localStorage', { configurable: true, value: { getItem: () => null, setItem: () => {}, removeItem: () => {} } });
    vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
      if (url === '/api/ai/status') return Response.json({ freeAvailable: true, authenticated: false });
      if (url === '/api/trades') {
        saved.push(JSON.parse(String(init?.body)));
        return Response.json({ ok: true, data: { id: 'log-1' } });
      }
      return Response.json({ ok: true, text: 'Check the card.', action: { type: 'log_trade', symbol: 'NVDA', side: 'buy', notional: 1800, typedShares: 10, typedPrice: 180 } });
    }));

    render(<ChatWidget open onClose={() => {}} />);
    await screen.findByText('Include my book');
    const box = screen.getByPlaceholderText(/Ask about your book/);
    fireEvent.change(box, { target: { value: 'I bought 10 shares of NVDA at $180' } });
    fireEvent.keyDown(box, { key: 'Enter' });
    await screen.findByText(/10 shares at \$180$/, { selector: 'span' });
    fireEvent.click(screen.getByText('Confirm', { selector: 'button' }));
    await waitFor(() => expect(saved).toHaveLength(1));
    expect(saved[0]).toMatchObject({ symbol: 'NVDA', notional: 1800, shares: 10, price: 180 });
  });
});
