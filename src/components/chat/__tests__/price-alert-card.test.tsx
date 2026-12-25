// @vitest-environment jsdom
/** "Tell me if NVDA drops below $150": the card saves only on Confirm, changes only the level, and undo puts the old one back. */
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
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

let action: Record<string, unknown>;
let saves: Array<{ method: string; body: Record<string, unknown> }>;
/** What the watchlist answers a save with; a test may hold it open or refuse it. */
let save: () => Promise<Response>;
beforeEach(() => {
  saves = [];
  save = async () => Response.json({ ok: true, data: { id: 'row-1' } });
  Element.prototype.scrollTo = () => {};
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    if (url === '/api/ai/status') return Response.json({ freeAvailable: false, authenticated: true });
    if (url === '/api/ai/chat') return Response.json({ ok: true, text: 'I can set a price alert.', link: { href: '/account/notifications', label: 'Open alert settings' }, action: { type: 'set_level', symbol: 'NVDA', level: 150, score: null, ...action } });
    if (url === '/api/watchlist') {
      saves.push({ method: String(init?.method), body: JSON.parse(String(init?.body)) });
      return save();
    }
    return Response.json({ ok: false });
  });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const ask = async () => {
  render(<ChatWidget open onClose={() => {}} />);
  fireEvent.change(screen.getByPlaceholderText(/Ask a /), { target: { value: 'Tell me if NVDA drops below $150' } });
  fireEvent.click(screen.getByLabelText('Send'));
  return screen.findByText('Confirm', { selector: 'button' });
};

it('adds a new name with its level, and undo takes it off again', async () => {
  action = {};
  const confirm = await ask();
  expect(screen.getByText('Set a price alert · US$150.00')).toBeTruthy();
  expect(saves).toEqual([]);
  fireEvent.click(confirm);
  await screen.findByText('Price alert set on NVDA at US$150.00.');
  expect(saves).toEqual([{ method: 'POST', body: { symbol: 'NVDA', targetPrice: 150, source: 'chat' } }]);
  fireEvent.click(screen.getByText('Undo', { selector: 'button' }));
  await screen.findByText(/NVDA is off your watchlist/);
  expect(saves[1]).toEqual({ method: 'DELETE', body: { id: 'row-1', source: 'chat' } });
});

it("changes only the level of a watched name, and undo puts the reader's own level back", async () => {
  action = { watch: { id: 'row-1', level: 120 } };
  fireEvent.click(await ask());
  await screen.findByText('Price alert set on NVDA at US$150.00.');
  fireEvent.click(screen.getByText('Undo', { selector: 'button' }));
  const undone = await screen.findByText(/Your NVDA level is US\$120\.00 again/);
  // Undone is the same line in grey, with nothing left to open or undo.
  expect(undone.parentElement?.className).toContain('bg-well');
  expect(screen.queryByRole('link', { name: 'Open alert settings' })).toBeNull();
  expect(saves).toEqual([
    { method: 'PATCH', body: { id: 'row-1', levelOnly: true, targetPrice: 150, whileLevel: 120 } },
    { method: 'PATCH', body: { id: 'row-1', levelOnly: true, targetPrice: 120, whileLevel: 150 } },
  ]);
});

it.each([
  ['a price alert', {}, () => Response.json({ ok: false, demo: true })],
  ['a watchlist name', { type: 'add_watchlist' }, () => Response.json({ ok: false }, { status: 401 })],
])('says to sign in, and that nothing was saved, when nobody is signed in: %s', async (_, asked, reply) => {
  action = asked;
  save = async () => reply();
  fireEvent.click(await ask());
  expect(await screen.findByText('Nothing was saved.')).toBeTruthy();
  expect(document.body.textContent).toContain('Sign in to save NVDA to your watchlist.');
  expect(document.body.textContent).not.toMatch(/demo mode|real watchlist/i);
  expect(screen.getByRole('link', { name: 'Sign in' }).getAttribute('href')).toBe('/auth/login');
  expect(screen.queryByText('Undo', { selector: 'button' })).toBeNull();
});

const gradient = (el: Element) => el.className.includes('lyra-brand-gradient');

it('draws the card as its render does: Confirm is words only and holds the one gradient, and the foot is one paragraph of three sentences', async () => {
  action = {};
  const confirm = await ask();
  expect(confirm.querySelector('svg')).toBeNull();
  // Nothing sits between the card and the box.
  expect(screen.queryByText('Next')).toBeNull();
  expect(screen.queryByRole('link', { name: 'Open alert settings' })).toBeNull();
  expect(gradient(confirm)).toBe(true);
  expect(gradient(screen.getByLabelText('Send'))).toBe(false);
  expect(screen.getByText('You confirm.').closest('p')?.textContent?.replace(/\s+/g, ' ').trim()).toBe('You confirm. Lyra never acts on its own. You can undo it.');
});

it('dims both buttons while it saves, still saying Confirm, with no gradient on the screen', async () => {
  action = {};
  let finish: (response: Response) => void = () => {};
  save = () => new Promise<Response>((resolve) => { finish = resolve; });
  fireEvent.click(await ask());
  await waitFor(() => expect((screen.getByText('Confirm', { selector: 'button' }) as HTMLButtonElement).disabled).toBe(true));
  expect((screen.getByText('Not now', { selector: 'button' }) as HTMLButtonElement).disabled).toBe(true);
  expect(screen.queryByText('Saving')).toBeNull();
  expect([...document.querySelectorAll('button, a')].filter(gradient)).toEqual([]);
  finish(Response.json({ ok: true, data: { id: 'row-1' } }));
  // Set: the green line, with the way to alert settings under it.
  const set = await screen.findByText('Price alert set on NVDA at US$150.00.');
  expect(set.parentElement?.className).toContain('bg-positive-tint');
  expect(screen.getByRole('link', { name: 'Open alert settings' }).getAttribute('href')).toBe('/account/notifications');
});

it('says in red that the alert could not be set, with one plain Try again and no card', async () => {
  action = {};
  save = async () => Response.json({ ok: false }, { status: 500 });
  fireEvent.click(await ask());
  const notice = await screen.findByRole('alert');
  expect(within(notice).getByText('Could not set the NVDA alert.')).toBeTruthy();
  expect(within(notice).getByText('Nothing changed.')).toBeTruthy();
  expect(screen.queryByText('Set a price alert · US$150.00')).toBeNull();
  expect(screen.queryByText('Not now', { selector: 'button' })).toBeNull();
  const again = screen.getByRole('button', { name: 'Try again' });
  expect(gradient(again)).toBe(false);
  save = async () => Response.json({ ok: true, data: { id: 'row-1' } });
  fireEvent.click(again);
  await screen.findByText('Price alert set on NVDA at US$150.00.');
  expect(saves).toHaveLength(2);
});

it('calls it a level, never an alert, when the settings send none', async () => {
  action = { silent: true };
  const confirm = await ask();
  expect(screen.getByText('Save a price level · US$150.00')).toBeTruthy();
  fireEvent.click(confirm);
  await screen.findByText('Price level saved on NVDA at US$150.00.');
  expect(screen.queryByText(/Price alert set/)).toBeNull();
});
