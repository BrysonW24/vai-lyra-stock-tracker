// @vitest-environment jsdom
/** Shares you sold: what a person sees, what removing says and does, and that none of it reaches the usage counts. */
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { installMemoryStorage } from '../../../../tests/setup/memory-storage';

const track = vi.hoisted(() => vi.fn());
vi.mock('@vercel/analytics', () => ({ track }));
vi.mock('next/navigation', () => ({ usePathname: () => '/portfolio/sold', useRouter: () => ({ push: vi.fn(), back: vi.fn(), refresh: vi.fn() }) }));

import { SoldSharesRow } from '@/components/portfolio/SoldSharesRow';
import { SoldSharesView } from '@/components/portfolio/SoldSharesView';
import { UsageTracker } from '@/components/UsageTracker';
import type { SavedSale } from '@/lib/true-return/saved-sales';

const LATER = '2026-12-25T03:14:00.6+00:00';
const sale = (id: string, symbol: string, over: Partial<SavedSale> = {}): SavedSale => ({
  id, symbol, currency: 'AUD', shares: 10, price: 250, brokerage: 10, soldOn: '2026-05-04', savedAt: LATER, broker: 'CommSec', ...over,
});
const THREE = [sale('a', 'ZZA.AX'), sale('b', 'ZZB.AX', { shares: 4 }), sale('c', 'ZZC', { currency: 'USD', price: 182.1, brokerage: null, savedAt: '2026-12-18T08:30:00+00:00', broker: null })];

type Answer = { status?: number; body: unknown } | 'offline';
let list: Answer;
let answers: Partial<Record<'DELETE' | 'POST', Answer>>;
let sent: { url: string; method: string; body: unknown }[];

beforeEach(() => {
  installMemoryStorage();
  track.mockClear();
  list = { body: { ok: true, sales: THREE } };
  answers = {};
  sent = [];
  vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
    const method = init?.method ?? 'GET';
    if (method !== 'GET') sent.push({ url, method, body: JSON.parse(String(init?.body)) });
    const answer = method === 'GET' ? list : answers[method as 'DELETE']!;
    if (answer === 'offline') throw new TypeError('Failed to fetch');
    return new Response(JSON.stringify(answer.body), { status: answer.status ?? 200 });
  }));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const settle = () => act(async () => { await new Promise((done) => setTimeout(done, 0)); });
const open = async () => {
  render(<><UsageTracker /><SoldSharesView /></>);
  await settle();
};
const press = async (name: string | RegExp, inside: HTMLElement = document.body) => {
  fireEvent.click(within(inside).getByRole('button', { name }));
  await settle();
};

describe('the list', () => {
  it('shows each sale, each import, and that the return counts them', async () => {
    await open();
    expect(screen.getByText('3 sales saved')).toBeTruthy();
    const [first, , last] = [...document.querySelectorAll('[data-sale]')].map((row) => row.textContent);
    expect(first).toContain('ZZA.AX10 sold at AUD 250.004 May 2026 · AUD 10.00 brokerage');
    expect(last).toContain('10 sold at USD 182.104 May 2026Remove');
    expect([...document.querySelectorAll('[data-import]')].map((row) => row.textContent)).toEqual([
      expect.stringContaining('CommSec · 2 sales'), expect.stringMatching(/[ap]m1 sale/),
    ]);
    expect(screen.getByText('While you hold shares, your return on Portfolio counts these sales and names any it leaves out.')).toBeTruthy();
  });

  it('tells none from could not be read', async () => {
    list = { status: 500, body: { ok: false } };
    await open();
    expect(screen.getByRole('alert').textContent).toContain('Your sales could not be loaded.');
    expect(screen.queryByText('No sales saved yet')).toBeNull();
    list = { body: { ok: true, sales: [] } };
    await press('Try again');
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.getByText('No sales saved yet')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Import a broker file' }).getAttribute('href')).toBe('/portfolio#import');
  });

  it('says where sales are kept to someone without an account', async () => {
    list = { body: { ok: false, demo: true } };
    await open();
    expect(screen.getByText('Sales are saved only in an account')).toBeTruthy();
  });
});

describe('removing', () => {
  it('asks once, says what changes, and does nothing on Cancel', async () => {
    await open();
    await press('Remove 10 ZZA.AX sold 4 May 2026');
    const sheet = screen.getByRole('dialog', { name: 'Remove this sale?' });
    expect(sheet.textContent).toContain('Your return on Portfolio stops counting it.');
    expect(sheet.textContent).toContain('To get it back later, import the file again.');
    expect(sheet.textContent).toContain('Lyra keeps a record marked as removed until you delete your account.');
    await press('Cancel', sheet);
    expect(sent).toEqual([]);
    expect(document.querySelectorAll('[data-sale]')).toHaveLength(3);
  });

  it('removes it, then puts it back with Undo', async () => {
    await open();
    await press('Remove 10 ZZA.AX sold 4 May 2026');
    answers.DELETE = { body: { ok: true, removedAt: '2026-12-25T04:00:00.000Z' } };
    list = { body: { ok: true, sales: THREE.slice(1) } };
    await press('Remove sale');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.getByText('Removed 10 ZZA.AX')).toBeTruthy();
    expect(screen.getByText('2 sales saved')).toBeTruthy();
    answers.POST = { body: { ok: true } };
    list = { body: { ok: true, sales: THREE } };
    await press('Undo');
    expect(screen.getByText('Put back')).toBeTruthy();
    expect(screen.getByText('3 sales saved')).toBeTruthy();
    // Both say what to act on in the body, and the address never does.
    expect(sent).toEqual([
      { url: '/api/portfolio/sales', method: 'DELETE', body: { ids: ['a'] } },
      { url: '/api/portfolio/sales', method: 'POST', body: { removedAt: '2026-12-25T04:00:00.000Z' } },
    ]);
  });

  it('removes one import and leaves the others', async () => {
    await open();
    fireEvent.click(screen.getAllByRole('button', { name: /^Remove all from/ })[0]);
    const sheet = screen.getByRole('dialog', { name: 'Remove these 2 sales?' });
    expect(within(sheet).queryByText('ZZC')).toBeNull();
    answers.DELETE = { body: { ok: true, removedAt: '2026-12-25T04:00:00.000Z' } };
    list = { body: { ok: true, sales: THREE.slice(2) } };
    await press('Remove 2 sales', sheet);
    expect(sent[0].body).toEqual({ ids: ['a', 'b'] });
    expect(screen.getByText('Removed 2 sales')).toBeTruthy();
  });

  it('keeps the sheet open when it fails, and claims nothing it cannot know', async () => {
    await open();
    await press('Remove 10 ZZA.AX sold 4 May 2026');
    answers.DELETE = { status: 500, body: { ok: false, why: 'failed' } };
    await press('Remove sale');
    expect(screen.getByRole('dialog').textContent).toContain('This could not be removed. Nothing has changed.');
    // No answer and no list to check: it may have gone.
    answers.DELETE = 'offline';
    list = 'offline';
    await press('Remove sale');
    expect(screen.getByRole('dialog').textContent).not.toContain('Nothing has changed');
    expect(screen.getByRole('dialog').textContent).toContain('check the list');
  });

  it('says to import again when a later import stops Undo', async () => {
    await open();
    await press('Remove 10 ZZA.AX sold 4 May 2026');
    answers = { DELETE: { body: { ok: true, removedAt: '2026-12-25T04:00:00.000Z' } }, POST: { status: 409, body: { ok: false, why: 'newer' } } };
    await press('Remove sale');
    await press('Undo');
    expect(screen.getByRole('alert').textContent).toContain('You have imported sales of the same share since.');
  });
});

describe('the usage counts', () => {
  it('get nothing pressed on the list, in its sheet or on its row on Portfolio', async () => {
    render(<><UsageTracker /><button type="button" data-count="ask-open">Elsewhere</button><ul><SoldSharesRow /></ul><SoldSharesView /></>);
    await settle();
    const row = screen.getByRole('link', { name: /Shares you sold/ });
    expect(row.textContent).toContain('3 sales saved from your broker files');
    row.addEventListener('click', (event) => event.preventDefault());
    fireEvent.click(row);
    await press('Remove 10 ZZA.AX sold 4 May 2026');
    await press('Cancel');
    expect(track.mock.calls.filter(([name]) => name === 'ui_click')).toEqual([]);
    await press('Elsewhere');
    expect(track).toHaveBeenCalledWith('ui_click', { name: 'ask-open', path: '/portfolio/sold' });
  });
});

describe('the row on Portfolio', () => {
  it('is not there with no sales, and says when they could not be loaded', async () => {
    list = { body: { ok: true, sales: [] } };
    const { unmount } = render(<ul><SoldSharesRow /></ul>);
    await settle();
    expect(screen.queryByRole('link')).toBeNull();
    unmount();
    list = 'offline';
    render(<ul><SoldSharesRow /></ul>);
    await settle();
    expect(screen.getByRole('link').textContent).toContain('Your sales could not be loaded');
  });
});
