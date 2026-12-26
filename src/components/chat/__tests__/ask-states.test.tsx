// @vitest-environment jsdom
/** Ask's states as the render draws them: a failed answer, the daily limit, the confirm card and what becomes of it. */
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import type { MouseEvent, ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ChatWidget } from '@/components/chat/ChatWidget';

const hoisted = vi.hoisted(() => ({ accounts: true, path: '/' }));
vi.mock('@/lib/supabase/client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/supabase/client')>()),
  isSupabaseConfigured: () => hoisted.accounts,
}));
vi.mock('next/navigation', () => ({ usePathname: () => hoisted.path }));
// The reader's clock is Sydney's in every case here, so no case depends on the machine's zone.
vi.mock('@/lib/timezone', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/timezone')>()),
  deviceTimezone: () => 'Australia/Sydney',
}));
// A plain link that goes nowhere: these cases are about Ask, not about the router.
vi.mock('next/link', () => ({
  default: ({ href, children, className }: { href: string; children: ReactNode; className?: string }) => (
    <a href={href} className={className} onClick={(event: MouseEvent) => event.preventDefault()}>
      {children}
    </a>
  ),
}));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.useRealTimers();
  hoisted.accounts = true;
  hoisted.path = '/';
});

/** The gradient controls: buttons and links only, since the reader's own question is drawn in the gradient too. */
const gradientControls = () => [...document.querySelectorAll('button[class*="brand-gradient"], a[class*="brand-gradient"]')];

/** Answers each question with the next reply in the list; a save to the watchlist answers with `saveReply`. */
function boot(
  replies: Array<Record<string, unknown>>,
  { authenticated = true, saveReply = { ok: true, data: { id: 'w1' } } as Record<string, unknown>, store = {} as Record<string, string> } = {},
) {
  const asked: string[][] = [];
  Element.prototype.scrollTo = () => {};
  Object.defineProperty(window, 'localStorage', { configurable: true, value: { getItem: (key: string) => store[key] ?? null, setItem: () => {}, removeItem: () => {} } });
  vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
    if (url === '/api/ai/status') return Response.json({ freeAvailable: true, authenticated });
    if (url === '/api/watchlist') return Response.json(init?.method === 'DELETE' ? { ok: true } : saveReply);
    const body = JSON.parse(String(init?.body ?? '{}')) as { messages: { content: string }[] };
    asked.push(body.messages.map((m) => m.content));
    return Response.json(replies.shift() ?? { ok: true, text: 'Noted.' });
  }));
  return asked;
}

async function ask(question: string, onClose = () => {}) {
  const view = render(<ChatWidget open onClose={onClose} />);
  const box = await screen.findByPlaceholderText('Ask a question');
  fireEvent.change(box, { target: { value: question } });
  fireEvent.keyDown(box, { key: 'Enter' });
  return view;
}

const WATCH_OFFER = { ok: true, text: 'I can add ADBE to your watchlist.', action: { type: 'add_watchlist', symbol: 'ADBE' } };

describe('when an answer fails', () => {
  it('shows the confirmed scan rows and lets the reader ask the suggested follow-up', async () => {
    const questions = boot([{ ok: true, text: 'A score from the scan.', rows: [{ symbol: 'ADBE', company: 'Adobe', score: 72 }], suggestions: ['How is that scored?'] }]);
    await ask('What was the score?');
    expect(await screen.findByText('Adobe')).toBeTruthy();
    expect(screen.getByText('ADBE')).toBeTruthy();
    expect(screen.getByText('72')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'How is that scored?' }));
    expect(await screen.findByText('Noted.')).toBeTruthy();
    expect(questions[1].at(-1)).toBe('How is that scored?');
  });

  it('keeps the question, says so, and Try again asks it once more without a second copy', async () => {
    const asked = boot([{ ok: false, reason: 'provider_unavailable' }, { ok: true, text: 'Three names lead.' }]);
    await ask('Which names are strongest today?');
    expect(await screen.findByText('Lyra could not answer just now.')).toBeTruthy();
    expect(screen.getByText('Your question is kept.')).toBeTruthy();
    expect(screen.getByText('The day, already written').closest('a')!.getAttribute('href')).toBe('/updates');
    expect(screen.getAllByText('Which names are strongest today?')).toHaveLength(1);
    const again = screen.getByText('Try again', { selector: 'button' });
    expect(again.className).toContain('w-full');
    fireEvent.click(again);
    expect(await screen.findByText('Three names lead.')).toBeTruthy();
    expect(asked[1]).toEqual(['Which names are strongest today?']);
    expect(screen.getAllByText('Which names are strongest today?')).toHaveLength(1);
  });

  it('leads with the reader having used their own free answers, and says what they can do', async () => {
    const asked = boot([{ ok: false, reason: 'free_limit' }, { ok: true, text: 'Three names lead.' }]);
    await ask('Which names are strongest today?');
    expect(await screen.findByText('You have used your free answers for now')).toBeTruthy();
    expect(screen.queryByText('Lyra could not answer just now.')).toBeNull();
    // It may be the day's share that is used, so it never promises more each minute.
    expect(screen.queryByText(/each minute/)).toBeNull();
    expect(screen.getByText(/^If today's share is used up, it starts again at /)).toBeTruthy();
    expect(screen.getByText('Use my own AI key').closest('a')!.getAttribute('href')).toBe('/account/ai');
    expect(screen.getByText("Today's scan").closest('a')!.getAttribute('href')).toBe('/radar');
    expect(screen.getByText('The day, already written').closest('a')!.getAttribute('href')).toBe('/updates');
    fireEvent.click(screen.getByText('Try again', { selector: 'button' }));
    expect(await screen.findByText('Three names lead.')).toBeTruthy();
    expect(asked[1]).toEqual(['Which names are strongest today?']);
  });

  it('offers the reader their own AI key under an answer no model wrote, and not under one a model did', async () => {
    boot([{ ok: true, text: 'NVDA scores 61.', figuresOnly: true }, { ok: true, text: 'Three names lead.' }]);
    await ask('How is NVDA doing?');
    await screen.findByText('NVDA scores 61.');
    expect(await screen.findByText('Use my own AI key')).toBeTruthy();
    const box = screen.getByLabelText<HTMLTextAreaElement>('Message to Lyra');
    fireEvent.change(box, { target: { value: 'And the rest?' } });
    fireEvent.keyDown(box, { key: 'Enter' });
    await screen.findByText('Three names lead.');
    expect(screen.queryByText('Use my own AI key')).toBeNull();
  });

  it('keeps a question typed meanwhile when Try again is pressed', async () => {
    boot([{ ok: false, reason: 'provider_unavailable' }, { ok: true, text: 'Three names lead.' }]);
    await ask('Which names are strongest today?');
    await screen.findByText('Lyra could not answer just now.');
    const box = screen.getByLabelText<HTMLTextAreaElement>('Message to Lyra');
    fireEvent.change(box, { target: { value: 'And NVDA?' } });
    fireEvent.click(screen.getByText('Try again', { selector: 'button' }));
    await screen.findByText('Three names lead.');
    expect(box.value).toBe('And NVDA?');
  });

  it('still says what went wrong when it is the reader\'s own key', async () => {
    boot([{ ok: false, reason: 'invalid_key' }]);
    await ask('Which names are strongest today?');
    expect(await screen.findByText(/That key was rejected/)).toBeTruthy();
  });
});

describe('when the shared daily allowance is spent', () => {
  it('says when it comes back on the reader\'s own clock, keeps the box dimmed, and pushes no key', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-15T05:00:00Z'));
    boot([{ ok: false, reason: 'budget' }]);
    await ask('Which names are strongest today?');
    expect(await screen.findByText('Free answers are used up for today')).toBeTruthy();
    expect(screen.getByText('They come back at 11am Sydney time.')).toBeTruthy();
    expect(screen.getByText('The allowance is shared by everyone using Lyra.')).toBeTruthy();
    const key = screen.getByText('Use my own AI key').closest('a')!;
    expect(key.getAttribute('href')).toBe('/account/ai');
    expect(key.className).not.toContain('brand-gradient');
    expect(screen.getByText("Today's scan").closest('a')?.getAttribute('href')).toBe('/radar');
    const box = screen.getByLabelText<HTMLTextAreaElement>('Message to Lyra');
    expect(box.disabled).toBe(true);
    expect(box.placeholder).toBe('Back at 11am');
    expect(screen.getByLabelText<HTMLButtonElement>('Send').disabled).toBe(true);
    expect(gradientControls()).toEqual([screen.getByLabelText('Send')]);
  });
});

describe('a confirm card', () => {
  it('sits under the answer with Confirm as the only gradient and the promise under the buttons, and Not now sets it aside', async () => {
    boot([WATCH_OFFER]);
    await ask('Add ADBE to my watchlist');
    const answer = await screen.findByText('I can add ADBE to your watchlist.');
    expect(screen.getByText('Add ADBE to my watchlist').className).toContain('brand-gradient');
    const confirm = screen.getByText('Confirm', { selector: 'button' });
    expect(gradientControls()).toEqual([confirm]);
    expect(screen.getByText('Add to watchlist')).toBeTruthy();
    expect(answer.closest('[class*="terminal-panel"]')?.contains(confirm)).toBe(false);
    expect(confirm.compareDocumentPosition(screen.getByText('Lyra never acts on its own.')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    fireEvent.click(screen.getByText('Not now'));
    expect(screen.queryByText('Confirm', { selector: 'button' })).toBeNull();
    expect(gradientControls()).toEqual([screen.getByLabelText('Send')]);
  });

  it('asks for the figures it needs, says which is missing, and keeps Confirm dim until they are valid', async () => {
    boot([{ ok: true, text: 'I can add MSFT to your portfolio.', action: { type: 'add_portfolio', symbol: 'MSFT' } }]);
    await ask('Put MSFT in my portfolio');
    await screen.findByText('I can add MSFT to your portfolio.');
    expect(screen.getByText('Add to portfolio')).toBeTruthy();
    const confirm = screen.getByText<HTMLButtonElement>('Confirm', { selector: 'button' });
    expect(confirm.disabled).toBe(true);
    fireEvent.change(screen.getByLabelText('Quantity'), { target: { value: '10' } });
    expect(screen.getByText('Enter the price you paid.', { selector: '[role="alert"]' })).toBeTruthy();
    expect(confirm.disabled).toBe(true);
    fireEvent.change(screen.getByLabelText('Buy price'), { target: { value: '410' } });
    expect(screen.queryByText('Enter the price you paid.')).toBeNull();
    expect(confirm.disabled).toBe(false);
  });

  it('names a trade as bought, with Shares and Price per share', async () => {
    boot([{ ok: true, text: 'I can log that trade.', action: { type: 'log_trade', symbol: 'NVDA', side: 'buy', notional: 2404 } }]);
    await ask('Log that I bought NVDA');
    await screen.findByText('I can log that trade.');
    expect(screen.getByText('Log a trade · bought')).toBeTruthy();
    expect(screen.getByLabelText('Shares')).toBeTruthy();
    expect(screen.getByLabelText('Price per share')).toBeTruthy();
  });

  it('gives way to a notice when the save fails, and Send takes the gradient back', async () => {
    boot([WATCH_OFFER], { saveReply: { ok: false } });
    await ask('Add ADBE to my watchlist');
    await screen.findByText('I can add ADBE to your watchlist.');
    fireEvent.click(screen.getByText('Confirm', { selector: 'button' }));
    expect(await screen.findByText('Could not add ADBE.')).toBeTruthy();
    expect(screen.getByText('Nothing changed.')).toBeTruthy();
    expect(screen.getByText('Try again.')).toBeTruthy();
    expect(screen.queryByText('Confirm', { selector: 'button' })).toBeNull();
    expect(screen.getByText('Try again', { selector: 'button' }).className).toContain('w-full');
    expect(gradientControls()).toEqual([screen.getByLabelText('Send')]);
  });

  it('says what is now true on one line with Undo, and what is true again once undone', async () => {
    boot([WATCH_OFFER]);
    await ask('Add ADBE to my watchlist');
    await screen.findByText('I can add ADBE to your watchlist.');
    fireEvent.click(screen.getByText('Confirm', { selector: 'button' }));
    expect(await screen.findByText('ADBE is on your watchlist.')).toBeTruthy();
    fireEvent.click(screen.getByText('Undo', { selector: 'button' }));
    expect(await screen.findByText('Undone. ADBE is off your watchlist.')).toBeTruthy();
    expect(screen.queryByText('Undo', { selector: 'button' })).toBeNull();
  });
});

describe('an answer', () => {
  it('gives each name once: the words, its row, then the rest and the 30-day line under them', async () => {
    const said = 'The strongest setups today are:\n- ADBE with a score of 95';
    const asked = boot([{ ok: true, text: 'The strongest setups today are:', said, rows: [{ symbol: 'ADBE', company: 'Adobe', score: 95 }], note: ['Then NVDA 41.'], chart: { symbol: 'ADBE', scores: [62, 80, 95], lastDay: '2026-12-18' } }]);
    await ask('Which names are strongest today?');
    const words = await screen.findByText('The strongest setups today are:');
    const card = words.closest('[class*="terminal-panel"]')!;
    expect(card.textContent).not.toContain('with a score of');
    const inOrder = [words, screen.getByText('Adobe'), screen.getByText('Then NVDA 41.'), screen.getByText('ADBE score, 30 days'), card.querySelector('svg[aria-label="ADBE score over 30 days, from 62 to 95"]')!, screen.getByText("Each day's close to Fri 18 Dec, scored by today's rules.")];
    for (const [i, part] of inOrder.slice(1).entries()) {
      expect(card.contains(part)).toBe(true);
      expect(inOrder[i].compareDocumentPosition(part) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    }
    // The next question carries the whole answer, so "the second one" still means something.
    fireEvent.change(screen.getByLabelText('Message to Lyra'), { target: { value: 'Tell me about the first one' } });
    fireEvent.click(screen.getByLabelText('Send'));
    await screen.findByText('Noted.');
    expect(asked[1]).toEqual(['Which names are strongest today?', said, 'Tell me about the first one']);
  });

  it('draws a small company with its risk in view, keeps the risk of one with no row, and sends the words back whole', async () => {
    const line = "Risk for AAAA, from Lyra's notes of June 2026: one customer is most of its sales.";
    const other = "Risk for DDDD, from Lyra's notes of June 2026: launches can slip by years.";
    const text = `AAAA and DDDD won contracts.\n\n${line}\n${other}`;
    const companies = [{ symbol: 'AAAA', company: 'Example Works', notScanned: true, reason: { fact: 'Example Agency: US$48m committed so far', source: 'Contract signed 4 Nov, USAspending' }, risk: { fact: 'Risk: one customer is most of its sales.', source: "Lyra's notes of June 2026" }, line }];
    const asked = boot([{ ok: true, text, companies }, { ok: true, text: 'Noted.' }]);
    await ask('What small companies stand out?');
    expect(await screen.findByText('Risk: one customer is most of its sales.')).toBeTruthy();
    for (const words of ['No price held', 'Not scanned', 'Example Agency: US$48m committed so far', 'Contract signed 4 Nov, USAspending', "Lyra's notes of June 2026"]) expect(screen.getByText(words)).toBeTruthy();
    expect(document.body.textContent).not.toContain('Risk for AAAA');
    expect(document.body.textContent).toContain(other);
    // No score is drawn, so none has a day.
    expect(document.body.textContent).not.toMatch(/Lyra's scan|day not known/);
    fireEvent.change(screen.getByLabelText('Message to Lyra'), { target: { value: 'And the first one?' } });
    fireEvent.click(screen.getByLabelText('Send'));
    await screen.findByText('Noted.');
    expect(asked[1]).toEqual(['What small companies stand out?', text, 'And the first one?']);
  });

  it('says which close its scores are from', async () => {
    boot([{ ok: true, text: 'ADBE scores 72.', rows: [{ symbol: 'ADBE', company: 'Adobe', score: 72, scoredDay: '2026-12-23' }] }]);
    await ask('How is ADBE?');
    expect(await screen.findByText("Score from Lyra's scan, at the Wed 23 Dec close.")).toBeTruthy();
  });

  it('leads a scanned small company with its price and move, and gives its score, price and risk each a source and day', async () => {
    const companies = [{ symbol: 'AAAA', company: 'Example Works', score: 72, scoredDay: '2026-12-22', price: { price: 'US$9.10', move: { text: '+1.8% on Wednesday', tone: 'up' }, from: 'Yahoo Finance, Wed 23 Dec' }, risk: { fact: 'Risk: one customer is most of its sales.', source: "Lyra's notes of June 2026" } }];
    boot([{ ok: true, text: 'AAAA is on the scan.', companies }]);
    await ask('How is AAAA?');
    expect(await screen.findByText('US$9.10')).toBeTruthy();
    for (const words of ['+1.8% on Wednesday', 'Score 72', "Lyra's scan, at the Tue 22 Dec close", 'Price from Yahoo Finance, Wed 23 Dec.', "Lyra's notes of June 2026"]) expect(screen.getByText(words)).toBeTruthy();
    expect(document.body.textContent).not.toMatch(/\bbuy\b/i);
  });

  it('draws no chart when the reply carries none', async () => {
    boot([{ ok: true, text: 'ADBE scores 72.', rows: [{ symbol: 'ADBE', company: 'Adobe', score: 72 }] }]);
    await ask('How is ADBE?');
    await screen.findByText('Adobe');
    expect(document.body.textContent).not.toMatch(/30 days|today's rules/);
  });
});

describe('the question the reader asked', () => {
  it('stands alone, and a tap on it opens Save question and New chat', async () => {
    boot([]);
    await ask('How is ADBE?');
    await screen.findByText('Noted.');
    // ask.html draws no star beside it and no New beside Close (walk 21 Dec).
    expect(screen.queryByText('Save question', { selector: 'button' })).toBeNull();
    expect(screen.queryByText('New chat', { selector: 'button' })).toBeNull();
    const question = screen.getByText('How is ADBE?').closest('button')!;
    expect(question.getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(question);
    expect(question.getAttribute('aria-expanded')).toBe('true');
    const save = screen.getByText('Save question', { selector: 'button' });
    expect(save.getAttribute('aria-pressed')).toBe('false');
    fireEvent.click(save);
    expect(save.getAttribute('aria-pressed')).toBe('true');
    expect(gradientControls()).toEqual([screen.getByLabelText('Send')]);
    fireEvent.click(screen.getByText('New chat', { selector: 'button' }));
    // The chat is empty again, and the question just saved waits in How it works.
    expect(screen.queryByText('Noted.')).toBeNull();
    expect(screen.getByText('More questions').closest('details')!.contains(screen.getByText('How is ADBE?'))).toBe(true);
    expect(screen.getByPlaceholderText('Ask a question')).toBeTruthy();
  });
});

describe('the empty screen', () => {
  it('puts the sign-in line straight under the starters, and keeps saved questions in the How it works fold', async () => {
    boot([], { authenticated: false, store: { 'lyra.savedPrompts.v1': JSON.stringify(['Which signals improved the most this scan?']) } });
    render(<ChatWidget open onClose={() => {}} />);
    const signIn = await screen.findByText('Sign in to ask about your own holdings.', { exact: false });
    const starters = screen.getByText('What moved the market today?').closest('ul')!;
    const more = screen.getByText('More questions').closest('details')!;
    expect(starters.nextElementSibling).toBe(signIn);
    expect(signIn.nextElementSibling).toBeNull();
    expect(more.textContent).toContain('Which signals improved the most this scan?');
    expect(more.querySelectorAll('[aria-label="Unsave prompt"]').length).toBeGreaterThan(0);
    expect(more.querySelector('[aria-pressed]')).toBeNull();
  });

  it('draws what ask.html draws, with More questions and What can I do inside the fold How it works opens', async () => {
    boot([], { authenticated: true });
    render(<ChatWidget open onClose={() => {}} />);
    const log = await screen.findByRole('log');
    await screen.findByText("Answers come from today's scan and your book");
    expect(log.textContent).not.toMatch(/More questions|What can I do\?/);
    const more = screen.getByText('More questions').closest('details')!;
    expect(log.contains(more)).toBe(false);
    expect(more.open).toBe(false);
    // Behind the dock's source line, the last thing on the sheet: no row of its own (walk 21 Dec).
    expect(screen.getByText("Answers come from today's scan and your book").closest('details')).toBe(more);
    expect(screen.getByText('More questions').closest('summary')).toBeNull();
    expect(more.nextElementSibling).toBeNull();
    // What can I do comes along, with its Telegram commands.
    expect(more.textContent).toContain('What can I do?');
    expect(more.querySelector('a[href="/telegram#commands"]')?.textContent).toContain('Browse Telegram commands');
    // The send button keeps the gradient, as ask.html draws it (ruled 21 Dec), and is the only one.
    expect(gradientControls()).toEqual([screen.getByLabelText('Send')]);
  });

  it('keeps the question box in view with the fold open, and closes it when the box takes focus or a question goes (walk 21 Dec)', async () => {
    boot([], { authenticated: true });
    render(<ChatWidget open onClose={() => {}} />);
    const log = await screen.findByRole('log');
    await screen.findByText("Answers come from today's scan and your book");
    const how = screen.getByText('How it works').closest('details')!;
    how.open = true;
    // The conversation keeps a floor that holds the box; the dock shrinks and scrolls instead.
    expect(log.className.split(/\s+/)).toEqual(expect.arrayContaining(['min-h-[96px]', 'flex-1', 'overflow-y-auto']));
    const dock = how.parentElement!;
    expect(dock.className.split(/\s+/)).toEqual(expect.arrayContaining(['min-h-0', 'overflow-y-auto']));
    const box = screen.getByLabelText('Message to Lyra');
    expect(log.contains(box)).toBe(true);
    fireEvent.focus(box);
    expect(how.open).toBe(false);
    how.open = true;
    fireEvent.click(screen.getByText('Which signals improved the most this scan?', { selector: 'button' }));
    await screen.findByText('Noted.');
    expect(how.open).toBe(false);
  });

  it('makes Sign in 44px to tap without moving the line (walk 20 Dec: 14px)', async () => {
    boot([], { authenticated: false });
    render(<ChatWidget open onClose={() => {}} />);
    const line = await screen.findByText('Sign in to ask about your own holdings.', { exact: false });
    const link = line.querySelector('a')!;
    expect(link.textContent).toBe('Sign in');
    expect(link.className).toContain('py-[calc((44px-1lh)/2)] -my-[calc((44px-1lh)/2)]');
    expect(link.className).toContain('inline-block');
  });

  it('ends the source line with How it works, on the same line, as ask.html draws it', async () => {
    boot([], { authenticated: false });
    render(<ChatWidget open onClose={() => {}} />);
    const link = (await screen.findAllByText('How it works')).pop()!;
    const line = link.parentElement!;
    expect(line.textContent).toMatch(/^Answers come from today's scan(?: and your book)?\. Research, not advice\. How it works$/);
    expect(link.className).toContain('py-[calc((44px-1lh)/2)] -my-[calc((44px-1lh)/2)]');
  });

  it('opens the way to How Lyra works, and no words about the free model, when the reader answers with their own key', async () => {
    boot([], {
      authenticated: false,
      store: { 'lyra.account.ai': JSON.stringify({ mode: 'byo', provider: 'openai', apiKey: 'test-key', model: 'test-model' }) },
    });
    render(<ChatWidget open onClose={() => {}} />);
    const line = (await screen.findByText('How it works')).closest('summary')!;
    expect(line.textContent).toBe("Answers come from today's scan. Research, not advice. How it works");
    const link = screen.getByText('How Lyra works').closest('a')!;
    expect(link.getAttribute('href')).toBe('/account/how-it-works');
    expect(line.parentElement!.contains(link)).toBe(true);
    expect(screen.queryByText(/A free open-source model answers/)).toBeNull();
  });

  it('gives Include my book its own row under the starters, off to begin with', async () => {
    hoisted.accounts = false;
    boot([], { authenticated: false });
    render(<ChatWidget open onClose={() => {}} />);
    const row = await screen.findByText('Include my book');
    expect(screen.getByText('Off: your book stays on this device.')).toBeTruthy();
    const starters = screen.getByText('What moved the market today?').closest('ul')!;
    expect(starters.nextElementSibling?.contains(row)).toBe(true);
  });
});

describe('the source line', () => {
  it('names the book for a signed-in reader, whose book goes with the question, and not for a visitor', async () => {
    boot([], { authenticated: true });
    render(<ChatWidget open onClose={() => {}} />);
    expect(await screen.findByText("Answers come from today's scan and your book")).toBeTruthy();
    cleanup();
    boot([], { authenticated: false });
    render(<ChatWidget open onClose={() => {}} />);
    expect(await screen.findByText("Answers come from today's scan")).toBeTruthy();
  });

  it("names an economy page's figures when they loaded, and keeps today's line when they did not or on any other page", async () => {
    const line = async (pageFigures: boolean | undefined, authenticated: boolean) => {
      cleanup();
      boot([], { authenticated });
      render(<ChatWidget open pageFigures={pageFigures} onClose={() => {}} />);
      return (await screen.findByText(/^Answers come from/)).textContent;
    };
    expect(await line(true, false)).toBe("Answers come from today's scan and this page's figures");
    expect(await line(false, false)).toBe("Answers come from today's scan");
    expect(await line(undefined, false)).toBe("Answers come from today's scan");
    // A signed-in reader's book still goes, so it is still named.
    boot([], { authenticated: true });
    cleanup();
    render(<ChatWidget open pageFigures onClose={() => {}} />);
    expect(await screen.findByText("Answers come from today's scan, your book and this page's figures")).toBeTruthy();
  });

  it("goes by the answer once there is one: Ask's own read can miss figures the page got", async () => {
    boot([{ ok: true, text: 'Those figures did not load.', pageFigures: false }, { ok: true, text: 'Inflation was 4.3%.', pageFigures: true }], { authenticated: false });
    render(<ChatWidget open pageFigures onClose={() => {}} />);
    const send = (words: string) => {
      const box = screen.getByLabelText('Message to Lyra');
      fireEvent.change(box, { target: { value: words } });
      fireEvent.keyDown(box, { key: 'Enter' });
    };
    expect(await screen.findByText("Answers come from today's scan and this page's figures")).toBeTruthy();
    send('What is inflation?');
    await screen.findByText('Those figures did not load.');
    expect(screen.getByText("Answers come from today's scan")).toBeTruthy();
    send('And now?');
    await screen.findByText('Inflation was 4.3%.');
    expect(screen.getByText("Answers come from today's scan and this page's figures")).toBeTruthy();
  });
});

describe('Ask closes itself', () => {
  it('when a link inside it is tapped, and when the page changes', async () => {
    const onClose = vi.fn();
    boot([{ ok: false, reason: 'budget' }]);
    const view = await ask('Which names are strongest today?', onClose);
    await screen.findByText('Free answers are used up for today');
    fireEvent.click(screen.getByText("Today's scan"));
    expect(onClose).toHaveBeenCalledTimes(1);
    hoisted.path = '/radar';
    view.rerender(<ChatWidget open onClose={onClose} />);
    expect(onClose).toHaveBeenCalledTimes(2);
  });
});
