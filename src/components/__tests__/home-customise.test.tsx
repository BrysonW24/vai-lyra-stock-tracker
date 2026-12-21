// @vitest-environment jsdom
/**
 * Home's Customise sheet (14 Dec; founder, 13 Dec: "give the user the power to customize"). Renders
 * the real frame and presses the real buttons: remove, add, reorder and reset, saved on the device.
 */
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CommandLayout } from '@/components/CommandLayout';
import { COMMAND_LAYOUT_KEY, HOME_WIDGETS } from '@/lib/command-layout';
import { installMemoryStorage } from '../../../tests/setup/memory-storage';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: () => {}, refresh: () => {} }) }));

const IDS = ['markets-tape', 'book', 'watching', 'au-tape', 'goal-cockpit'];
const sections = IDS.map((id) => ({ id, node: <p>{`widget ${id}`}</p> }));
const drawn = () => [...document.querySelectorAll('[data-home-widgets] > [data-widget]')].map((cell) => cell.getAttribute('data-widget'));
const button = (name: string) => document.querySelector(`[role="dialog"] button[aria-label="${name}"]`) as HTMLButtonElement;
const saved = () => JSON.parse(window.localStorage.getItem(COMMAND_LAYOUT_KEY) ?? 'null');
const zone = (timeZone: string) =>
  vi.spyOn(Intl.DateTimeFormat.prototype, 'resolvedOptions').mockReturnValue({ timeZone } as Intl.ResolvedDateTimeFormatOptions);

beforeEach(() => {
  installMemoryStorage();
  zone('America/New_York');
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('Customise Home', () => {
  it('draws only the widgets that are on, and lists the rest to add under a plain heading', () => {
    render(<CommandLayout sections={sections} />);
    expect(drawn()).toEqual(['markets-tape', 'book', 'watching']);
    fireEvent.click(screen.getByText('Customise'));
    const dialog = document.querySelector('[role="dialog"]') as HTMLElement;
    expect(document.getElementById(dialog.getAttribute('aria-labelledby') ?? '')?.textContent).toBe('Customise Home');
    expect(screen.getByText('Saved on this device')).toBeTruthy();
    expect([...dialog.querySelectorAll('[data-on-widget]')].map((row) => row.getAttribute('data-on-widget'))).toEqual(['markets-tape', 'book', 'watching']);
    expect(dialog.querySelector('[data-widget-group="markets"] [data-off-widget="au-tape"]')?.textContent).toContain('Australia tape');
    expect(dialog.querySelector('[data-widget-group="money"] [data-off-widget="goal-cockpit"]')?.textContent).toContain('Your goal and cash');
  });

  it('lists what can be added group by group in the drawn order, names only but for two', () => {
    // Given in another order, as a page may: the list keeps its own.
    render(<CommandLayout sections={Object.keys(HOME_WIDGETS).reverse().map((id) => ({ id, node: <p>{id}</p> }))} />);
    fireEvent.click(screen.getByText('Customise'));
    const names = (group: string) => [...document.querySelectorAll(`[data-widget-group="${group}"] [data-off-widget] > span:not([aria-hidden])`)].map((name) => name.textContent).filter(Boolean);
    expect(names('markets')).toEqual([
      'Australia tape', 'World marketsBy region', 'Evening briefing', "Today's market story", "Australia's economy", 'Countdown to big dates',
      'Where government money went', 'Small companies with government backing', 'Themes running now', 'Daily brief',
    ]);
    expect(names('money')).toEqual(['Your goal and cash', 'Your holdings in depthTrend and spread', 'Names near your price levels', 'What to check next']);
    expect(names('setups')).toEqual([
      'Scores at a glance', 'Recent setup changes', 'Events that could move a name', 'Tip of the day', 'Practice trading', 'Finish setting up',
      'Prime setups', 'Ask Lyra', 'Date and weather',
    ]);
  });

  it('adds a widget at the foot, removes one, and saves both on the device', () => {
    render(<CommandLayout sections={sections} />);
    fireEvent.click(screen.getByText('Customise'));
    fireEvent.click(button('Add Your goal and cash'));
    expect(drawn()).toEqual(['markets-tape', 'book', 'watching', 'goal-cockpit']);
    fireEvent.click(button('Remove Your book'));
    expect(drawn()).toEqual(['markets-tape', 'watching', 'goal-cockpit']);
    expect(saved().hidden).toEqual(expect.arrayContaining(['book', 'au-tape']));
    expect(saved().hidden).not.toContain('goal-cockpit');
    // The removed widget is back in the add list, not lost.
    expect(button('Add Your book')).toBeTruthy();
  });

  it('moves a widget up and down with 44px buttons, and stops at each end', () => {
    render(<CommandLayout sections={sections} />);
    fireEvent.click(screen.getByText('Customise'));
    expect(button('Move Markets tape up').disabled).toBe(true);
    expect(button('Move Names you watch down').disabled).toBe(true);
    for (const name of ['Move Your book up', 'Move Your book down', 'Remove Your book']) {
      expect(button(name).className).toContain('h-11');
      expect(button(name).className).toContain('w-11');
    }
    fireEvent.click(button('Move Names you watch up'));
    expect(drawn()).toEqual(['markets-tape', 'watching', 'book']);
    fireEvent.click(button('Move Markets tape down'));
    expect(drawn()).toEqual(['watching', 'markets-tape', 'book']);
  });

  it('comes back as the reader left it, and Reset returns the default', () => {
    const first = render(<CommandLayout sections={sections} />);
    fireEvent.click(screen.getByText('Customise'));
    fireEvent.click(button('Remove Markets tape'));
    fireEvent.click(button('Move Names you watch up'));
    first.unmount();

    render(<CommandLayout sections={sections} />);
    expect(drawn()).toEqual(['watching', 'book']);
    fireEvent.click(screen.getByText('Customise'));
    fireEvent.click(screen.getByText('Reset'));
    expect(drawn()).toEqual(['markets-tape', 'book', 'watching']);
    expect(saved()).toBeNull();
  });

  it('groups the default laptop stacks and honours manual moves immediately', () => {
    vi.stubGlobal('matchMedia', (query: string) => ({ matches: query === '(min-width: 1100px)' }));
    const ids = ['markets-tape', 'book', 'watching', 'telegram', 'setups', 'movers', 'news-tape', 'coming-up', 'alerts'];
    const { container } = render(<CommandLayout sections={ids.map((id) => ({ id, node: <p>{id}</p> }))} />);
    const stack = (id: string) => Array.from(container.querySelector(`[data-widget="${id}"]`)!.parentElement!.children)
      .map((cell) => cell.getAttribute('data-widget'));
    expect(stack('book')).toEqual(['book', 'setups', 'coming-up', 'alerts']);
    expect(stack('watching')).toEqual(['watching', 'telegram', 'movers']);
    fireEvent.click(screen.getByText('Customise'));
    fireEvent.click(button('Move Names you watch up'));
    expect(drawn().slice(0, 4)).toEqual(['markets-tape', 'watching', 'book', 'telegram']);
  });

  it('turns the Australia tape on by default only for a reader in Australia', () => {
    zone('Australia/Sydney');
    render(<CommandLayout sections={sections} />);
    expect(drawn()).toEqual(['markets-tape', 'book', 'watching', 'au-tape']);
  });

  it('draws no empty box for a widget with nothing to show', () => {
    render(<CommandLayout sections={[{ id: 'book', node: null }, { id: 'watching', node: <p>watch</p> }]} />);
    expect(document.querySelector('[data-widget="book"]')?.className).toContain('empty:hidden');
    expect(document.querySelector('[data-widget="book"]')?.childNodes.length).toBe(0);
  });
});
