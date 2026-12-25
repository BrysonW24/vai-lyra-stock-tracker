// @vitest-environment jsdom
/**
 * The two Customise states home-customise.html draws at the ends: everything removed leaves a card on
 * Home ("Nothing is on Home." and one button that opens the sheet), and everything added keeps the Add
 * a widget heading with "Everything is on Home." under it.
 */
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CommandLayout } from '@/components/CommandLayout';
import { installMemoryStorage } from '../../../tests/setup/memory-storage';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: () => {}, refresh: () => {} }) }));

const IDS = ['markets-tape', 'book', 'watching', 'goal-cockpit'];
const sections = IDS.map((id) => ({ id, node: <p>{`widget ${id}`}</p> }));
const dialog = () => document.querySelector('[role="dialog"]') as HTMLElement | null;
const press = (name: string) => fireEvent.click(dialog()!.querySelector(`button[aria-label="${name}"]`) as HTMLButtonElement);
const onRows = () => [...dialog()!.querySelectorAll('[data-on-widget]')].map((row) => row.getAttribute('data-on-widget'));

beforeEach(() => {
  installMemoryStorage();
  vi.spyOn(Intl.DateTimeFormat.prototype, 'resolvedOptions').mockReturnValue({ timeZone: 'America/New_York' } as Intl.ResolvedDateTimeFormatOptions);
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('Customise Home at its ends', () => {
  it('everything removed: the sheet and Home both say Nothing is on Home, and Add a widget opens the sheet', () => {
    render(<CommandLayout sections={sections} />);
    expect(document.querySelector('[data-home-empty]')).toBeNull();
    // While there are cards, the foot of the page starts below the first screen; with none, no empty screen is left.
    expect(document.querySelector('[data-home-widgets]')!.className).toMatch(/min-h-/);
    fireEvent.click(screen.getByText('Customise'));
    for (const remove of [...dialog()!.querySelectorAll('button[aria-label^="Remove "]')]) fireEvent.click(remove);
    expect(onRows()).toEqual([]);
    expect(dialog()!.textContent).toContain('Nothing is on Home.');
    expect(dialog()!.textContent).not.toContain('Add a widget below');
    fireEvent.click(screen.getByText('Done'));

    expect(document.querySelectorAll('[data-home-widgets] > [data-widget]')).toHaveLength(0);
    const empty = document.querySelector('[data-home-empty]') as HTMLElement;
    expect(document.querySelector('[data-home-widgets]')!.className).not.toMatch(/min-h-/);
    expect(empty.textContent).toContain('Nothing is on Home.');
    // Queried by selector: the time-zone stub above stops getByRole from reading styles in jsdom.
    fireEvent.click(empty.querySelector('button') as HTMLButtonElement);
    expect(empty.querySelector('button')!.textContent?.trim()).toBe('Add a widget');
    expect(document.getElementById(dialog()?.getAttribute('aria-labelledby') ?? '')?.textContent).toBe('Customise Home');
    press('Add Your portfolio');
    expect(document.querySelector('[data-home-empty]')).toBeNull();
  });

  it('everything added: the Add a widget heading stays, with Everything is on Home under it', () => {
    render(<CommandLayout sections={sections} />);
    fireEvent.click(screen.getByText('Customise'));
    expect(dialog()!.textContent).not.toContain('Everything is on Home.');
    for (const row of [...dialog()!.querySelectorAll('[data-off-widget] button')]) fireEvent.click(row);
    expect(dialog()!.querySelector('[data-off-widget]')).toBeNull();
    expect(dialog()!.querySelector('#home-widgets-add')!.textContent).toBe('Add a widget');
    expect(dialog()!.textContent).toContain('Everything is on Home.');
    expect(document.querySelector('[data-home-empty]')).toBeNull();
  });
});
