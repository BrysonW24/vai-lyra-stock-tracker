// @vitest-environment jsdom
/** What Ask shows when a question cannot be sent, or no answer comes back. No model is called: every reply is written here. */
import { cleanup, createEvent, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ChatWidget } from '@/components/chat/ChatWidget';
import { MOST_BYTES, askBody } from '@/components/chat/ask-request';

vi.mock('@/lib/supabase/client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/supabase/client')>()),
  isSupabaseConfigured: () => true,
}));
vi.mock('next/navigation', () => ({ usePathname: () => '/' }));

type Reply = Record<string, unknown> | ((signal: AbortSignal) => Promise<Response>);
const scrolls: ScrollToOptions[] = [];

beforeEach(() => {
  scrolls.length = 0;
  Element.prototype.scrollTo = ((options: ScrollToOptions) => { scrolls.push(options); }) as typeof Element.prototype.scrollTo;
  Object.defineProperty(window, 'localStorage', { configurable: true, value: { getItem: () => null, setItem: () => {}, removeItem: () => {} } });
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

/** Answers each question with the next reply in the list, and keeps what was sent. */
function boot(replies: Reply[]) {
  const sent: string[] = [];
  vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
    if (url === '/api/ai/status') return Response.json({ freeAvailable: true, authenticated: true });
    sent.push(String(init?.body));
    const reply = replies.shift() ?? { ok: true, text: 'Noted.' };
    return typeof reply === 'function' ? reply(init!.signal!) : Response.json(reply);
  }));
  return sent;
}

/** The reader's settings a page can ask for: which of these is on. */
const settings = (...on: string[]) => vi.stubGlobal('matchMedia', (query: string) => ({ matches: on.some((part) => query.includes(part)), addEventListener: () => {}, removeEventListener: () => {} }));

const box = () => screen.getByLabelText<HTMLTextAreaElement>('Message to Lyra');
const type = (words: string) => {
  fireEvent.change(box(), { target: { value: words } });
  fireEvent.keyDown(box(), { key: 'Enter' });
};
const open = async () => {
  render(<ChatWidget open onClose={() => {}} />);
  await screen.findByPlaceholderText('Ask a question');
};
const turnsOf = (body: string) => (JSON.parse(body) as { messages: { role: string; content: string }[] }).messages;

describe('an answer that never comes', () => {
  it('is given up on, says it took too long, and Try again asks once more', async () => {
    const clock = new AbortController();
    const sent = boot([(signal) => new Promise((_, reject) => signal.addEventListener('abort', () => reject(signal.reason)))]);
    await open();
    vi.spyOn(AbortSignal, 'timeout').mockReturnValue(clock.signal);
    type('Which names are strongest?');
    await waitFor(() => expect(sent).toHaveLength(1));
    clock.abort(new DOMException('took too long', 'TimeoutError'));
    expect(await screen.findByText('The answer took too long to arrive.')).toBeTruthy();
    expect(screen.getByText('Which names are strongest?')).toBeTruthy();
    fireEvent.click(screen.getByText('Try again', { selector: 'button' }));
    expect(await screen.findByText('Noted.')).toBeTruthy();
    expect(sent).toHaveLength(2);
  });

  it('opens the sheet even when finding out who answers never finishes', async () => {
    const clock = new AbortController();
    vi.spyOn(AbortSignal, 'timeout').mockReturnValue(clock.signal);
    vi.stubGlobal('fetch', vi.fn((_: string, init?: RequestInit) => new Promise((__, reject) => init!.signal!.addEventListener('abort', () => reject(init!.signal!.reason)))));
    render(<ChatWidget open onClose={() => {}} />);
    expect(screen.queryByLabelText('Message to Lyra')).toBeNull();
    clock.abort(new DOMException('took too long', 'TimeoutError'));
    expect(await screen.findByLabelText('Message to Lyra')).toBeTruthy();
  });

  it('says the device is offline when the connection has gone', async () => {
    boot([() => Promise.reject(new TypeError('Failed to fetch'))]);
    await open();
    vi.spyOn(window.navigator, 'onLine', 'get').mockReturnValue(false);
    type('Which names are strongest?');
    expect(await screen.findByText('This device is offline.')).toBeTruthy();
    expect(screen.queryByText('Lyra could not answer just now.')).toBeNull();
    // No page would open either.
    expect(screen.queryByText('Still open')).toBeNull();
    expect(screen.getByText('Your question is kept.')).toBeTruthy();
  });

  it('says to wait when too many questions were sent', async () => {
    boot([{ ok: false, reason: 'rate_limited' }]);
    await open();
    type('Which names are strongest?');
    expect(await screen.findByText('Wait a minute, then try again.')).toBeTruthy();
  });
});

describe('a conversation too big to send', () => {
  it('goes on working: the oldest questions stay on screen and are not sent', async () => {
    const long = 'A long answer. '.repeat(900);
    const sent = boot([{ ok: true, text: long }, { ok: true, text: long }, { ok: true, text: long }, { ok: true, text: 'Still here.' }]);
    await open();
    for (const [i, question] of ['First question', 'Second question', 'Third question', 'Fourth question'].entries()) {
      type(question);
      await waitFor(() => expect(sent).toHaveLength(i + 1));
      await waitFor(() => expect(screen.queryByText("Reading today's scan")).toBeNull());
    }
    expect(screen.getByText('Still here.')).toBeTruthy();
    expect(screen.getByText('First question')).toBeTruthy();
    for (const body of sent) expect(new TextEncoder().encode(body).length).toBeLessThanOrEqual(32_768);
    const last = turnsOf(sent[3]!);
    expect(last[0]!.role).toBe('user');
    expect(last.some((turn) => turn.content === 'First question')).toBe(false);
    expect(last.at(-1)!.content).toBe('Fourth question');
  });

  it('counts letters that take more than one byte, and sends a short conversation whole', () => {
    const write = (kept: { role: string; content: string }[]) => JSON.stringify(kept);
    const short = [{ role: 'user', content: 'One' }, { role: 'assistant', content: 'Two' }, { role: 'user', content: 'Three' }];
    expect(askBody(short, write)).toBe(write(short));
    expect(askBody([{ role: 'user', content: '株'.repeat(MOST_BYTES / 2) }], write)).toBeNull();
  });

  it('does not send one question that is too long, and gives it back to be changed', async () => {
    const sent = boot([]);
    await open();
    const words = 'why '.repeat(9_000).trim();
    type(words);
    expect(await screen.findByText('Your question is too long to send.')).toBeTruthy();
    expect(sent).toHaveLength(0);
    expect(screen.queryByText('Try again', { selector: 'button' })).toBeNull();
    fireEvent.click(screen.getByText('Change my question', { selector: 'button' }));
    expect(box().value).toBe(words);
    type('Why?');
    expect(await screen.findByText('Noted.')).toBeTruthy();
    expect(turnsOf(sent[0]!)).toEqual([{ role: 'user', content: 'Why?' }]);
  });
});

describe('the box and the conversation', () => {
  it.each([
    ['a first question, with a mouse', ['pointer: fine'], []],
    ['a first question, on a touch screen', [], []],
    ['a later question, with a mouse', ['pointer: fine'], ['Which names are strongest?']],
    ['a later question, on a touch screen', [], ['Which names are strongest?']],
  ])('puts the reader in the box to change %s', async (_, on, before) => {
    settings(...on);
    boot([]);
    await open();
    for (const question of before) {
      type(question);
      await screen.findByText('Noted.');
    }
    const words = 'why '.repeat(9_000).trim();
    type(words);
    const change = await screen.findByText('Change my question', { selector: 'button' });
    change.focus();
    fireEvent.click(change);
    expect(document.activeElement).toBe(box());
    expect(box().value).toBe(words);
    expect(screen.queryAllByText('Noted.')).toHaveLength(before.length);
  });

  it('sends one question for two quick presses of Enter', async () => {
    const sent = boot([]);
    await open();
    fireEvent.change(box(), { target: { value: 'Which names are strongest?' } });
    fireEvent.keyDown(box(), { key: 'Enter' });
    fireEvent.keyDown(box(), { key: 'Enter' });
    await screen.findByText('Noted.');
    expect(sent).toHaveLength(1);
  });

  it('does not send while Enter is choosing a word on the keyboard', async () => {
    const sent = boot([]);
    await open();
    fireEvent.change(box(), { target: { value: 'かぶ' } });
    const enter = createEvent.keyDown(box(), { key: 'Enter' });
    Object.defineProperty(enter, 'isComposing', { value: true });
    fireEvent(box(), enter);
    expect(box().value).toBe('かぶ');
    expect(sent).toHaveLength(0);
  });

  it.each([
    ['a mouse, in the new box', ['pointer: fine'], () => box()],
    ['a touch screen, in the conversation, so no keyboard opens over the answer', [], () => screen.getByRole('log')],
  ])('keeps the place inside Ask after the first question: with %s', async (_, on, place) => {
    settings(...on);
    boot([]);
    await open();
    box().focus();
    type('Which names are strongest?');
    await screen.findByText('Noted.');
    expect(document.activeElement).toBe(place());
  });

  it('moves to the newest answer without asking to slide, so the reader\'s motion setting decides', async () => {
    boot([]);
    await open();
    type('Which names are strongest?');
    await screen.findByText('Noted.');
    expect(scrolls.length).toBeGreaterThan(0);
    expect(scrolls.every((asked) => asked.behavior === undefined)).toBe(true);
  });
});
