// @vitest-environment jsdom
/** A trade logged in the chat stays on screen and is left out of what a later question sends. */
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ChatWidget } from '@/components/chat/ChatWidget';

const posted: { messages: { content: string }[] }[] = [];

beforeEach(() => {
  posted.length = 0;
  const kept = new Map<string, string>();
  Object.defineProperty(window, 'localStorage', {
    configurable: true,
    value: {
      getItem: (key: string) => kept.get(key) ?? null,
      setItem: (key: string, value: string) => void kept.set(key, value),
      removeItem: (key: string) => void kept.delete(key),
    },
  });
  Element.prototype.scrollTo = () => {};
  vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
    if (url === '/api/ai/status') return Response.json({ freeAvailable: true, authenticated: false });
    const body = JSON.parse(String(init?.body));
    posted.push(body);
    return Response.json({ ok: true, text: `Reply ${posted.length}.` });
  }));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

async function say(text: string, reply: string) {
  const box = screen.getByPlaceholderText(/Ask about your book/);
  fireEvent.change(box, { target: { value: text } });
  fireEvent.keyDown(box, { key: 'Enter' });
  await screen.findByText(reply);
}

async function converse() {
  render(<ChatWidget open onClose={() => {}} />);
  await screen.findByText('Include my book');
  await say('I bought $731 of ZZZQ', 'Reply 1.');
  await say('What is the market doing?', 'Reply 2.');
  return posted[1].messages.map((m) => m.content);
}

describe('ChatWidget trade turns', () => {
  it('lets a reader ask for figures with no model configured and keeps the book withheld', async () => {
    vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
      if (url === '/api/ai/status') return Response.json({ freeAvailable: false, authenticated: false });
      posted.push(JSON.parse(String(init?.body)));
      return Response.json({ ok: true, text: 'One name on the scan.', figuresOnly: true });
    }));
    render(<ChatWidget open onClose={() => {}} />);
    await screen.findByText('Lyra can answer with figures from the scan.');
    await say('What is on the scan?', 'One name on the scan.');
    expect(posted).toHaveLength(1);
    expect(posted[0]).toMatchObject({ soloContext: { withheld: true, holdings: [], watchlist: [] } });
    expect(screen.getByText(/Figures only/)).toBeTruthy();
  });

  it('sends a later question without the trade while the book is withheld', async () => {
    expect(await converse()).toEqual(['What is the market doing?']);
    await waitFor(() => expect(screen.getByText('I bought $731 of ZZZQ')).toBeTruthy());
    expect(screen.getByText('Reply 1.')).toBeTruthy();
  });

  it('sends the whole conversation once the reader includes their book', async () => {
    window.localStorage.setItem('lyra.ai.free-share-book', '1');
    expect(await converse()).toEqual(['I bought $731 of ZZZQ', 'Reply 1.', 'What is the market doing?']);
  });
});
