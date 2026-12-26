// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { useBookAlerts, useBookBell, WatchlistAlerts } from '@/components/watchlist/BookAlerts';
import { AddWatchRuleForm } from '@/components/watchlist/AddWatchRuleForm';
import { DEFAULT_NOTIFICATION_PREFERENCES } from '@/lib/notifications/types';
import { watchMoveSteps } from '@/lib/watchlist-rule';
import { WATCHLIST_EDIT_EVENT } from '@/lib/local-watchlist';

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock('@/lib/supabase/client', () => ({ isSupabaseConfigured: () => true }));
// The sheet's chart reads prices of its own (AlertChart.test.tsx). These tests count the account's reads and saves.
vi.mock('@/lib/request-holding-closes', () => ({ requestHoldingCloses: async () => null }));

const names = [
  { id: 'a', symbol: 'NVDA', companyName: 'NVIDIA', targetBuyZone: 140, targetSignalScore: 68, notes: 'chips' },
  { id: 'b', symbol: 'AMD', companyName: 'Advanced Micro Devices' },
];
const preferences = { ...DEFAULT_NOTIFICATION_PREFERENCES, pushEnabled: true, mutedSymbols: ['AMD', 'BHP.AX'] };

function Portfolio({ solo = false }: { solo?: boolean }) {
  const { line, sheet, bell } = useBookAlerts({ names, kind: 'portfolio', solo });
  return <>{line}{bell('NVDA')}{sheet}</>;
}

function WatchBells() {
  const bell = useBookBell();
  return <>{bell('NVDA')}{bell('AMD')}</>;
}

const watch = () => render(<WatchlistAlerts names={names}><WatchBells /></WatchlistAlerts>);

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('alerts for a book', () => {
  it('keeps Solo entirely local, without any bell or delivery claim', () => {
    const fetch = vi.fn();
    vi.stubGlobal('fetch', fetch);
    render(<Portfolio solo />);
    expect(screen.getByText('Alerts need an account.')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Sign in' }).getAttribute('href')).toBe('/auth/login');
    expect(screen.queryByRole('button')).toBeNull();
    expect(fetch).not.toHaveBeenCalled();
  });

  it('shows only the saved sizes for that name, with signs for one-way steps and no fake controls', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => Response.json({ ok: true, preferences })));
    const movementAlertPcts = watchMoveSteps({ movement_alert_pcts: [5, -5, -10, 10, -15], move_steps_already_past: [-10] });
    render(<WatchlistAlerts names={[{ ...names[0], movementAlertPcts }]}><WatchBells /></WatchlistAlerts>);
    fireEvent.click(await screen.findByRole('button', { name: 'Alerts for NVDA' }));
    const chips = within(screen.getByRole('list', { name: /Move sizes for NVDA/ }));
    expect(chips.getAllByRole('listitem').map((li) => li.textContent)).toEqual(['5%', '+10%', '-15%']);
    expect(chips.queryByRole('button')).toBeNull();
    // The moves group is a label here, as drawn: its switch is one setting for every name, in Notifications.
    expect(screen.getByText('Moves since you added it')).toBeTruthy();
    expect(screen.queryByRole('switch', { name: 'Moves since you added it' })).toBeNull();
    expect(screen.getByText('These are not sent yet.')).toBeTruthy();
    expect(screen.queryByRole('switch', { name: 'Alerts for NVDA' })).toBeNull();
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('keeps one gradient button: Add goes quiet while the alert sheet is open', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => Response.json({ ok: true, preferences })));
    render(<WatchlistAlerts names={names}><AddWatchRuleForm /><WatchBells /></WatchlistAlerts>);
    const gradients = () => screen.getAllByRole('button', { hidden: true }).filter((button) => button.className.includes('--lyra-brand-gradient')).map((button) => button.textContent);
    const bell = await screen.findByRole('button', { name: 'Alerts for NVDA' });
    expect(gradients()).toEqual(['Add']);
    fireEvent.click(bell);
    expect(gradients()).toEqual(['Done']);
    expect(screen.getByText('Lyra reports the move.').closest('p')?.textContent?.replace(/\s+/g, ' ').trim()).toBe('Lyra reports the move. It never says what to do. How alerts work');
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    expect(gradients()).toEqual(['Add']);
  });

  it('shares the read, edits the correct level and preserves the existing rule id', async () => {
    const fetch = vi.fn(async () => Response.json({ ok: true, preferences }));
    vi.stubGlobal('fetch', fetch);
    watch();
    const seen = vi.fn();
    window.addEventListener(WATCHLIST_EDIT_EVENT, seen, { once: true });
    fireEvent.click(await screen.findByRole('button', { name: 'Alerts for NVDA' }));
    expect(screen.getByRole('dialog', { name: 'Alert me about NVIDIA' }).textContent).toContain('US$140.00');
    expect(screen.getByRole('link', { name: 'Connect' }).getAttribute('href')).toBe('/account/notifications');
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    expect(seen.mock.calls[0][0].detail).toMatchObject({ id: 'a', symbol: 'NVDA', targetBuyPrice: 140, targetSignalScore: 68, notes: 'chips' });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('clears only the named mutes, including another device’s latest edit in the save', async () => {
    let reads = 0;
    const writes: unknown[] = [];
    vi.stubGlobal('fetch', async (_url: string, init: RequestInit) => {
      if (init.method === 'GET') {
        reads += 1;
        return Response.json({ ok: true, preferences: reads === 1 ? preferences : { ...preferences, mutedSymbols: ['BHP.AX', 'AMD', 'AAPL'] } });
      }
      writes.push(JSON.parse(String(init.body)));
      return Response.json({ ok: true });
    });
    watch();
    expect(await screen.findByRole('button', { name: 'Alerts on for 1 of 2' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Alert me on all' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Alerts on for 2 of 2' }));
    expect(writes).toEqual([{ preferences: { mutedSymbols: ['BHP.AX', 'AAPL'] } }]);
    expect(screen.getByRole('switch', { name: 'AMD' }).getAttribute('aria-checked')).toBe('true');
  });

  it('shows movement sizes for the stated book only, and writes nothing from the sheet', async () => {
    const writes: unknown[] = [];
    vi.stubGlobal('fetch', async (_url: string, init: RequestInit) => {
      if (init.method === 'GET') return Response.json({ ok: true, preferences });
      writes.push(JSON.parse(String(init.body)));
      return Response.json({ ok: true });
    });
    render(<Portfolio />);
    fireEvent.click(await screen.findByRole('button', { name: 'Alerts for NVDA' }));
    expect(screen.getByText('Moves since you bought')).toBeTruthy();
    const chips = within(screen.getByRole('list', { name: /Move sizes for NVDA/ }));
    expect(chips.getAllByRole('listitem').map((li) => li.textContent)).toEqual(['5%', '10%', '15%', '20%']);
    expect(screen.queryByRole('switch', { name: 'Moves since you bought' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(writes).toEqual([]);
  });

  it('lists only what is sent for a watched name: its level and strong setups, never the unsent moves', async () => {
    vi.stubGlobal('fetch', async () => Response.json({ ok: true, preferences: { ...preferences, mutedSymbols: [] } }));
    render(<WatchlistAlerts names={[{ ...names[0], movementAlertPcts: [5, -5, 10] }]}><WatchBells /></WatchlistAlerts>);
    fireEvent.click(await screen.findByRole('button', { name: /^Alerts on for 1 of 1/ }));
    const row = screen.getByRole('switch', { name: 'NVDA' }).closest('li')!;
    expect(row.textContent).toContain('US$140 level');
    expect(row.textContent).not.toMatch(/moves/);
  });

  it('still lists the moves of a holding, which are sent', async () => {
    vi.stubGlobal('fetch', async () => Response.json({ ok: true, preferences }));
    render(<Portfolio />);
    fireEvent.click(await screen.findByRole('button', { name: 'Alerts for NVDA' }));
    expect(screen.queryByText('These are not sent yet.')).toBeNull();
  });

  it('says the moves are off for a book whose movement alerts are off, with the way to Settings', async () => {
    vi.stubGlobal('fetch', async () => Response.json({ ok: true, preferences: { ...preferences, portfolioMovementAlerts: false } }));
    render(<Portfolio />);
    fireEvent.click(await screen.findByRole('button', { name: 'Alerts for NVDA' }));
    const sheet = screen.getByRole('dialog', { name: /Alert me about/ });
    expect(within(sheet).queryByRole('list', { name: /Move sizes for NVDA/ })).toBeNull();
    const off = within(sheet).getByText(/^Off\./);
    expect(within(off).getByRole('link', { name: 'Settings' }).getAttribute('href')).toBe('/account/notifications');
  });

  it('retains the saved switch after a rejected write and offers settings when paused', async () => {
    vi.stubGlobal('fetch', async (_url: string, init: RequestInit) => init.method === 'GET'
      ? Response.json({ ok: true, preferences: { ...preferences, muteAll: true } })
      : Response.json({ ok: false }, { status: 403 }));
    watch();
    expect(await screen.findByText('Alerts paused')).toBeTruthy();
    expect(screen.queryByText('Alert me on all')).toBeNull();
    // A name is turned off in the list now, one tap back from its own sheet.
    fireEvent.click(screen.getByRole('button', { name: 'Alerts paused' }));
    const toggle = screen.getByRole('switch', { name: 'NVDA' });
    fireEvent.click(toggle);
    expect((await screen.findByRole('alert')).textContent).toContain('Could not save');
    expect(toggle.getAttribute('aria-checked')).toBe('true');
  });

  it.each([
    ['is on briefs only, whatever mode was chosen before', { briefingsOnly: true }, {}, 'Briefs only', 'You get briefs only, so no alert about a stock is sent.'],
    ['is on briefs only with no mode chosen', { briefingsOnly: true }, { perStockPings: false }, 'Briefs only', 'You get briefs only, so no alert about a stock is sent.'],
    ['has paused alerts', {}, { muteAll: true }, 'Alerts paused', 'Alerts are paused, so none are sent.'],
    ['has paused alerts, briefs too', { briefingsOnly: true }, { muteAll: true }, 'Alerts paused', 'Alerts are paused, so none are sent.'],
    ['has nowhere to send them', {}, { pushEnabled: false }, 'Connect alerts', 'No place is connected, so none are sent.'],
    ['has levels off and no mode chosen', {}, { perStockPings: false, levelAlerts: false }, 'Choose your alerts', 'You have not chosen your alerts, so none are sent.'],
  ])('never says alerts are on for a reader who %s', async (_who, account, saved, word, sentence) => {
    vi.stubGlobal('fetch', async () => Response.json({ ok: true, ...account, preferences: { ...preferences, mutedSymbols: [], ...saved } }));
    watch();
    fireEvent.click(await screen.findByRole('button', { name: word }));
    const list = screen.getByRole('dialog', { name: 'Alerts' });
    expect(list.textContent).toContain(sentence);
    expect(document.body.textContent).not.toMatch(/Alerts on for/);
    expect(within(list).queryByRole('button', { name: 'Alert me on all' })).toBeNull();
    // Each name keeps its saved switch, so a choice can still be made before alerts are back.
    expect(within(list).getAllByRole('switch').map((toggle) => toggle.getAttribute('aria-checked'))).toEqual(['true', 'true']);
    fireEvent.click(within(list).getByRole('button', { name: /NVIDIA/ }));
    expect(screen.getByRole('dialog', { name: 'Alert me about NVIDIA' }).textContent).toContain(sentence);
  });

  it('lists only the level a reader set when no mode is chosen, which is all that is sent', async () => {
    vi.stubGlobal('fetch', async () => Response.json({ ok: true, preferences: { ...preferences, mutedSymbols: [], strongSetupAlerts: true, perStockPings: false } }));
    watch();
    fireEvent.click(await screen.findByRole('button', { name: 'Choose your alerts' }));
    const list = screen.getByRole('dialog', { name: 'Alerts' });
    expect(list.textContent).toContain('For now, only a price level you set sends an alert.');
    const row = (name: string) => screen.getByRole('switch', { name }).closest('li')!.textContent;
    expect(row('NVDA')).toBe('NVIDIAUS$140 level');
    expect(row('AMD')).toBe('Advanced Micro DevicesNo level set');
  });

  it('says a name is off in its own sheet, and turns only that name back on', async () => {
    const writes: unknown[] = [];
    vi.stubGlobal('fetch', async (_url: string, init: RequestInit) => {
      if (init.method === 'GET') return Response.json({ ok: true, preferences });
      writes.push(JSON.parse(String(init.body)));
      return Response.json({ ok: true });
    });
    watch();
    fireEvent.click(await screen.findByRole('button', { name: 'Alerts for AMD' }));
    const sheet = screen.getByRole('dialog', { name: 'Alert me about Advanced Micro Devices' });
    expect(within(sheet).getByText(/Alerts are off for AMD\./)).toBeTruthy();
    fireEvent.click(within(sheet).getByRole('button', { name: 'Turn on' }));
    await waitFor(() => expect(within(sheet).queryByText(/Alerts are off for AMD\./)).toBeNull());
    expect(writes).toEqual([{ preferences: { mutedSymbols: ['BHP.AX'] } }]);
  });

  it('draws the price level as a switch for every name, still when this name has no level', async () => {
    const writes: unknown[] = [];
    vi.stubGlobal('fetch', async (_url: string, init: RequestInit) => {
      if (init.method === 'GET') return Response.json({ ok: true, preferences: { ...preferences, mutedSymbols: [] } });
      writes.push(JSON.parse(String(init.body)));
      return Response.json({ ok: true });
    });
    watch();
    fireEvent.click(await screen.findByRole('button', { name: 'Alerts for NVDA' }));
    const level = screen.getByRole('switch', { name: 'Crosses my price level' });
    expect(level.getAttribute('aria-checked')).toBe('true');
    expect(screen.getByText('US$140.00 \u00b7 all names')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Edit' })).toBeTruthy();
    fireEvent.click(level);
    await waitFor(() => expect(level.getAttribute('aria-checked')).toBe('false'));
    expect(writes).toEqual([{ preferences: { levelAlerts: false } }]);
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    // AMD has no level: the switch is off and cannot be turned, and Set level is the way on.
    fireEvent.click(screen.getByRole('button', { name: 'Alerts for AMD' }));
    const none = screen.getByRole('switch', { name: 'Crosses my price level' }) as HTMLButtonElement;
    expect(none.getAttribute('aria-checked')).toBe('false');
    expect(none.disabled).toBe(true);
    expect(screen.getByText('No level set')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Set level' })).toBeTruthy();
  });

  it('never assumes all names are enabled when the initial read fails', async () => {
    vi.stubGlobal('fetch', async () => Response.json({ ok: false }, { status: 500 }));
    watch();
    expect(await screen.findByText('Alerts unavailable.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Alert me on all' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Alerts for NVDA' })).toBeNull();
  });

  it('keeps every name where it is as one is turned off, and puts it last the next time the list opens', async () => {
    let mutedSymbols = ['BHP.AX'];
    vi.stubGlobal('fetch', async (_url: string, init: RequestInit) => {
      if (init.method === 'PATCH') mutedSymbols = JSON.parse(String(init.body)).preferences.mutedSymbols;
      return Response.json({ ok: true, preferences: { ...preferences, mutedSymbols } });
    });
    watch();
    const order = () => within(screen.getByRole('dialog', { name: 'Alerts' })).getAllByRole('switch').map((toggle) => `${toggle.getAttribute('aria-label')} ${toggle.getAttribute('aria-checked')}`);
    fireEvent.click(await screen.findByRole('button', { name: 'Alerts on for 2 of 2' }));
    expect(order()).toEqual(['NVDA true', 'AMD true']);
    fireEvent.click(screen.getByRole('switch', { name: 'NVDA' }));
    // Saved, and NVDA is still first: a second tap in the same place turns NVDA back on, not AMD off.
    await waitFor(() => expect(order()).toEqual(['NVDA false', 'AMD true']));
    expect(mutedSymbols).toEqual(['BHP.AX', 'NVDA']);
    fireEvent.click(within(screen.getByRole('dialog', { name: 'Alerts' })).getAllByRole('button', { name: 'Close' }).at(-1)!);
    fireEvent.click(screen.getByRole('button', { name: 'Alerts on for 1 of 2' }));
    expect(order()).toEqual(['AMD true', 'NVDA false']);
  });

  it('opens a named rule from the list and writes only the global strong-setup setting', async () => {
    const writes: unknown[] = [];
    vi.stubGlobal('fetch', async (_url: string, init: RequestInit) => {
      if (init.method === 'GET') return Response.json({ ok: true, preferences: { ...preferences, strongSetupAlerts: true } });
      writes.push(JSON.parse(String(init.body)));
      return Response.json({ ok: true });
    });
    watch();
    fireEvent.click(await screen.findByRole('button', { name: 'Alerts on for 1 of 2' }));
    const list = screen.getByRole('dialog', { name: 'Alerts' });
    // The list is drawn with the names that are off last, lower-case reasons, no Done and its own foot line.
    expect(within(list).getAllByRole('switch').map((toggle) => toggle.getAttribute('aria-checked'))).toEqual(['true', 'false']);
    expect(list.textContent).toContain('strong setup');
    expect(within(list).queryByRole('button', { name: 'Done' })).toBeNull();
    expect(within(list).getByText(/Tap a name to change what it alerts on\./)).toBeTruthy();
    fireEvent.click(within(list).getByRole('button', { name: /NVIDIA/ }));
    expect(screen.getByRole('dialog', { name: 'Alert me about NVIDIA' })).toBeTruthy();
    expect(screen.getByText('Score reaches 75 · all names')).toBeTruthy();
    const toggle = screen.getByRole('switch', { name: 'Strong setup' });
    fireEvent.click(toggle);
    await waitFor(() => expect(toggle.getAttribute('aria-checked')).toBe('false'));
    expect(writes).toEqual([{ preferences: { strongSetupAlerts: false } }]);
  });

  // A saved level that sends nothing looks the same as one that does, so the form says which it is.
  it.each([
    ['briefs only', { briefingsOnly: true }, {}, 'Lyra saves this price, but your account gets the daily reads only, so no alert will be sent.', false],
    ['paused', {}, { muteAll: true }, 'Lyra saves this price, but your alerts are paused, so no alert will be sent.', true],
    ['level alerts off', {}, { levelAlerts: false }, 'Lyra saves this price, but your price level alerts are off, so no alert will be sent.', true],
    ['alerts that do come', {}, {}, null, false],
    ['no mode chosen, when a level still sends', {}, { perStockPings: false }, null, false],
  ])('says it where a level is typed, even for the first name: %s', async (_name, account, prefs, words, link) => {
    const push = { activeSubscriptions: 1, vapidPublicKey: '', configured: false };
    const fetch = vi.fn(async () => Response.json({ ok: true, push, channels: [{ channelType: 'telegram', destination: '1', isVerified: true, isActive: true }], ...account, preferences: { ...preferences, ...prefs } }));
    vi.stubGlobal('fetch', fetch);
    const { container } = render(<WatchlistAlerts names={[]}><AddWatchRuleForm /></WatchlistAlerts>);
    await waitFor(() => expect(fetch).toHaveBeenCalled());
    await act(async () => {});
    const note = () => container.querySelector('[data-level-held]');
    expect(note()).toBeNull();
    fireEvent.change(container.querySelector('input[name="targetPrice"]')!, { target: { value: '150' } });
    if (words === null) return expect(note()).toBeNull();
    expect(note()?.textContent).toContain(words);
    expect(Boolean(note()?.querySelector('a[href="/account/notifications"]'))).toBe(link);
  });

  it('says it for the one name whose alerts are off, once that name is typed', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => Response.json({ ok: true, push: { activeSubscriptions: 1, vapidPublicKey: '', configured: false }, channels: [{ channelType: 'telegram', destination: '1', isVerified: true, isActive: true }], preferences: { ...preferences, mutedSymbols: ['nvda'] } })));
    const { container } = render(<WatchlistAlerts names={[]}><AddWatchRuleForm /></WatchlistAlerts>);
    await act(async () => {});
    const type = (name: string, value: string) => fireEvent.change(container.querySelector(`input[name="${name}"]`)!, { target: { value } });
    const note = () => container.querySelector('[data-level-held]');
    type('targetPrice', '150');
    type('symbol', 'NVD');
    expect(note()).toBeNull();
    type('symbol', 'nvda');
    await waitFor(() => expect(note()?.textContent).toContain('Lyra saves this price, but your alerts about this name are off, so no alert will be sent.'));
    expect(note()?.querySelector('a')).toBeNull();
  });
});
