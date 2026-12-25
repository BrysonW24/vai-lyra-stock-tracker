// @vitest-environment jsdom
/**
 * A card opens Ask on its own question ("Ask about this", or "Ask Lyra about inflation" on an economy figure). The
 * sheet names the card and asks once: each answer spends some of the day's free allowance, so a second tap, a reopened
 * sheet or a way back to the page shows the answer already given (ask-next-steps-v3.html, B1 to B3).
 */
import { act, cleanup, configure, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { forgetCardChats } from '@/components/chat/card-answers';
import { DualLauncher } from '@/components/DualLauncher';
import { openLauncher, type CardAsk } from '@/lib/launcher-events';

// Each answer here takes several real steps (who answers, the question, the reply), so a loaded machine gets more than a second.
configure({ asyncUtilTimeout: 4000 });

const hoisted = vi.hoisted(() => ({ path: '/' }));
vi.mock('next/navigation', () => ({ usePathname: () => hoisted.path }));
vi.mock('@/lib/supabase/client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/supabase/client')>()),
  isSupabaseConfigured: () => true,
}));

beforeEach(() => forgetCardChats());
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.useRealTimers();
  hoisted.path = '/';
});

const WATCH: CardAsk = { question: 'Why is NWR on this list?', card: 'Ones to watch', about: 'NWR' };
const MOVED: CardAsk = { question: 'Why did KSL move today?', card: 'What moved', about: 'KSL' };
const ANSWER = 'Three things on record put NWR on the list today.';

/** A reply the test lets go when it is ready to. */
function held() {
  let give = (_: Record<string, unknown>) => {};
  const reply = new Promise<Record<string, unknown>>((resolve) => (give = resolve));
  return { reply, give };
}

/** Answers each question with the next reply. `asked` is what went to the model, a list of messages for each question. */
function boot(replies: Array<Record<string, unknown> | Promise<Record<string, unknown>>> = [], { authenticated = true, status }: { authenticated?: boolean; status?: Promise<unknown> } = {}) {
  const asked: string[][] = [];
  Element.prototype.scrollTo = () => {};
  Object.defineProperty(window, 'localStorage', { configurable: true, value: { getItem: () => null, setItem: () => {}, removeItem: () => {} } });
  vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
    if (url === '/api/ai/status') {
      await status;
      return Response.json({ freeAvailable: true, authenticated });
    }
    const body = JSON.parse(String(init?.body ?? '{}')) as { messages: { content: string }[] };
    asked.push(body.messages.map((m) => m.content));
    return Response.json(await (replies.shift() ?? { ok: true, text: ANSWER }));
  }));
  return asked;
}
const tap = (ask?: CardAsk) => act(() => openLauncher('chat', ask));
const close = () => fireEvent.click(screen.getByLabelText('Close'));
/** Long enough for a question that should not go to have gone. */
const settle = () => act(async () => void (await new Promise((resolve) => setTimeout(resolve, 20))));

describe('a tap on a card', () => {
  it('names the card, asks its question at once and shows the answer', async () => {
    const asked = boot();
    render(<DualLauncher />);
    tap(WATCH);
    expect(await screen.findByText(ANSWER)).toBeTruthy();
    expect(asked).toEqual([[WATCH.question]]);
    expect(screen.getByText('From Ones to watch')).toBeTruthy();
    expect(screen.getAllByText(WATCH.question)).toHaveLength(1);
  });

  it('shows the question being read from the first moment, before Ask knows who answers', async () => {
    let known = () => {};
    const asked = boot([], { status: new Promise<void>((resolve) => (known = resolve)) });
    render(<DualLauncher />);
    tap(WATCH);
    expect(screen.getByText(WATCH.question)).toBeTruthy();
    expect(screen.getByRole('status').textContent).toBe('Reading what is on record for NWR');
    expect(asked).toEqual([]);
    known();
    await screen.findByText(ANSWER);
    expect(asked).toHaveLength(1);
  });

  it('asks once for a double tap', async () => {
    const asked = boot();
    render(<DualLauncher />);
    act(() => {
      openLauncher('chat', WATCH);
      openLauncher('chat', WATCH);
    });
    tap(WATCH);
    await screen.findByText(ANSWER);
    await settle();
    expect(asked).toHaveLength(1);
  });

  it('draws the card\'s own answer as rows, each with its source, and asks no model', async () => {
    const asked = boot([{ ok: true, text: 'It pays for radios.' }]);
    render(<DualLauncher />);
    tap({
      ...WATCH,
      facts: {
        pulse: 'Pulse: NWR scans as a strong setup, with 1 fact on record',
        rows: [{ fact: 'US Army contract, US$48m so far', source: 'Award record · 15 Dec' }],
        risk: { fact: 'Already up 11% in 30 days', source: 'Daily closes to Wed 23 Dec' },
        asks: ["What is NWR's contract for?"],
        open: { label: 'Open NWR', href: '/tickers/NWR' },
      },
    });
    expect(await screen.findByText(/NWR scans as a strong setup/)).toBeTruthy();
    expect(screen.getByText('US Army contract, US$48m so far').closest('li')?.textContent).toContain('Award record · 15 Dec');
    expect(screen.getByText('What could go wrong').closest('li')?.textContent).toContain('Already up 11% in 30 days · Daily closes to Wed 23 Dec');
    expect(screen.getByRole('link', { name: /Open NWR/ }).getAttribute('href')).toBe('/tickers/NWR');
    await settle();
    expect(asked).toEqual([]);
    // A follow-up does go to the model, with everything the reader was shown.
    fireEvent.click(screen.getByRole('button', { name: /What is NWR's contract for\?/ }));
    expect(await screen.findByText('It pays for radios.')).toBeTruthy();
    expect(asked).toHaveLength(1);
    expect(asked[0]![1]).toContain('- US Army contract, US$48m so far (Award record · 15 Dec)');
    // The rows stay above the new answer, and the same card again asks nothing.
    expect(screen.getByText('US Army contract, US$48m so far')).toBeTruthy();
    close();
    tap(WATCH);
    expect(await screen.findByText('It pays for radios.')).toBeTruthy();
    expect(asked).toHaveLength(1);
  });

  it('leaves what the reader was typing in the box', async () => {
    boot();
    render(<DualLauncher />);
    tap();
    fireEvent.change(await screen.findByLabelText('Message to Lyra'), { target: { value: 'How far is KSL from its low?' } });
    close();
    tap(WATCH);
    await screen.findByText(ANSWER);
    expect(screen.getByLabelText<HTMLTextAreaElement>('Message to Lyra').value).toBe('How far is KSL from its low?');
  });
});

describe('the same card again', () => {
  it('shows the answer already given when the sheet was closed', async () => {
    const asked = boot();
    render(<DualLauncher />);
    tap(WATCH);
    await screen.findByText(ANSWER);
    close();
    tap(WATCH);
    expect(await screen.findByText(ANSWER)).toBeTruthy();
    await settle();
    expect(asked).toHaveLength(1);
  });

  it('shows it after going to another page and back, where the page draws a new sheet', async () => {
    const asked = boot([{ ok: true, text: ANSWER, suggestions: ['What is the contract for?'], goStep: { label: 'Open NWR', href: '/tickers/NWR' } }]);
    const { unmount } = render(<DualLauncher />);
    tap(WATCH);
    await screen.findByText(ANSWER);
    unmount();
    render(<DualLauncher />);
    // Coming back opens nothing and asks nothing by itself.
    await settle();
    expect(screen.queryByRole('dialog')).toBeNull();
    tap(WATCH);
    expect(await screen.findByText(ANSWER)).toBeTruthy();
    expect(screen.getByText('What is the contract for?')).toBeTruthy();
    expect(screen.getByText('Open NWR')).toBeTruthy();
    expect(screen.getByText('From Ones to watch')).toBeTruthy();
    expect(asked).toHaveLength(1);
  });

  it('keeps an answer that came after the reader had left the page', async () => {
    const { reply, give } = held();
    const asked = boot([reply]);
    const { unmount } = render(<DualLauncher />);
    tap(WATCH);
    await vi.waitFor(() => expect(asked).toHaveLength(1));
    unmount();
    give({ ok: true, text: ANSWER });
    await settle();
    render(<DualLauncher />);
    tap(WATCH);
    expect(await screen.findByText(ANSWER)).toBeTruthy();
    expect(asked).toHaveLength(1);
  });

  it('asks afresh after New chat, which is the reader asking again', async () => {
    const asked = boot();
    render(<DualLauncher />);
    tap(WATCH);
    await screen.findByText(ANSWER);
    fireEvent.click(screen.getByText(WATCH.question).closest('button')!);
    fireEvent.click(screen.getByText('New chat', { selector: 'button' }));
    expect(screen.queryByText('From Ones to watch')).toBeNull();
    close();
    tap(WATCH);
    await screen.findByText(ANSWER);
    expect(asked).toHaveLength(2);
  });

  it('asks afresh the next day in Sydney', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-24T03:00:00Z'));
    const asked = boot();
    const { unmount } = render(<DualLauncher />);
    tap(WATCH);
    await screen.findByText(ANSWER);
    unmount();
    vi.setSystemTime(new Date('2026-12-24T14:00:00Z'));
    render(<DualLauncher />);
    tap(WATCH);
    await screen.findByText(ANSWER);
    expect(asked).toHaveLength(2);
  });

  it('is not shown to someone else: an answer given to an account is gone once nobody is signed in', async () => {
    boot([{ ok: true, text: 'You hold 40 NWR.' }]);
    const { unmount } = render(<DualLauncher />);
    tap(WATCH);
    await screen.findByText('You hold 40 NWR.');
    unmount();
    const asked = boot([], { authenticated: false });
    render(<DualLauncher />);
    tap(WATCH);
    expect(await screen.findByText(ANSWER)).toBeTruthy();
    expect(screen.queryByText('You hold 40 NWR.')).toBeNull();
    expect(asked).toHaveLength(1);
  });
});

describe('an answer still on its way when the reader signs out', () => {
  const FIRST = 'You hold 40 NWR.';

  it('is never shown to the next account, once the page has gone', async () => {
    const { reply, give } = held();
    const first = boot([reply]);
    const { unmount } = render(<DualLauncher />);
    tap(WATCH);
    await vi.waitFor(() => expect(first).toHaveLength(1));
    forgetCardChats();
    unmount();
    give({ ok: true, text: FIRST });
    await settle();
    const second = boot();
    render(<DualLauncher />);
    tap(WATCH);
    expect(await screen.findByText(ANSWER)).toBeTruthy();
    expect(screen.queryByText(FIRST)).toBeNull();
    expect(second).toHaveLength(1);
  });

  it('is never shown to the next account when it lands while the page is still open', async () => {
    const { reply, give } = held();
    const first = boot([reply]);
    const { unmount } = render(<DualLauncher />);
    tap(WATCH);
    await vi.waitFor(() => expect(first).toHaveLength(1));
    forgetCardChats();
    give({ ok: true, text: FIRST });
    await screen.findByText(FIRST);
    unmount();
    const second = boot();
    render(<DualLauncher />);
    tap(WATCH);
    expect(await screen.findByText(ANSWER)).toBeTruthy();
    expect(screen.queryByText(FIRST)).toBeNull();
    expect(second).toHaveLength(1);
  });
});

describe('another card', () => {
  it('starts a conversation of its own, and the first card keeps its answer', async () => {
    const asked = boot([{ ok: true, text: ANSWER }, { ok: true, text: 'KSL closed 4% higher.' }]);
    render(<DualLauncher />);
    tap(WATCH);
    await screen.findByText(ANSWER);
    close();
    tap(MOVED);
    await screen.findByText('KSL closed 4% higher.');
    expect(screen.getByText('From What moved')).toBeTruthy();
    expect(screen.queryByText(ANSWER)).toBeNull();
    // The first question does not travel with the second.
    expect(asked).toEqual([[WATCH.question], [MOVED.question]]);
    close();
    tap(WATCH);
    expect(await screen.findByText(ANSWER)).toBeTruthy();
    expect(asked).toHaveLength(2);
  });

  it('never gets the first one\'s late answer', async () => {
    const { reply, give } = held();
    const asked = boot([reply, { ok: true, text: 'KSL closed 4% higher.' }]);
    render(<DualLauncher />);
    tap(WATCH);
    await vi.waitFor(() => expect(asked).toHaveLength(1));
    close();
    tap(MOVED);
    await screen.findByText('KSL closed 4% higher.');
    give({ ok: true, text: ANSWER });
    await settle();
    expect(screen.queryByText(ANSWER)).toBeNull();
    close();
    tap(WATCH);
    expect(await screen.findByText(ANSWER)).toBeTruthy();
    expect(asked).toHaveLength(2);
  });
});

describe('when no answer comes', () => {
  it('keeps the question with Try again, and does not ask by itself when the card is tapped again', async () => {
    const asked = boot([{ ok: false, reason: 'provider_unavailable' }]);
    const { unmount } = render(<DualLauncher />);
    tap(WATCH);
    expect(await screen.findByText('Lyra could not answer just now.')).toBeTruthy();
    expect(screen.getByText('Your question is kept.')).toBeTruthy();
    expect(screen.getByText('Nothing was changed.')).toBeTruthy();
    unmount();
    render(<DualLauncher />);
    tap(WATCH);
    expect(await screen.findByText('Lyra could not answer just now.')).toBeTruthy();
    expect(asked).toHaveLength(1);
    fireEvent.click(screen.getByText('Try again', { selector: 'button' }));
    expect(await screen.findByText(ANSWER)).toBeTruthy();
    expect(asked).toEqual([[WATCH.question], [WATCH.question]]);
  });

  it('may be asked again after a refusal for the day, which gave no answer', async () => {
    const asked = boot([{ ok: false, reason: 'budget' }]);
    render(<DualLauncher />);
    tap(WATCH);
    await screen.findByText('Free answers are used up for today');
    close();
    tap(WATCH);
    expect(await screen.findByText(ANSWER)).toBeTruthy();
    expect(asked).toHaveLength(2);
  });
});

it('keeps the first answer when only a follow-up is refused for the day', async () => {
  const asked = boot([{ ok: true, text: ANSWER }, { ok: false, reason: 'budget' }]);
  const { unmount } = render(<DualLauncher />);
  tap(WATCH);
  await screen.findByText(ANSWER);
  const box = screen.getByLabelText('Message to Lyra');
  fireEvent.change(box, { target: { value: 'What is the contract for?' } });
  fireEvent.keyDown(box, { key: 'Enter' });
  await screen.findByText('Free answers are used up for today');
  unmount();
  render(<DualLauncher />);
  tap(WATCH);
  expect(await screen.findByText(ANSWER)).toBeTruthy();
  expect(screen.queryByText('What is the contract for?')).toBeNull();
  await settle();
  expect(asked).toHaveLength(2);
});

describe('Ask opened with no card', () => {
  it('asks nothing, and says what can be asked about', async () => {
    const asked = boot();
    render(<DualLauncher />);
    tap();
    expect(await screen.findByText('About any name or your portfolio')).toBeTruthy();
    await settle();
    expect(asked).toEqual([]);
    cleanup();
    boot([], { authenticated: false });
    render(<DualLauncher />);
    tap();
    expect(await screen.findByText('About any name or the market')).toBeTruthy();
  });
});
