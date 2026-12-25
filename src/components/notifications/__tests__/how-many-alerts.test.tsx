// @vitest-environment jsdom
/**
 * More or Fewer in place of a score to set (v3 review, around the core, 4). The rule that matters: nobody's
 * alerts change unless they press a button themselves. The typed score this replaces (row 515) is gone, and its
 * test of malformed drafts with it: there is no box left to type in.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { DEFAULT_NOTIFICATION_PREFERENCES } from '@/lib/notifications/types';
import { FEWER_FLOOR, floorFor, howMany, howManySends, MORE_FLOOR } from '@/components/notifications/how-many';
import { PushNotificationSetup } from '../PushNotificationSetup';

beforeEach(() => {
  const stored = new Map<string, string>();
  Object.defineProperty(window, 'localStorage', {
    value: { getItem: (key: string) => stored.get(key) ?? null, setItem: (key: string, value: string) => stored.set(key, value) },
    configurable: true,
  });
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener() {}, removeEventListener() {} }));
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

/** An account with this floor saved; `patches` is everything the screen wrote back. */
function account(minRelevanceScore: number) {
  const patches: Array<Record<string, unknown>> = [];
  vi.stubGlobal('fetch', async (_url: string, init?: RequestInit) => {
    if (init?.method === 'PATCH') {
      patches.push((JSON.parse(init.body as string) as { preferences: Record<string, unknown> }).preferences);
      return new Response('{"ok":true}');
    }
    return new Response(JSON.stringify({ ok: true, preferences: { ...DEFAULT_NOTIFICATION_PREFERENCES, minRelevanceScore }, snoozedUntil: null }));
  });
  return patches;
}

const openSheet = async () => {
  await screen.findByRole('button', { name: 'On' });
  const row = screen.getByRole('button', { name: /^How many/ });
  await waitFor(() => expect(row.matches(':disabled')).toBe(false));
  fireEvent.click(row);
  return row;
};
const save = () => fireEvent.click(screen.getAllByRole('button', { name: 'Save preferences' })[0]!);
const chosen = () => screen.getAllByRole('radio').filter((radio) => (radio as HTMLInputElement).checked).map((radio) => radio.getAttribute('aria-labelledby') && document.getElementById(radio.getAttribute('aria-labelledby')!)?.textContent);

describe('the two floors', () => {
  it('More is the score the app calls worth watching', () => {
    expect(MORE_FLOOR).toBe(60);
    expect(howMany(60)).toBe('more');
    expect(howManySends('more', 60)).toBe('Setups scoring 60 or more, and smaller price moves too');
  });

  it('Fewer is the strong score, and says it drops smaller price moves as well as setups', () => {
    expect(FEWER_FLOOR).toBe(75);
    expect(howMany(75)).toBe('fewer');
    expect(howManySends('fewer', 75)).toBe('Strong setups, 75 or more, and bigger price moves');
  });

  it('any other number is the reader own, and picking it saves that same number', () => {
    for (const floor of [0, 40, 55, 100]) {
      expect(howMany(floor)).toBe('own');
      expect(floorFor('own', floor)).toBe(floor);
    }
    expect(howManySends('own', 55)).toBe('Alerts scoring 55 or more, as it is set now');
  });

  it('the number the app shows before anything is saved is neither, so it is never moved', () => {
    expect(howMany(DEFAULT_NOTIFICATION_PREFERENCES.minRelevanceScore)).toBe('own');
  });
});

describe('an account nobody touches', () => {
  it.each([40, 55, 60, 75])('writes nothing when the page is opened, the sheet looked at and Save pressed (saved %i)', async (floor) => {
    const patches = account(floor);
    render(<PushNotificationSetup />);
    await openSheet();
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    save();
    expect(await screen.findByText('No changes to save.')).toBeTruthy();
    expect(patches).toEqual([]);
  });

  it('shows a saved number that is neither as Your own, with the number, and offers it in the sheet', async () => {
    account(55);
    render(<PushNotificationSetup />);
    const row = await openSheet();
    expect(row.textContent).toContain('Your own');
    expect(row.textContent).toContain('Alerts scoring 55 or more, as it is set now');
    expect(screen.getAllByRole('radio')).toHaveLength(3);
    expect(chosen()).toEqual(['Your own']);
  });

  it('offers only More and Fewer to a reader on one of them', async () => {
    account(75);
    render(<PushNotificationSetup />);
    const row = await openSheet();
    expect(row.textContent).toContain('Fewer');
    expect(screen.getAllByRole('radio')).toHaveLength(2);
    expect(chosen()).toEqual(['Fewer']);
    expect(screen.getByText('Price levels you set and risk alerts come either way.')).toBeTruthy();
  });
});

describe('a reader who picks', () => {
  it('saves 60 for More, and only once Save is pressed', async () => {
    const patches = account(75);
    render(<PushNotificationSetup />);
    await openSheet();
    fireEvent.click(screen.getByRole('radio', { name: 'More' }));
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    expect(patches).toEqual([]);
    save();
    await waitFor(() => expect(patches).toHaveLength(1));
    expect(patches[0]).toEqual({ minRelevanceScore: 60 });
  });

  it('saves 75 for Fewer, and only once Save is pressed', async () => {
    const patches = account(60);
    render(<PushNotificationSetup />);
    await openSheet();
    fireEvent.click(screen.getByRole('radio', { name: 'Fewer' }));
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    expect(patches).toEqual([]);
    save();
    await waitFor(() => expect(patches).toHaveLength(1));
    expect(patches[0]).toEqual({ minRelevanceScore: 75 });
  });

  it('can go back to their own number before saving, and then nothing is written', async () => {
    const patches = account(55);
    render(<PushNotificationSetup />);
    await openSheet();
    fireEvent.click(screen.getByRole('radio', { name: 'More' }));
    expect(screen.getAllByRole('radio')).toHaveLength(3);
    fireEvent.click(screen.getByRole('radio', { name: 'Your own' }));
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    save();
    expect(await screen.findByText('No changes to save.')).toBeTruthy();
    expect(patches).toEqual([]);
  });
});
