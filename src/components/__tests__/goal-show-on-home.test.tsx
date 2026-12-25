// @vitest-environment jsdom
/**
 * A saved goal and Home. The goal card is off Home until the reader adds it, so "/?goal=1" was the only place a saved
 * goal could be seen. After a save the card offers "Show it on Home": one press adds it, and it never adds itself.
 */
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CommandLayout } from '@/components/CommandLayout';
import { SimpleGoal } from '@/components/simple/SimpleGoal';
import { COMMAND_LAYOUT_KEY } from '@/lib/command-layout';
import { computeGoalProgress } from '@/lib/goal';
import { installMemoryStorage } from '../../../tests/setup/memory-storage';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: () => {}, refresh: () => {} }) }));

const IDS = ['markets-tape', 'book', 'watching', 'goal-cockpit'];
const ASKED = { id: 'goal-cockpit', missing: 'Your goal could not load' };
const goal = computeGoalProgress({ equity: 0, investedBasis: 0, currency: 'AUD', cashAvailable: 0, targetAmount: null });
const card = (signedIn: boolean, editing: boolean) => (
  <SimpleGoal goal={goal} actions={[]} currency="AUD" bookValue={0} cash={0} isEmptyState noHoldings editing={editing} canSetTarget={signedIn} noTarget={signedIn ? undefined : 'signed-out'} />
);
const home = ({ signedIn = true, asked = true }: { signedIn?: boolean; asked?: boolean } = {}) =>
  render(
    <CommandLayout
      sections={IDS.map((id) => ({ id, node: id === 'goal-cockpit' ? card(signedIn, asked) : <p>{`card ${id}`}</p> }))}
      asked={asked ? ASKED : undefined}
    />,
  );
const saved = () => JSON.parse(window.localStorage.getItem(COMMAND_LAYOUT_KEY) ?? 'null') as { order: string[]; hidden: string[] } | null;
const offer = () => screen.queryByRole('button', { name: 'Show it on Home' });
const inGrid = () => [...document.querySelectorAll('[data-home-widgets] [data-widget]')].map((cell) => cell.getAttribute('data-widget'));

async function saveGoal() {
  fireEvent.change(screen.getByRole('textbox', { name: 'Your goal amount' }), { target: { value: '50000' } });
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));
  await waitFor(() => expect(screen.queryByRole('textbox', { name: 'Your goal amount' })).toBeNull());
}

beforeEach(() => {
  installMemoryStorage();
  vi.stubGlobal('fetch', vi.fn(async () => ({ json: async () => ({ ok: true }) })));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('Show it on Home, after a goal is saved', () => {
  it('is not offered before the save, and saving alone never changes Home', async () => {
    home();
    expect(offer()).toBeNull();
    await saveGoal();
    expect(offer()).not.toBeNull();
    expect(saved()).toBeNull();
  });

  it('one press adds the card, says so where it was pressed, and the next plain visit has it', async () => {
    home();
    await saveGoal();
    fireEvent.click(offer()!);

    expect(offer()).toBeNull();
    const words = screen.getByText('On your Home');
    // The card has not moved away from the reader, and is drawn once.
    expect(words.closest('[data-asked]')).not.toBeNull();
    expect(document.querySelectorAll('#goal')).toHaveLength(1);
    expect(document.activeElement).toBe(words);
    expect(saved()?.hidden).not.toContain('goal-cockpit');

    cleanup();
    home({ asked: false });
    expect(inGrid()).toContain('goal-cockpit');
    expect(screen.queryByText('On your Home')).toBeNull();
  });

  it('leaves the reader’s other cards as they were', async () => {
    window.localStorage.setItem(COMMAND_LAYOUT_KEY, JSON.stringify({ order: ['watching', 'book', 'markets-tape', 'goal-cockpit'], hidden: ['book', 'goal-cockpit'], seen: IDS, bookFirst: true }));
    home();
    await saveGoal();
    fireEvent.click(offer()!);
    expect(saved()?.order).toEqual(['watching', 'book', 'markets-tape', 'goal-cockpit']);
    expect(saved()?.hidden).toEqual(['book']);
  });

  it('is not offered when the card is already on Home', async () => {
    window.localStorage.setItem(COMMAND_LAYOUT_KEY, JSON.stringify({ order: IDS, hidden: [], seen: IDS, bookFirst: true }));
    home();
    await saveGoal();
    expect(offer()).toBeNull();
    expect(screen.queryByText('On your Home')).toBeNull();
  });

  it('is not offered when the save fails, or when the goal is cleared', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => ({ json: async () => ({ ok: false, error: 'Could not save.' }) })));
    home();
    fireEvent.change(screen.getByRole('textbox', { name: 'Your goal amount' }), { target: { value: '50000' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByText('Could not save.')).toBeTruthy();
    expect(offer()).toBeNull();

    cleanup();
    vi.stubGlobal('fetch', vi.fn(async () => ({ json: async () => ({ ok: true }) })));
    render(
      <CommandLayout
        sections={[{ id: 'goal-cockpit', node: <SimpleGoal goal={goal} actions={[]} currency="AUD" bookValue={0} cash={0} isEmptyState editing canSetTarget currentTarget={50_000} /> }]}
        asked={ASKED}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Clear goal' }));
    await waitFor(() => expect(screen.queryByRole('textbox', { name: 'Your goal amount' })).toBeNull());
    expect(offer()).toBeNull();
  });

  it('asks a visitor looking around to sign in: nothing can be saved, so nothing is offered', () => {
    home({ signedIn: false });
    expect(screen.getAllByText('Sign in to set a goal').length).toBeGreaterThan(0);
    expect(screen.queryByRole('textbox', { name: 'Your goal amount' })).toBeNull();
    expect(offer()).toBeNull();
  });
});
