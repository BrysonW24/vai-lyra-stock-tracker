// @vitest-environment jsdom
/** Row 536 (V6-003, V6-005): after a chat trade there is a way to the trade log and to undo, both a thumb wide. */
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ChatWidget } from '@/components/chat/ChatWidget';

vi.mock('@/lib/supabase/client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/supabase/client')>()),
  isSupabaseConfigured: () => true,
}));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

async function loggedTrade() {
  Element.prototype.scrollTo = () => {};
  Object.defineProperty(window, 'localStorage', { configurable: true, value: { getItem: () => null, setItem: () => {}, removeItem: () => {} } });
  vi.stubGlobal('fetch', vi.fn(async (url: string) => {
    if (url === '/api/ai/status') return Response.json({ freeAvailable: true, authenticated: false });
    if (url === '/api/trades') return Response.json({ ok: true, data: { id: 'log-1', quantity: 5, fillPrice: 120 } });
    return Response.json({ ok: true, text: 'Check the card.', action: { type: 'log_trade', symbol: 'NVDA', side: 'buy', notional: 600, typedShares: 5, typedPrice: 120 } });
  }));
  render(<ChatWidget open onClose={() => {}} />);
  await screen.findByText(/Free answers are written by/);
  const box = screen.getByPlaceholderText(/Ask about your book/);
  fireEvent.change(box, { target: { value: 'log it' } });
  fireEvent.keyDown(box, { key: 'Enter' });
  await screen.findByText('Check the card.');
  fireEvent.click(screen.getByText('Confirm', { selector: 'button' }));
  await screen.findByText(/Recorded 5 shares/);
}

describe('a logged chat trade', () => {
  it('links to the trade log and offers Undo, each at least 44px tall', async () => {
    await loggedTrade();
    const link = screen.getByText('Open trade log');
    expect(link.getAttribute('href')).toBe('/trades');
    expect(link.className).toContain('min-h-[44px]');
    const undo = screen.getByText('Undo', { selector: 'button' });
    expect(undo.className).toContain('min-h-[44px]');
  });

  it('no header or disclosure line is under 12px', async () => {
    await loggedTrade();
    const small = Array.from(document.querySelectorAll('[class*="text-[9px]"],[class*="text-[10px]"],[class*="text-[11px]"]')).filter((el) => /Answers from|You confirm|Figures only/.test(el.textContent ?? ''));
    expect(small.map((el) => el.textContent)).toEqual([]);
  });
});
