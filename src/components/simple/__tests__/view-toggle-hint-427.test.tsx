// @vitest-environment jsdom
/**
 * Row 427 (audit V4-035): the Simple / Full switch says once what each view holds. The note shows
 * until the reader closes it or picks a view, never again after, and not on the settings page.
 */
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { VIEW_HINT_SEEN_KEY, VIEW_HINT_SLOT_ID, ViewModeToggle } from '@/components/simple/ViewModeToggle';
import { installMemoryStorage } from '../../../../tests/setup/memory-storage';

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
beforeEach(() => installMemoryStorage());
afterEach(cleanup);

describe('the one-time note under Simple / Full', () => {
  it('says what Full adds, and closes for good on Got it', async () => {
    render(<ViewModeToggle mode="simple" />);
    const note = await screen.findByRole('note');
    expect(note.textContent).toContain('Full adds every research page, the detailed tables and a menu bar you can arrange');
    const ok = screen.getByRole('button', { name: 'Got it' });
    expect(ok.className).toContain('min-h-11');
    fireEvent.click(ok);
    expect(screen.queryByRole('note')).toBeNull();
    expect(window.localStorage.getItem(VIEW_HINT_SEEN_KEY)).toBe('1');
    cleanup();
    render(<ViewModeToggle mode="simple" />);
    expect(screen.queryByRole('note')).toBeNull();
  });

  it('closes when the reader picks a view', async () => {
    render(<ViewModeToggle mode="simple" />);
    await screen.findByRole('note');
    fireEvent.click(screen.getByRole('button', { name: /Full/ }));
    expect(screen.queryByRole('note')).toBeNull();
    expect(window.localStorage.getItem(VIEW_HINT_SEEN_KEY)).toBe('1');
  });

  it('is not shown where the switch is asked not to hint (the settings page)', () => {
    render(<ViewModeToggle mode="simple" hint={false} />);
    expect(screen.queryByRole('note')).toBeNull();
  });

  it('opens in the place the app shell keeps under the header, so it pushes the page down and covers nothing', async () => {
    const slot = document.createElement('div');
    slot.id = VIEW_HINT_SLOT_ID;
    document.body.appendChild(slot);
    try {
      render(<ViewModeToggle mode="simple" />);
      const note = await screen.findByRole('note');
      expect(slot.contains(note)).toBe(true);
      expect(note.className).not.toContain('absolute');
      fireEvent.click(screen.getByRole('button', { name: 'Got it' }));
      expect(slot.childElementCount).toBe(0);
    } finally {
      slot.remove();
    }
  });
});
