// @vitest-environment jsdom
/**
 * Changes Lyra made lists an add only when Ask made it. So an add confirmed on an Ask card says so to
 * the server (source 'chat', on the add and on its Undo), an add made by hand on the ticker page or in
 * Add holding does not, and on Solo the Ask add is noted in this browser. A note that cannot be kept
 * never stops the add or its Undo.
 */
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import type { MouseEvent, ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ChatWidget } from '@/components/chat/ChatWidget';
import { AddHoldingForm } from '@/components/portfolio/AddHoldingForm';
import { TickerActions } from '@/components/tickers/TickerActions';
import { LOCAL_CHANGES_KEY, loadLocalChanges } from '@/lib/local-changes';
import { installMemoryStorage } from '../../../../tests/setup/memory-storage';

const hoisted = vi.hoisted(() => ({ accounts: true }));
vi.mock('@/lib/supabase/client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/supabase/client')>()),
  isSupabaseConfigured: () => hoisted.accounts,
}));
vi.mock('next/navigation', () => ({ usePathname: () => '/', useRouter: () => ({ refresh: () => {}, push: () => {} }) }));
vi.mock('@/lib/timezone', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/timezone')>()),
  deviceTimezone: () => 'Australia/Sydney',
}));
vi.mock('next/link', () => ({
  default: ({ href, children, className }: { href: string; children: ReactNode; className?: string }) => (
    <a href={href} className={className} onClick={(event: MouseEvent) => event.preventDefault()}>
      {children}
    </a>
  ),
}));

/** Every write the page sent to the watchlist or the portfolio, with its body. */
let writes: Array<{ url: string; method: string; body: Record<string, unknown> }> = [];
let replies: Array<Record<string, unknown>> = [];

beforeEach(() => {
  hoisted.accounts = true;
  writes = [];
  replies = [];
  installMemoryStorage();
  Element.prototype.scrollTo = () => {};
  vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
    if (url === '/api/ai/status') return Response.json({ freeAvailable: true, authenticated: true });
    if (url === '/api/watchlist' || url === '/api/portfolio') {
      writes.push({ url, method: init?.method ?? 'GET', body: JSON.parse(String(init?.body ?? '{}')) });
      return Response.json({ ok: true, data: { id: url === '/api/watchlist' ? 'w1' : 'p1' } });
    }
    if (url === '/api/ticker-lookup') return Response.json({ valid: true, symbol: 'ADBE', price: 300 });
    if (String(url).startsWith('/api/ai')) return Response.json(replies.shift() ?? { ok: true, text: 'Noted.' });
    return Response.json({ ok: true, results: [] });
  }));
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const WATCH_OFFER = { ok: true, text: 'I can add ADBE to your watchlist.', action: { type: 'add_watchlist', symbol: 'ADBE' } };
const HOLD_OFFER = { ok: true, text: 'I can add MSFT to your portfolio.', action: { type: 'add_portfolio', symbol: 'MSFT' } };

async function ask(question: string, offer: Record<string, unknown>) {
  replies.push(offer);
  render(<ChatWidget open onClose={() => {}} />);
  const box = await screen.findByPlaceholderText('Ask a question');
  fireEvent.change(box, { target: { value: question } });
  fireEvent.keyDown(box, { key: 'Enter' });
  await screen.findByText(String(offer.text));
}

const confirm = () => fireEvent.click(screen.getByText('Confirm', { selector: 'button' }));
const undo = () => fireEvent.click(screen.getByText('Undo', { selector: 'button' }));

describe('an add confirmed in Ask, on an account', () => {
  it('tells the server it came from Ask, on the add and on its Undo', async () => {
    await ask('Add ADBE to my watchlist', WATCH_OFFER);
    confirm();
    expect(await screen.findByText('ADBE is on your watchlist.')).toBeTruthy();
    undo();
    expect(await screen.findByText('Undone. ADBE is off your watchlist.')).toBeTruthy();

    expect(writes).toEqual([
      { url: '/api/watchlist', method: 'POST', body: { symbol: 'ADBE', source: 'chat' } },
      { url: '/api/watchlist', method: 'DELETE', body: { id: 'w1', source: 'chat' } },
    ]);
  });

  it('says so for a portfolio add too, with the figures the reader typed', async () => {
    await ask('Put MSFT in my portfolio', HOLD_OFFER);
    fireEvent.change(screen.getByLabelText('Quantity'), { target: { value: '10' } });
    fireEvent.change(screen.getByLabelText('Buy price'), { target: { value: '410' } });
    confirm();
    expect(await screen.findByText('Undo', { selector: 'button' })).toBeTruthy();
    undo();
    await screen.findByText(/^Undone\./);

    expect(writes).toEqual([
      { url: '/api/portfolio', method: 'POST', body: { symbol: 'MSFT', quantity: 10, averageBuyPrice: 410, source: 'chat' } },
      { url: '/api/portfolio', method: 'DELETE', body: { id: 'p1', source: 'chat' } },
    ]);
    expect(loadLocalChanges()).toEqual([]);
  });
});

describe('an add made by hand, on an account', () => {
  it('on the ticker page sends no source', async () => {
    render(<TickerActions symbol="ADBE" watching={false} mode="supabase" />);
    fireEvent.click(screen.getByRole('button', { name: /Add to watchlist/ }));
    await screen.findByText(/On your watchlist/);
    expect(writes).toEqual([{ url: '/api/watchlist', method: 'POST', body: { symbol: 'ADBE' } }]);
  });

  it('in Add holding sends no source', async () => {
    render(<AddHoldingForm />);
    fireEvent.change(screen.getByPlaceholderText('Ticker'), { target: { value: 'MSFT' } });
    fireEvent.change(screen.getByPlaceholderText('Quantity'), { target: { value: '10' } });
    fireEvent.change(screen.getByPlaceholderText('Average buy price'), { target: { value: '410' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add holding' }));
    await vi.waitFor(() => expect(writes).toHaveLength(1));
    expect(writes[0]).toMatchObject({ url: '/api/portfolio', method: 'POST' });
    expect(writes[0]!.body).not.toHaveProperty('source');
  });
});

describe('an add confirmed in Ask, on Solo', () => {
  beforeEach(() => {
    hoisted.accounts = false;
  });

  it('is noted in this browser, and its Undo marks the note undone', async () => {
    await ask('Add ADBE to my watchlist', WATCH_OFFER);
    confirm();
    expect(await screen.findByText('ADBE is on your watchlist.')).toBeTruthy();
    expect(loadLocalChanges()).toEqual([expect.objectContaining({ kind: 'add_watchlist', symbol: 'ADBE' })]);
    expect(loadLocalChanges()[0]!.undoneAt).toBeUndefined();

    undo();
    expect(await screen.findByText('Undone. ADBE is off your watchlist.')).toBeTruthy();
    expect(loadLocalChanges()[0]!.undoneAt).toEqual(expect.any(String));
    expect(writes).toEqual([]);
  });

  it('keeps the figures of a portfolio add', async () => {
    await ask('Put MSFT in my portfolio', HOLD_OFFER);
    fireEvent.change(screen.getByLabelText('Quantity'), { target: { value: '10' } });
    fireEvent.change(screen.getByLabelText('Buy price'), { target: { value: '410' } });
    confirm();
    await screen.findByText('Undo', { selector: 'button' });
    expect(loadLocalChanges()).toEqual([expect.objectContaining({ kind: 'add_portfolio', symbol: 'MSFT', quantity: 10, price: 410 })]);
  });

  it('still adds the name, and still undoes it, when the note cannot be kept', async () => {
    const setItem = window.localStorage.setItem.bind(window.localStorage);
    window.localStorage.setItem = (key: string, value: string) => {
      if (key === LOCAL_CHANGES_KEY) throw new Error('storage is full');
      setItem(key, value);
    };
    await ask('Add ADBE to my watchlist', WATCH_OFFER);
    confirm();
    expect(await screen.findByText('ADBE is on your watchlist.')).toBeTruthy();
    expect(window.localStorage.getItem('lyra.watchlist.items')).toContain('ADBE');
    expect(window.localStorage.getItem(LOCAL_CHANGES_KEY)).toBeNull();

    undo();
    expect(await screen.findByText('Undone. ADBE is off your watchlist.')).toBeTruthy();
    expect(window.localStorage.getItem('lyra.watchlist.items')).not.toContain('ADBE');
  });
});
