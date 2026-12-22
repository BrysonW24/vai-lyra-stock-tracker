// @vitest-environment jsdom
/** "Tell me if NVDA drops below $150": the card saves only on Confirm, changes only the level, and undo puts the old one back. */
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

vi.mock('@/lib/supabase/client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/supabase/client')>()),
  isSupabaseConfigured: () => true,
}));
vi.mock('@/lib/account', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/account')>()),
  loadAi: () => ({ provider: 'openai', apiKey: 'test-key', model: 'test-model' }),
}));

import { ChatWidget } from '@/components/chat/ChatWidget';

let action: Record<string, unknown>;
let saves: Array<{ method: string; body: Record<string, unknown> }>;
beforeEach(() => {
  saves = [];
  Element.prototype.scrollTo = () => {};
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    if (url === '/api/ai/status') return Response.json({ freeAvailable: false, authenticated: true });
    if (url === '/api/ai/chat') return Response.json({ ok: true, text: 'I can set a price alert.', action: { type: 'set_level', symbol: 'NVDA', level: 150, score: null, ...action } });
    if (url === '/api/watchlist') {
      saves.push({ method: String(init?.method), body: JSON.parse(String(init?.body)) });
      return Response.json({ ok: true, data: { id: 'row-1' } });
    }
    return Response.json({ ok: false });
  });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const ask = async () => {
  render(<ChatWidget open onClose={() => {}} />);
  fireEvent.change(screen.getByPlaceholderText(/Ask a /), { target: { value: 'Tell me if NVDA drops below $150' } });
  fireEvent.click(screen.getByLabelText('Send'));
  return screen.findByText('Confirm', { selector: 'button' });
};

it('adds a new name with its level, and undo takes it off again', async () => {
  action = {};
  const confirm = await ask();
  expect(screen.getByText('Set a price alert · US$150')).toBeTruthy();
  expect(saves).toEqual([]);
  fireEvent.click(confirm);
  await screen.findByText('Price alert set on NVDA at US$150.');
  expect(saves).toEqual([{ method: 'POST', body: { symbol: 'NVDA', targetPrice: 150, source: 'chat' } }]);
  fireEvent.click(screen.getByText('Undo', { selector: 'button' }));
  await screen.findByText(/NVDA is off your watchlist/);
  expect(saves[1]).toEqual({ method: 'DELETE', body: { id: 'row-1', source: 'chat' } });
});

it("changes only the level of a watched name, and undo puts the reader's own level back", async () => {
  action = { watch: { id: 'row-1', level: 120 } };
  fireEvent.click(await ask());
  await screen.findByText('Price alert set on NVDA at US$150.');
  fireEvent.click(screen.getByText('Undo', { selector: 'button' }));
  await screen.findByText(/Your NVDA level is US\$120 again/);
  expect(saves).toEqual([
    { method: 'PATCH', body: { id: 'row-1', levelOnly: true, targetPrice: 150, whileLevel: 120 } },
    { method: 'PATCH', body: { id: 'row-1', levelOnly: true, targetPrice: 120, whileLevel: 150 } },
  ]);
});
