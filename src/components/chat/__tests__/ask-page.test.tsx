// @vitest-environment jsdom
/** Ask as a page: where it was opened from, a chat that survives leaving it, and who may see that chat. */
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { MouseEvent, ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AskTab } from '@/components/AskTab';
import { AskPage } from '@/components/chat/AskPage';
import { forgetPage, rememberPage } from '@/components/chat/ask-from';
import { ChatWidget } from '@/components/chat/ChatWidget';
import { forgetCardChats } from '@/components/chat/card-answers';
import { forgetChat, keptChat } from '@/components/chat/kept-chat';
import { smallCompanies } from '@/lib/ai/small-company-risk';
import { OPEN_LAUNCHER_EVENT } from '@/lib/launcher-events';
import { installMemoryStorage } from '../../../../tests/setup/memory-storage';

const nav = vi.hoisted(() => ({ path: '/ask' }));
vi.mock('@/lib/supabase/client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/supabase/client')>()),
  isSupabaseConfigured: () => true,
}));
vi.mock('next/navigation', () => ({ usePathname: () => nav.path, useRouter: () => ({ push() {}, back() {} }) }));
vi.mock('@/lib/timezone', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/timezone')>()),
  deviceTimezone: () => 'Australia/Sydney',
}));
vi.mock('next/link', () => ({
  default: ({ href, children, onClick, prefetch: _prefetch, ...rest }: { href: string; children: ReactNode; onClick?: (event: MouseEvent) => void; prefetch?: boolean }) => (
    <a href={href} {...rest} onClick={(event) => { event.preventDefault(); onClick?.(event); }}>
      {children}
    </a>
  ),
}));

type Sent = { screen?: string; messages: { content: string }[] };
const sent: Sent[] = [];
let answer: (text: string) => void = () => {};
let status: () => Promise<Response>;
const signedIn = (authenticated: boolean) => async () => Response.json({ freeAvailable: true, authenticated });

beforeEach(() => {
  installMemoryStorage();
  forgetCardChats();
  forgetChat();
  rememberPage('/');
  sent.length = 0;
  nav.path = '/ask';
  status = signedIn(true);
  Element.prototype.scrollTo = () => {};
  vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
    if (url === '/api/ai/status') return status();
    sent.push(JSON.parse(String(init?.body)) as Sent);
    return new Promise<Response>((done) => {
      answer = (text) => done(Response.json({ ok: true, text }));
    });
  }));
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const box = () => screen.getByRole('textbox', { name: 'Message to Lyra' });
const type = (question: string) => {
  fireEvent.change(box(), { target: { value: question } });
  fireEvent.keyDown(box(), { key: 'Enter' });
};
const starters = () => screen.findByRole('button', { name: /calendar/i });
/** Asks on the page and waits for the answer to be drawn. */
async function chatted(question: string, text: string) {
  const view = render(<AskPage />);
  await starters();
  type(question);
  await waitFor(() => expect(sent.length).toBeGreaterThan(0));
  await act(async () => answer(text));
  await screen.findByText(text);
  return view;
}

describe('opening it', () => {
  it('is a page with its name as the heading, not a panel over one', async () => {
    render(<AskPage />);
    await starters();
    expect(screen.getByRole('heading', { level: 1, name: 'Ask Lyra' })).toBeTruthy();
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Close' })).toBeNull();
  });

  it('says which stock it came from, answers about it, and lets the reader take it out', async () => {
    rememberPage('/tickers/QZXW');
    render(<AskPage />);
    await starters();
    expect(screen.getByText('From QZXW')).toBeTruthy();
    type('Any news?');
    await waitFor(() => expect(sent).toHaveLength(1));
    expect(sent[0]!.screen).toBe('/tickers/QZXW');
    await act(async () => answer('None held.'));
    fireEvent.click(screen.getByRole('button', { name: 'Ask without QZXW' }));
    expect(screen.queryByText('From QZXW')).toBeNull();
    type('And the market?');
    await waitFor(() => expect(sent).toHaveLength(2));
    expect(sent[1]!.screen).toBeUndefined();
    cleanup();
    forgetChat();
    // Taken out, it stays out when the reader comes back.
    render(<AskPage />);
    await starters();
    expect(screen.queryByText('From QZXW')).toBeNull();
  });

  it('sends no page when it was opened by its address, and Home when it was opened from there', async () => {
    forgetPage();
    render(<AskPage />);
    await starters();
    type('What is RSI?');
    await waitFor(() => expect(sent).toHaveLength(1));
    expect(sent[0]!.screen).toBeUndefined();
    cleanup();
    forgetChat();
    rememberPage('/');
    render(<AskPage />);
    await starters();
    type('What can I do here?');
    await waitFor(() => expect(sent).toHaveLength(2));
    expect(sent[1]!.screen).toBe('/');
  });

  it('answers about the last page Ask was pressed on, not the first', async () => {
    rememberPage('/tickers/QZXW');
    rememberPage('/economy/inflation', true);
    render(<AskPage />);
    await starters();
    expect(screen.queryByText('From QZXW')).toBeNull();
    expect(box().getAttribute('placeholder')).toBe('Ask about this page');
    type('Is it falling?');
    await waitFor(() => expect(sent).toHaveLength(1));
    expect(sent[0]!.screen).toBe('/economy/inflation');
  });

  it('sends a question typed before it knew who is reading, once, as soon as it does', async () => {
    let known: () => void = () => {};
    status = () => new Promise((done) => { known = () => done(Response.json({ freeAvailable: true, authenticated: true })); });
    render(<AskPage />);
    type('What is RSI?');
    expect(sent).toHaveLength(0);
    await act(async () => known());
    await waitFor(() => expect(sent).toHaveLength(1));
    expect(sent[0]!.messages.map((m) => m.content)).toEqual(['What is RSI?']);
  });
});

describe('the questions to start from', () => {
  const offered = () => within(screen.getByText('Try one').nextElementSibling!.querySelector('ul')!).getAllByRole('button').map((row) => row.textContent);

  it('are five, asked as they are written, and never the watchlist to someone signed out', async () => {
    status = signedIn(false);
    render(<AskPage />);
    await starters();
    expect(offered()).toEqual(['What small companies stand out today?', 'What moved the market today?', 'What is on the calendar this week?', 'What is new on the radar today?', 'What does RSI mean?']);
    fireEvent.click(screen.getByRole('button', { name: 'What small companies stand out today?' }));
    await waitFor(() => expect(sent).toHaveLength(1));
    expect(sent[0]!.messages.map((m) => m.content)).toEqual(['What small companies stand out today?']);
  });

  it('do not change under the reader: with an own key too, none is named until Lyra knows who is reading', async () => {
    localStorage.setItem('lyra.account.ai', JSON.stringify({ mode: 'byo', provider: 'openai', apiKey: 'test-key', model: 'test-model' }));
    let known: () => void = () => {};
    status = () => new Promise((done) => { known = () => done(Response.json({ freeAvailable: true, authenticated: false })); });
    render(<AskPage />);
    await act(async () => {});
    expect(offered()).toEqual(['', '', '', '', '']);
    await act(async () => known());
    expect(offered()[4]).toBe('What does RSI mean?');
  });
});

describe('when the free answers are used up', () => {
  const spent = (more: object) => async () => Response.json({ freeAvailable: true, freeUsedUp: true, scanned: ['MSFT', 'NVDA'], ...more });

  it('is said before anything is typed, with the hour they come back, and the box still sends', async () => {
    status = spent({ authenticated: true, watches: true, watched: 'MSFT', holds: true });
    render(<AskPage />);
    expect(await screen.findByText(/^Free answers are used up until \d{1,2}(:\d\d)?\s?[ap]m$/i)).toBeTruthy();
    expect(screen.getByText('You can still ask for the figures on a stock, or on your holdings.')).toBeTruthy();
    expect(screen.getByText(/ is Sydney time\.$/)).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Use my own AI key' }).getAttribute('href')).toBe('/account/ai');
    expect(screen.queryByText('More questions')).toBeNull();
    expect(screen.queryByRole('button', { name: 'What moved the market today?' })).toBeNull();
    expect(box().getAttribute('placeholder')).toBe('Ask for figures');
    fireEvent.click(screen.getByRole('button', { name: 'How is MSFT doing?' }));
    await waitFor(() => expect(sent).toHaveLength(1));
  });

  it('never offers holdings to someone who holds none, or is not signed in', async () => {
    for (const reader of [{ authenticated: true, holds: false }, { authenticated: true }, { authenticated: false }]) {
      status = spent(reader);
      render(<AskPage />);
      expect(await screen.findByRole('button', { name: 'How is NVDA doing?' })).toBeTruthy();
      expect(screen.queryByRole('button', { name: 'How are my holdings doing?' })).toBeNull();
      expect(screen.getByText('You can still ask for the figures on a stock.')).toBeTruthy();
      cleanup();
    }
  });

  it('offers a name the scan has, never the small company whose page Ask was opened from', async () => {
    const small = smallCompanies()[0]!.symbol;
    for (const [path, offered] of [[`/small-caps/${small}`, 'MSFT'], ['/tickers/NVDA', 'NVDA']] as const) {
      rememberPage(path);
      status = spent({ authenticated: true, watched: 'MSFT', holds: false });
      render(<AskPage />);
      expect(await screen.findByRole('button', { name: `How is ${offered} doing?` })).toBeTruthy();
      expect(screen.queryByRole('button', { name: `How is ${small} doing?` })).toBeNull();
      cleanup();
    }
  });

  it('names no stock when Lyra could not read which ones the scan has', async () => {
    rememberPage('/tickers/NVDA');
    status = spent({ authenticated: true, scanned: undefined });
    render(<AskPage />);
    expect(await screen.findByText(/^Free answers are used up until/)).toBeTruthy();
    expect(screen.queryByText('Try one')).toBeNull();
    expect(screen.queryByRole('button', { name: /^How (is|are) / })).toBeNull();
  });

  it('is not said to a reader whose own key answers', async () => {
    localStorage.setItem('lyra.account.ai', JSON.stringify({ mode: 'byo', provider: 'openai', apiKey: 'test-key', model: 'test-model' }));
    status = spent({ authenticated: true });
    render(<AskPage />);
    await starters();
    expect(screen.queryByText(/Free answers are used up/)).toBeNull();
  });
});

describe('what goes with a question', () => {
  it.each([
    ['says the reader\'s own figures go, when they do', true, 1],
    ['does not say so to someone signed out', false, 0],
  ])('%s', async (_what, authenticated, lines) => {
    localStorage.setItem('lyra.account.ai', JSON.stringify({ mode: 'byo', provider: 'openai', apiKey: 'test-key', model: 'test-model' }));
    status = signedIn(authenticated);
    render(<AskPage />);
    // How Lyra works is in the fold for an own key only, so its key has been read.
    expect(await screen.findByText('How Lyra works')).toBeTruthy();
    await act(async () => {});
    expect(screen.queryAllByText(/^Your holdings, your watchlist .* go with your question\.$/)).toHaveLength(lines);
  });
});

describe('leaving it and coming back', () => {
  it('keeps the chat, and says since when', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-23T21:14:00Z') });
    const view = await chatted('What is RSI?', 'A measure of recent moves.');
    expect(screen.queryByText(/^Started/)).toBeNull();
    view.unmount();
    render(<AskPage />);
    expect(await screen.findByText('A measure of recent moves.')).toBeTruthy();
    expect(screen.getByText(/Started Thu 24 Dec, 8:14am\./)).toBeTruthy();
    expect(sent).toHaveLength(1);
  });

  it('marks Ask in the bar when the answer comes after the reader left, and shows it once', async () => {
    const view = render(<AskPage />);
    await starters();
    type('What is RSI?');
    await waitFor(() => expect(sent).toHaveLength(1));
    view.unmount();
    render(<AskTab place="bar" pathname="/portfolio" />);
    expect(screen.getByRole('link', { name: 'Ask Lyra' })).toBeTruthy();
    await act(async () => answer('A measure of recent moves.'));
    expect(await screen.findByRole('link', { name: 'Ask Lyra, answer ready' })).toBeTruthy();
    render(<AskPage />);
    expect(await screen.findAllByText('A measure of recent moves.')).toHaveLength(1);
    expect(screen.getByRole('link', { name: 'Ask Lyra' })).toBeTruthy();
  });

  it('draws an answer that lands after the reader is back, without asking again', async () => {
    const view = render(<AskPage />);
    await starters();
    type('What is RSI?');
    await waitFor(() => expect(sent).toHaveLength(1));
    view.unmount();
    render(<AskPage />);
    await screen.findByText('What is RSI?');
    await act(async () => answer('A measure of recent moves.'));
    expect(await screen.findAllByText('A measure of recent moves.')).toHaveLength(1);
    expect(sent).toHaveLength(1);
  });

  it('starts empty after New chat, and on a new day', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-24T02:00:00Z') });
    const view = await chatted('What is RSI?', 'A measure of recent moves.');
    view.unmount();
    vi.setSystemTime(new Date('2026-12-24T14:00:00Z'));
    render(<AskPage />);
    await starters();
    expect(screen.queryByText('A measure of recent moves.')).toBeNull();
    cleanup();
    await chatted('What is MACD?', 'Two averages compared.');
    fireEvent.click(screen.getByRole('button', { name: 'New chat' }));
    expect(screen.queryByText('Two averages compared.')).toBeNull();
    expect(keptChat()).toBeNull();
  });
});

describe('who may see a kept chat', () => {
  it.each([
    ['the reader signs out', () => forgetCardChats()],
    ['the reader starts a new chat', () => forgetChat()],
  ])('drops an answer still on its way when %s', async (_when, clear) => {
    const view = render(<AskPage />);
    await starters();
    type('How is my portfolio?');
    await waitFor(() => expect(sent).toHaveLength(1));
    view.unmount();
    clear();
    await act(async () => answer('You hold 12 shares of QZXW.'));
    render(<AskTab place="bar" pathname="/portfolio" />);
    expect(screen.getByRole('link', { name: 'Ask Lyra' })).toBeTruthy();
    render(<AskPage />);
    await starters();
    expect(screen.queryByText(/12 shares/)).toBeNull();
    expect(screen.queryByText('How is my portfolio?')).toBeNull();
  });

  it('sends nothing of a hidden chat, own key or not, and the new question once, alone', async () => {
    const view = await chatted('How is my portfolio?', 'You hold 12 shares of QZXW.');
    view.unmount();
    localStorage.setItem('lyra.account.ai', JSON.stringify({ mode: 'byo', provider: 'openai', apiKey: 'test-key', model: 'test-model' }));
    let known: () => void = () => {};
    status = () => new Promise((done) => { known = () => done(Response.json({ freeAvailable: true, authenticated: false })); });
    render(<AskPage />);
    type('What is RSI?');
    await act(async () => {});
    expect(sent).toHaveLength(1);
    await act(async () => known());
    await waitFor(() => expect(sent).toHaveLength(2));
    expect(sent[1]!.messages.map((m) => m.content)).toEqual(['What is RSI?']);
    await act(async () => answer('A measure of recent moves.'));
    expect(await screen.findByText('A measure of recent moves.')).toBeTruthy();
    expect(screen.queryByText(/12 shares/)).toBeNull();
    expect(sent).toHaveLength(2);
  });

  it('never gives one account an answer the last one asked for', async () => {
    const view = render(<AskPage />);
    await starters();
    type('How is my portfolio?');
    await waitFor(() => expect(sent).toHaveLength(1));
    const forTheFirst = answer;
    view.unmount();
    forgetCardChats(); // Signing in as someone else.
    render(<AskPage />);
    await starters();
    type('What is RSI?');
    await waitFor(() => expect(sent).toHaveLength(2));
    await act(async () => forTheFirst('You hold 12 shares of QZXW.'));
    await act(async () => answer('A measure of recent moves.'));
    expect(await screen.findByText('A measure of recent moves.')).toBeTruthy();
    expect(screen.queryByText(/12 shares/)).toBeNull();
  });

  it('never draws an answer about a portfolio once the sign-in has run out, not even while it checks', async () => {
    const view = await chatted('How is my portfolio?', 'You hold 12 shares of QZXW.');
    view.unmount();
    const seen: string[] = [];
    let known: () => void = () => {};
    status = () => new Promise((done) => { known = () => done(Response.json({ freeAvailable: true, authenticated: false })); });
    const watch = new MutationObserver(() => seen.push(document.body.textContent ?? ''));
    watch.observe(document.body, { childList: true, subtree: true, characterData: true });
    render(<AskPage />);
    seen.push(document.body.textContent ?? '');
    await act(async () => known());
    await starters();
    watch.disconnect();
    expect(seen.join()).not.toMatch(/QZXW|my portfolio\?/);
    expect(keptChat()).toBeNull();
  });
});

describe('the panel on a laptop', () => {
  it('goes with the reader when it is opened as a page, and its follow-up is sent without the earlier chat', async () => {
    const first = await chatted('What is RSI?', 'A measure of recent moves.');
    first.unmount();
    nav.path = '/tickers/QZXW';
    const panel = render(<ChatWidget open onClose={() => {}} />);
    await starters();
    type('Any news?');
    await waitFor(() => expect(sent).toHaveLength(2));
    await act(async () => answer('None held.'));
    await screen.findByText('None held.');
    fireEvent.click(screen.getByRole('link', { name: 'Open as a page' }));
    panel.unmount();
    nav.path = '/ask';
    render(<AskPage />);
    expect(await screen.findByText('A measure of recent moves.')).toBeTruthy();
    expect(screen.getByText('None held.')).toBeTruthy();
    expect(screen.getByText('From QZXW')).toBeTruthy();
    type('Since when?');
    await waitFor(() => expect(sent).toHaveLength(3));
    expect(sent[2]!.messages.map((m) => m.content)).toEqual(['Any news?', 'None held.', 'Since when?']);
  });

  it('keeps the place of an answer still on its way when a panel chat joins, and draws it there', async () => {
    const first = render(<AskPage />);
    await starters();
    type('What is RSI?');
    await waitFor(() => expect(sent).toHaveLength(1));
    const forTheFirst = answer;
    first.unmount();
    nav.path = '/tickers/QZXW';
    const panel = render(<ChatWidget open onClose={() => {}} />);
    await starters();
    type('Any news?');
    await waitFor(() => expect(sent).toHaveLength(2));
    await act(async () => answer('None held.'));
    await screen.findByText('None held.');
    fireEvent.click(screen.getByRole('link', { name: 'Open as a page' }));
    panel.unmount();
    nav.path = '/ask';
    render(<AskPage />);
    expect(await screen.findByText('Lyra is still answering this one.')).toBeTruthy();
    await act(async () => forTheFirst('A measure of recent moves.'));
    const landed = await screen.findByText('A measure of recent moves.');
    expect(screen.queryByText('Lyra is still answering this one.')).toBeNull();
    expect(landed.compareDocumentPosition(screen.getByText('Any news?')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('opens from the menu beside the page, and from a phone as the page', () => {
    const opened = vi.fn();
    window.addEventListener(OPEN_LAUNCHER_EVENT, opened);
    render(<AskTab place="menu" pathname="/tickers/QZXW" />);
    fireEvent.click(screen.getByRole('button', { name: 'Ask Lyra' }));
    expect(opened).toHaveBeenCalledTimes(1);
    cleanup();
    render(<AskTab place="bar" pathname="/tickers/QZXW" />);
    render(<AskTab place="bar" pathname="/ask" />);
    expect(screen.getAllByRole('link', { name: 'Ask Lyra' }).map((link) => link.getAttribute('aria-current'))).toEqual([null, 'page']);
    cleanup();
    render(<AskTab place="bar" pathname="/tickers/QZXW" />);
    // The address never carries the stock: it can be one the reader holds.
    expect(screen.getByRole('link', { name: 'Ask Lyra' }).getAttribute('href')).toBe('/ask');
    fireEvent.click(screen.getByRole('link', { name: 'Ask Lyra' }));
    expect(opened).toHaveBeenCalledTimes(1);
    window.removeEventListener(OPEN_LAUNCHER_EVENT, opened);
  });
});

describe('with a phone\'s keyboard up', () => {
  it('leaves the box alone at the foot, brings the end of the answer above it, and puts the rest back after', async () => {
    const view = Object.assign(new EventTarget(), { height: window.innerHeight, offsetTop: 0, scale: 1 });
    vi.stubGlobal('visualViewport', view);
    await chatted('How is NVDA?', 'NVDA scores 61.');
    const fold = screen.getByText('How it works').closest('details')!;
    expect(fold.hidden).toBe(false);
    const at = (element: Element, top: number, bottom: number) => { element.getBoundingClientRect = () => ({ top, bottom }) as DOMRect; };
    let end = 400;
    const place = () => at(document.querySelector('[data-answer]')!, end - 300, end);
    const moved = vi.fn((_x: number, by: number) => { end -= by; place(); });
    vi.stubGlobal('scrollBy', moved);
    const cover = async (px: number, top: number) => {
      at(fold.parentElement!, top, top + 68);
      await act(async () => {
        view.height = window.innerHeight - px;
        view.dispatchEvent(new Event('resize'));
        await new Promise((done) => requestAnimationFrame(done));
      });
    };
    place();
    act(() => box().focus());
    await cover(200, 300);
    expect(fold.hidden).toBe(true);
    expect(moved.mock.calls).toEqual([[0, 108]]);
    // It opens in two steps, then is a little smaller: only growing brings the answer up again.
    await cover(300, 200);
    expect(moved.mock.calls).toEqual([[0, 108], [0, 100]]);
    end = 500;
    place();
    await cover(280, 220);
    expect(moved).toHaveBeenCalledTimes(2);
    await cover(0, 500);
    // Safari opens it with its view slid down, then slides back as the reader scrolls up: the keyboard has not grown.
    end = 400;
    place();
    view.offsetTop = 200;
    await cover(300, 300);
    expect(fold.hidden).toBe(true);
    expect(moved).toHaveBeenCalledTimes(3);
    end = 700;
    place();
    // Slid as far as the keyboard is tall, nothing of the page is covered, and the keyboard is still open.
    for (const slid of [300, 0]) {
      view.offsetTop = slid;
      await cover(300, 200);
      expect(fold.hidden).toBe(true);
      expect(moved).toHaveBeenCalledTimes(3);
    }
    await cover(0, 500);
    expect(fold.hidden).toBe(false);
    expect(moved).toHaveBeenCalledTimes(3);
  });
});
