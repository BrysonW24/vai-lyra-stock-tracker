// @vitest-environment jsdom
/** The no-account book sent with a question is counted in today's shares, as the screens count it. */
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ChatWidget } from '@/components/chat/ChatWidget';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('ChatWidget and a pre-split holding', () => {
  it('sends the quantity and price in new shares, and no purchase date', async () => {
    const holding = { symbol: 'NVDA', quantity: 10, averageBuyPrice: 1000, purchaseDate: '2026-05-01' };
    const kept = new Map([['lyra.ai.free-share-book', '1']]);
    const sent: { soloContext?: { holdings: unknown[] } }[] = [];
    Element.prototype.scrollTo = () => {};
    Object.defineProperty(window, 'localStorage', {
      configurable: true,
      value: {
        // The holdings store's own key is private to it, so any holdings read is answered.
        getItem: (key: string) => kept.get(key) ?? (/portfolio|holding/i.test(key) ? JSON.stringify([holding]) : null),
        setItem: (key: string, value: string) => void kept.set(key, value),
        removeItem: (key: string) => void kept.delete(key),
      },
    });
    vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
      if (url === '/api/ai/status') return Response.json({ freeAvailable: true, authenticated: false });
      if (url === '/api/holdings/actions') {
        return Response.json({ actions: { NVDA: { splits: [{ date: '2026-06-10', factor: 10, label: '10-for-1' }], closes: { '2026-05-01': 100 } } } });
      }
      sent.push(JSON.parse(String(init?.body)));
      return Response.json({ ok: true, text: 'Noted.' });
    }));

    render(<ChatWidget open onClose={() => {}} />);
    await screen.findByText('Include my book');
    const box = screen.getByPlaceholderText(/Ask about your book/);
    fireEvent.change(box, { target: { value: 'How is my book?' } });
    fireEvent.keyDown(box, { key: 'Enter' });
    await waitFor(() => expect(sent).toHaveLength(1));
    expect(sent[0].soloContext!.holdings).toEqual([{ symbol: 'NVDA', quantity: 100, averageBuyPrice: 100 }]);
  });
});
