/** @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { loadDeviceProfile } from '@/lib/preferences/device';
import { CheckInCard } from '../CheckInCard';

const store = new Map<string, string>();

beforeEach(() => {
  store.clear();
  vi.stubGlobal('fetch', vi.fn(async () => new Response('{}')));
  Object.defineProperty(window, 'localStorage', {
    configurable: true,
    value: { getItem: (key: string) => store.get(key) ?? null, setItem: (key: string, value: string) => void store.set(key, value), removeItem: (key: string) => void store.delete(key) },
  });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const visited = (sessions: number) => store.set('lyra.usage.v1', JSON.stringify({ sessions, firstSeen: new Date().toISOString() }));

describe('the check-in card', () => {
  it('stays away until the fifth visit or the first week', () => {
    visited(2);
    render(<CheckInCard />);
    expect(screen.queryByText('What would be useful from Lyra?')).toBeNull();
  });

  it('keeps the ticks, records the yes to notes, and never comes back', () => {
    visited(5);
    render(<CheckInCard />);
    fireEvent.click(screen.getByText('Things to look into on names I hold or watch'));
    fireEvent.click(screen.getByText('Done'));
    expect(loadDeviceProfile().checkIn?.ticks).toEqual(['look']);
    expect(loadDeviceProfile().answers.cues?.value).toBe('yes');
    cleanup();
    render(<CheckInCard />);
    expect(screen.queryByText('What would be useful from Lyra?')).toBeNull();
  });

  it('keeps both answers quiet, Not now first, so the Telegram card stays the one gradient button (revision 3)', () => {
    visited(5);
    render(<CheckInCard />);
    const buttons = screen.getAllByRole('button');
    expect(buttons.map((button) => button.textContent)).toEqual(['Not now', 'Done']);
    for (const button of buttons) expect(button.className).not.toContain('lyra-brand-gradient');
    // They share the card's width side by side.
    expect(buttons[0]!.parentElement!.className.split(/\s+/)).toEqual(expect.arrayContaining(['grid', 'grid-cols-2']));
  });

  it('Not now records no yes', () => {
    visited(5);
    render(<CheckInCard />);
    fireEvent.click(screen.getByText('Not now'));
    expect(loadDeviceProfile().checkIn?.ticks).toEqual([]);
    expect(loadDeviceProfile().answers.cues).toBeUndefined();
  });

  it('stays away on a second device when the account already answered', async () => {
    visited(5);
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ ok: true, stored: true, profile: { checkIn: { at: '2026-12-01T00:00:00Z', ticks: ['look'] } } }))));
    render(<CheckInCard />);
    await waitFor(() => expect(screen.queryByText('What would be useful from Lyra?')).toBeNull());
    expect(loadDeviceProfile().checkIn?.ticks).toEqual(['look']);
  });

  it('still asks a signed-out reader', async () => {
    visited(5);
    vi.stubGlobal('fetch', vi.fn(async () => new Response('{}', { status: 401 })));
    render(<CheckInCard />);
    expect(await screen.findByText('What would be useful from Lyra?')).toBeTruthy();
  });
});
