// @vitest-environment jsdom
/** Ask's states as the render draws them: a failed answer, the daily limit, and a card set aside. */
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

/** Answers each question with the next reply in the list. */
function boot(replies: Array<Record<string, unknown>>) {
  const asked: string[][] = [];
  Element.prototype.scrollTo = () => {};
  Object.defineProperty(window, 'localStorage', { configurable: true, value: { getItem: () => null, setItem: () => {}, removeItem: () => {} } });
  vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
    if (url === '/api/ai/status') return Response.json({ freeAvailable: true, authenticated: true });
    const body = JSON.parse(String(init?.body ?? '{}')) as { messages: { content: string }[] };
    asked.push(body.messages.map((m) => m.content));
    return Response.json(replies.shift() ?? { ok: true, text: 'Noted.' });
  }));
  return asked;
}

async function ask(question: string) {
  render(<ChatWidget open onClose={() => {}} />);
  const box = await screen.findByPlaceholderText('Ask a question');
  fireEvent.change(box, { target: { value: question } });
  fireEvent.keyDown(box, { key: 'Enter' });
}

describe('when an answer fails', () => {
  it('keeps the question, says so, and Try again asks it once more without a second copy', async () => {
    const asked = boot([{ ok: false, reason: 'provider_unavailable' }, { ok: true, text: 'Three names lead.' }]);
    await ask('Which names are strongest today?');
    expect(await screen.findByText('No answer this time')).toBeTruthy();
    expect(screen.getByText('Lyra could not reach its answer service.')).toBeTruthy();
    expect(screen.getAllByText('Which names are strongest today?')).toHaveLength(1);
    fireEvent.click(screen.getByText('Try again'));
    expect(await screen.findByText('Three names lead.')).toBeTruthy();
    expect(asked[1]).toEqual(['Which names are strongest today?']);
    expect(screen.getAllByText('Which names are strongest today?')).toHaveLength(1);
  });

  it('still says what went wrong when it is the reader\'s own key', async () => {
    boot([{ ok: false, reason: 'invalid_key' }]);
    await ask('Which names are strongest today?');
    expect(await screen.findByText(/That key was rejected/)).toBeTruthy();
  });
});

describe('when the free answers are spent', () => {
  it('says when they come back, links a key and today\'s scan, and has one gradient button', async () => {
    boot([{ ok: false, reason: 'free_pool_exhausted' }]);
    await ask('Which names are strongest today?');
    expect(await screen.findByText('Free answers are used up for today')).toBeTruthy();
    expect(screen.getByText('Use my own AI key').closest('a')?.getAttribute('href')).toBe('/account/ai');
    expect(screen.getByText("Today's scan").closest('a')?.getAttribute('href')).toBe('/radar');
    expect(screen.getByText('Back at 11am')).toBeTruthy();
    expect(screen.queryByLabelText('Message to Lyra')).toBeNull();
    expect(document.querySelectorAll('[class*="brand-gradient"]')).toHaveLength(1);
  });
});

describe('a confirm card', () => {
  it('can be set aside with Not now, and Send takes the gradient back', async () => {
    boot([{ ok: true, text: 'I can add ADBE to your watchlist.', action: { type: 'add_watchlist', symbol: 'ADBE' } }]);
    await ask('Add ADBE to my watchlist');
    await screen.findByText('I can add ADBE to your watchlist.');
    expect(screen.getByText('Lyra never acts on its own.')).toBeTruthy();
    fireEvent.click(screen.getByText('Not now'));
    expect(screen.queryByText('Confirm', { selector: 'button' })).toBeNull();
    expect([...document.querySelectorAll('[class*="brand-gradient"]')]).toEqual([screen.getByLabelText('Send')]);
  });
});
