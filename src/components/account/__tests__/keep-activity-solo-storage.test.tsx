// @vitest-environment jsdom
/**
 * Solo's Suggestions card when this browser will not keep a change: the switch stays where it was and Try again is
 * offered, and a delete that did not happen is never called Deleted.
 */
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/supabase/client', () => ({ isSupabaseConfigured: () => false }));

import { KeepActivitySwitch } from '../KeepActivitySwitch';

const KEPT = 'lyra.recent.tickers.v1';
const OFF = 'lyra.recent.off';
let items: Map<string, string>;
/** While true the browser refuses every change, as a locked-down or full one does. Reads still answer. */
let refuses: boolean;

beforeEach(() => {
  items = new Map();
  refuses = false;
  const change = (apply: () => void) => {
    if (refuses) throw new Error('refused');
    apply();
  };
  const storage = {
    get length() {
      return items.size;
    },
    clear: () => change(() => items.clear()),
    getItem: (key: string) => items.get(key) ?? null,
    key: (index: number) => [...items.keys()][index] ?? null,
    removeItem: (key: string) => change(() => void items.delete(key)),
    setItem: (key: string, value: string) => change(() => void items.set(key, String(value))),
  } satisfies Storage;
  Object.defineProperty(window, 'localStorage', { value: storage, configurable: true });
});
afterEach(cleanup);

const theSwitch = () => screen.getByRole('switch', { name: /Keep the tickers I open and search/ });
const deleteIt = () => {
  fireEvent.click(screen.getByRole('button', { name: 'Delete what was kept' }));
  fireEvent.click(screen.getByRole('button', { name: 'Tap again to delete it' }));
};

describe('Solo keeps a change, or says it did not', () => {
  it('leaves the switch on and offers Try again when switching off was not kept', async () => {
    const onUnsaved = vi.fn();
    render(<KeepActivitySwitch onUnsaved={onUnsaved} />);
    expect(theSwitch().getAttribute('aria-checked')).toBe('true');
    refuses = true;
    fireEvent.click(theSwitch());
    expect(await screen.findByRole('button', { name: 'Try again' })).toBeTruthy();
    expect(theSwitch().getAttribute('aria-checked')).toBe('true');
    expect(screen.queryByText('New keeping has stopped.')).toBeNull();
    expect(onUnsaved).toHaveBeenLastCalledWith(true);

    refuses = false;
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('New keeping has stopped.')).toBeTruthy();
    expect(items.get(OFF)).toBe('1');
    expect(onUnsaved).toHaveBeenLastCalledWith(false);
    expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull();
  });

  it('says a delete did not happen when what was kept is still there, and Deleted when it is gone', async () => {
    items.set(KEPT, '[]');
    render(<KeepActivitySwitch />);
    refuses = true;
    deleteIt();
    expect(await screen.findByText('That did not delete.')).toBeTruthy();
    expect(screen.getByText('Try again.')).toBeTruthy();
    expect(screen.queryByText('Deleted.')).toBeNull();
    expect(items.has(KEPT)).toBe(true);

    refuses = false;
    deleteIt();
    expect(await screen.findByText('Deleted.')).toBeTruthy();
    expect(items.has(KEPT)).toBe(false);
  });
});
