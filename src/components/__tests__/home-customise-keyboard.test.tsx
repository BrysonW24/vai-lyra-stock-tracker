// @vitest-environment jsdom
/**
 * Customise Home by keyboard (home-customise.html): a pressed button that moves or leaves hands focus
 * to the next sensible control instead of dropping it on the page, every control is a 44px button,
 * and opening and closing the sheet never changes a saved layout.
 */
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CommandLayout } from '@/components/CommandLayout';
import { COMMAND_LAYOUT_KEY, LEGACY_COMMAND_LAYOUT_KEY } from '@/lib/command-layout';
import { installMemoryStorage } from '../../../tests/setup/memory-storage';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: () => {}, refresh: () => {} }) }));

const IDS = ['markets-tape', 'book', 'watching', 'au-tape', 'goal-cockpit'];
const sections = IDS.map((id) => ({ id, node: <p>{`widget ${id}`}</p> }));
const button = (name: string) => document.querySelector(`[role="dialog"] button[aria-label="${name}"]`) as HTMLButtonElement;
const focused = () => (document.activeElement as HTMLElement | null)?.getAttribute('aria-label') ?? document.activeElement?.textContent;
const openSheet = () => fireEvent.click(screen.getByText('Customise'));

beforeEach(() => {
  installMemoryStorage();
  vi.spyOn(Intl.DateTimeFormat.prototype, 'resolvedOptions').mockReturnValue({ timeZone: 'America/New_York' } as Intl.ResolvedDateTimeFormatOptions);
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('opening Customise', () => {
  it('never changes a saved layout, closed by Done, by Close or by Escape', () => {
    const saved = JSON.stringify({ order: ['watching', 'book', 'markets-tape', 'au-tape', 'goal-cockpit'], hidden: ['au-tape'], seen: ['watching', 'book'] });
    window.localStorage.setItem(COMMAND_LAYOUT_KEY, saved);
    render(<CommandLayout sections={sections} />);
    openSheet();
    fireEvent.click(screen.getByText('Done'));
    openSheet();
    fireEvent.click(button('Close'));
    openSheet();
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(window.localStorage.getItem(COMMAND_LAYOUT_KEY)).toBe(saved);
  });

  it('leaves an old saved layout where it is until the reader changes something', () => {
    const legacy = JSON.stringify({ order: ['book', 'watching'], hidden: [] });
    window.localStorage.setItem(LEGACY_COMMAND_LAYOUT_KEY, legacy);
    render(<CommandLayout sections={sections} />);
    openSheet();
    fireEvent.click(screen.getByText('Done'));
    expect(window.localStorage.getItem(LEGACY_COMMAND_LAYOUT_KEY)).toBe(legacy);
    expect(window.localStorage.getItem(COMMAND_LAYOUT_KEY)).toBeNull();
  });
});

describe('Customise by keyboard', () => {
  it('keeps focus on a row that moves, and hands it to the other arrow at the end of the list', () => {
    render(<CommandLayout sections={sections} />);
    openSheet();
    fireEvent.click(button('Move Names you watch up'));
    expect(focused()).toBe('Move Names you watch up');
    fireEvent.click(button('Move Names you watch up'));
    // Now first: up is greyed, so focus moves to its down arrow.
    expect(button('Move Names you watch up').disabled).toBe(true);
    expect(focused()).toBe('Move Names you watch down');
    // Watching, Markets tape, Your portfolio: one step down puts Markets tape last.
    fireEvent.click(button('Move Markets tape down'));
    expect(focused()).toBe('Move Markets tape up');
  });

  it('after a remove, focuses the next row, and the widget in Add a widget once Home is empty', () => {
    render(<CommandLayout sections={sections} />);
    openSheet();
    fireEvent.click(button('Remove Markets tape'));
    expect(focused()).toBe('Remove Your portfolio');
    fireEvent.click(button('Remove Names you watch'));
    expect(focused()).toBe('Remove Your portfolio');
    fireEvent.click(button('Remove Your portfolio'));
    expect(focused()).toBe('Add Your portfolio');
  });

  it('after an add, focuses the next widget to add, and Done once everything is on', () => {
    render(<CommandLayout sections={sections} />);
    openSheet();
    fireEvent.click(button('Add Australia tape'));
    expect(focused()).toBe('Add Your goal and cash');
    fireEvent.click(button('Add Your goal and cash'));
    expect(document.activeElement?.textContent).toBe('Done');
  });

  it('makes every control a 44px button, with up and down quiet and remove and add boxed', () => {
    render(<CommandLayout sections={sections} />);
    openSheet();
    const dialog = document.querySelector('[role="dialog"]') as HTMLElement;
    for (const control of dialog.querySelectorAll('[data-on-widget] button, [data-off-widget] button')) {
      expect(control.tagName).toBe('BUTTON');
      expect(control.className).toMatch(/\bh-11\b/);
      expect(control.className).toMatch(/\bw-11\b/);
    }
    expect(button('Move Your portfolio up').className).not.toMatch(/\bborder\b/);
    expect(button('Move Your portfolio down').className).not.toMatch(/\bborder\b/);
    expect(button('Remove Your portfolio').className).toMatch(/\bborder\b/);
    expect(button('Add Australia tape').className).toMatch(/\bborder\b/);
  });
});
