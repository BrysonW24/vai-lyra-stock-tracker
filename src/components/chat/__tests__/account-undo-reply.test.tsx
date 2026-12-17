// @vitest-environment jsdom
/**
 * Chat's undo of a trade on an account reads the reply: it is marked undone only when the reply is ok,
 * a refused undo keeps the trade and says why, and an undo's note (a lot changed since) is shown.
 */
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

const reply = (body: unknown, status = 200) => ({ ok: status < 400, status, json: async () => body });
let undoReply: { body: unknown; status: number } = { body: { ok: true, data: { id: 't1', note: null } }, status: 200 };

beforeEach(() => {
  Element.prototype.scrollTo = () => {};
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    if (url === '/api/ai/status') return reply({ hostedOpenAi: false, hostedOpenAiModel: '', sharedGoogle: false });
    if (url === '/api/ai/chat') return reply({ ok: true, text: 'I can log that.', action: { type: 'log_trade', symbol: 'NVDA', side: 'buy', notional: 5000 } });
    if (url === '/api/trades' && init?.method === 'DELETE') {
      if (undoReply.body === 'no reply') throw new TypeError('Failed to fetch');
      if (undoReply.body === 'unreadable') return { ok: false, status: undoReply.status, json: async () => { throw new SyntaxError('Unexpected token <'); } };
      return reply(undoReply.body, undoReply.status);
    }
    return reply({ ok: true, data: { id: 't1' } });
  });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

async function logThenUndo() {
  render(<ChatWidget open onClose={() => {}} />);
  fireEvent.change(screen.getByPlaceholderText(/Ask a /), { target: { value: 'I bought $5,000 of NVDA' } });
  fireEvent.click(screen.getByLabelText('Send'));
  const confirm = await screen.findByText('Confirm', { selector: 'button' });
  fireEvent.change(screen.getByLabelText('Shares'), { target: { value: '25' } });
  fireEvent.change(screen.getByLabelText('Price per share'), { target: { value: '200' } });
  fireEvent.click(confirm);
  await screen.findByText(/NVDA trade logged\./);
  fireEvent.click(screen.getByText('Undo', { selector: 'button' }));
}

it('keeps a refused undo as logged, says why, and leaves Undo to try again', async () => {
  const refused = 'You now hold fewer NVDA shares than this trade bought, so Lyra can\'t undo it. Nothing was changed.';
  undoReply = { body: { ok: false, error: refused }, status: 400 };
  await logThenUndo();
  expect(await screen.findByText(new RegExp(refused.replace(/[.?']/g, '.')))).toBeTruthy();
  expect(screen.queryByText(/^Undone\./)).toBeNull();
  expect(screen.getByText(/NVDA trade logged\./)).toBeTruthy();
  expect(screen.getByText('Undo', { selector: 'button' })).toBeTruthy();
});

it('marks it undone and shows the note an account undo returns', async () => {
  const note = "You changed NVDA after this trade, so Lyra only took the trade's shares off. Check its average cost.";
  undoReply = { body: { ok: true, data: { id: 't1', note } }, status: 200 };
  await logThenUndo();
  const undone = await screen.findByText(/^Undone\. The NVDA trade is reversed\./);
  expect(undone.textContent).toContain(note);
});

it('marks it undone with no note when the reply has none', async () => {
  undoReply = { body: { ok: true, data: { id: 't1', note: null } }, status: 200 };
  await logThenUndo();
  const undone = await screen.findByText(/^Undone\. The NVDA trade is reversed\./);
  expect(undone.textContent).toBe('Undone. The NVDA trade is reversed.');
});

it.each([
  ['an unreadable reply', 'unreadable'],
  ['no reply at all', 'no reply'],
])('with %s, says Lyra could not confirm the undo, never that nothing was changed', async (_case, body) => {
  undoReply = { body, status: 502 };
  await logThenUndo();
  expect(await screen.findByText(/Lyra couldn't confirm the undo\. Check your trade log\./)).toBeTruthy();
  expect(screen.queryByText(/[Nn]othing was (changed|undone)/)).toBeNull();
  expect(screen.queryByText(/^Undone\./)).toBeNull();
});
