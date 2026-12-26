// @vitest-environment jsdom
/** The three Ask pieces from the renders: the confirm card's name row, and the Do and Go next steps. */
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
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

/** Every call the widget made to the watchlist store, by method. */
const saves: string[] = [];

/** Answers each question with the next reply in the list; a save to the watchlist answers with `saveReply`. */
function boot(
  replies: Array<Record<string, unknown>>,
  { authenticated = true, saveReply = { ok: true, data: { id: 'w1' } } as Record<string, unknown>, store = {} as Record<string, string> } = {},
) {
  const asked: string[][] = [];
  saves.length = 0;
  Element.prototype.scrollTo = () => {};
  Object.defineProperty(window, 'localStorage', { configurable: true, value: { getItem: (key: string) => store[key] ?? null, setItem: () => {}, removeItem: () => {} } });
  vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
    if (url === '/api/ai/status') return Response.json({ freeAvailable: true, authenticated });
    if (url === '/api/watchlist') {
      saves.push(init?.method ?? 'GET');
      return Response.json(init?.method === 'DELETE' ? { ok: true } : saveReply);
    }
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

const ANSWER = {
  ok: true,
  text: 'ADBE scores 72 on the scan.',
  rows: [{ symbol: 'ADBE', company: 'Adobe · Software', score: 72 }],
  suggestions: ['How is that scored?', 'What moved it?', 'What else scores well?'],
  doStep: { type: 'add_watchlist', symbol: 'ADBE', label: 'Add ADBE to my watchlist' },
  goStep: { label: 'Open ADBE', href: '/tickers/ADBE' },
};

/** The chips under the newest answer, in order. */
const chips = () => [...document.querySelectorAll('ul[aria-label="Next steps"] li')].map((li) => li.textContent?.trim());

describe('the confirm card names what it would change', () => {
  it('shows the company and the scan score beside the ticker', async () => {
    boot([{ ok: true, text: 'I can add ADBE to your watchlist.', action: { type: 'add_watchlist', symbol: 'ADBE', company: 'Adobe · Software', score: 72 } }]);
    await ask('add ADBE to my watchlist');
    const row = (await screen.findByText('Adobe · Software')).closest('[data-card-name]') as HTMLElement;
    expect(within(row).getByText('ADBE')).toBeTruthy();
    expect(within(row).getByText('72')).toBeTruthy();
    expect(within(row).getByText("Score from Lyra's scan, day not known.")).toBeTruthy();
  });

  it('says which close its score is from', async () => {
    boot([{ ok: true, text: 'I can add ADBE to your watchlist.', action: { type: 'add_watchlist', symbol: 'ADBE', company: 'Adobe · Software', score: 72, scoredDay: '2026-12-23' } }]);
    await ask('add ADBE to my watchlist');
    const row = (await screen.findByText('Adobe · Software')).closest('[data-card-name]') as HTMLElement;
    expect(within(row).getByText("Score from Lyra's scan, at the Wed 23 Dec close.")).toBeTruthy();
  });

  it('says "no score yet" for a name the scan has not scored, never a 0 or a dash', async () => {
    boot([{ ok: true, text: 'I can add ZZZZ to your watchlist.', action: { type: 'add_watchlist', symbol: 'ZZZZ', score: null } }]);
    await ask('add ZZZZ to my watchlist');
    const row = (await screen.findByText('no score yet')).closest('[data-card-name]') as HTMLElement;
    expect(within(row).getByText('ZZZZ')).toBeTruthy();
    expect(within(row).queryByText('0')).toBeNull();
    expect(within(row).queryByText('-')).toBeNull();
  });
});

describe('the next steps under an answer', () => {
  it('shows three at most, in the render order: Ask, Do, Go', async () => {
    boot([ANSWER]);
    await ask('Tell me about ADBE');
    await screen.findByText('ADBE scores 72 on the scan.');
    expect(chips()).toEqual(['How is that scored?', 'Add ADBE to my watchlist', 'Open ADBE']);
  });

  it('Go is a link to the name\'s page', async () => {
    boot([ANSWER]);
    await ask('Tell me about ADBE');
    expect((await screen.findByRole('link', { name: 'Open ADBE' })).getAttribute('href')).toBe('/tickers/ADBE');
  });

  it('Do opens the confirm card and changes nothing until Confirm', async () => {
    boot([ANSWER]);
    await ask('Tell me about ADBE');
    fireEvent.click(await screen.findByRole('button', { name: 'Add ADBE to my watchlist' }));
    // The reader's own words, then the card in the app's words, with the name row from the answer.
    expect(await screen.findByText('I can add ADBE to your watchlist. Confirm below and it is done - you can undo it.')).toBeTruthy();
    const row = screen.getAllByText('Adobe · Software').map((el) => el.closest('[data-card-name]')).find(Boolean) as HTMLElement;
    expect(within(row).getByText('72')).toBeTruthy();
    expect(saves).toEqual([]);
    // No second Do while the card is open.
    expect(screen.queryByRole('button', { name: 'Add ADBE to my watchlist' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /Confirm/ }));
    await screen.findByRole('button', { name: /Undo/ });
    expect(saves).toEqual(['POST']);
  });

  it('Not now closes the card and saves nothing', async () => {
    boot([ANSWER]);
    await ask('Tell me about ADBE');
    fireEvent.click(await screen.findByRole('button', { name: 'Add ADBE to my watchlist' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Not now' }));
    expect(screen.queryByRole('button', { name: /Confirm/ })).toBeNull();
    expect(saves).toEqual([]);
  });

  it('with no Do or Go from the reply, keeps the three Ask chips', async () => {
    boot([{ ...ANSWER, doStep: undefined, goStep: undefined }]);
    await ask('Tell me about ADBE');
    await screen.findByText('ADBE scores 72 on the scan.');
    expect(chips()).toEqual(['How is that scored?', 'What moved it?', 'What else scores well?']);
  });

  it('a page the reply points to wins the Go slot over the name\'s page', async () => {
    boot([{ ...ANSWER, link: { href: '/onboarding?beat=capital&only=1', label: 'Set your currency' } }]);
    await ask('Tell me about ADBE');
    await screen.findByText('ADBE scores 72 on the scan.');
    expect(screen.getByRole('link', { name: 'Set your currency' }).getAttribute('href')).toBe('/onboarding?beat=capital&only=1');
    expect(screen.queryByRole('link', { name: 'Open ADBE' })).toBeNull();
    expect(chips()).toHaveLength(3);
  });

  it('ignores a Do step that is anything but a watchlist add', async () => {
    boot([{ ...ANSWER, doStep: { type: 'log_trade', symbol: 'ADBE', label: 'Log a buy in ADBE' } }]);
    await ask('Tell me about ADBE');
    await screen.findByText('ADBE scores 72 on the scan.');
    expect(screen.queryByRole('button', { name: 'Log a buy in ADBE' })).toBeNull();
  });
});
