// @vitest-environment jsdom
/**
 * Home on a laptop, as revision 3's laptop frame draws it: the Markets tape across the top, two
 * stacks side by side (the book side on the left, the watch side on the right), then the News and
 * Australia tapes across the foot. A phone keeps one column in the reader's own order.
 */
import { cleanup, render, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CommandLayout } from '@/components/CommandLayout';
import { homeStacks } from '@/lib/command-layout';
import { installMemoryStorage } from '../../../tests/setup/memory-storage';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: () => {}, refresh: () => {} }) }));

const DEFAULT_ON = ['markets-tape', 'book', 'needs-you', 'watching', 'telegram', 'setups', 'movers', 'news-tape', 'coming-up', 'alerts', 'au-tape'];
const sections = DEFAULT_ON.map((id) => ({ id, node: <p>{`widget ${id}`}</p> }));
const ids = (selector: string) => [...document.querySelectorAll(selector)].map((cell) => cell.getAttribute('data-widget'));

function screenWidth(wide: boolean) {
  Object.defineProperty(window, 'matchMedia', {
    configurable: true,
    value: (query: string) => ({ matches: wide && query === '(min-width: 1100px)', addEventListener: () => {}, removeEventListener: () => {} }),
  });
}

beforeEach(() => {
  installMemoryStorage();
  vi.spyOn(Intl.DateTimeFormat.prototype, 'resolvedOptions').mockReturnValue({ timeZone: 'Australia/Sydney' } as Intl.ResolvedDateTimeFormatOptions);
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  Reflect.deleteProperty(window, 'matchMedia');
});

describe('Home on a laptop', () => {
  it('puts the tapes across, the book side on the left and the watch side on the right', () => {
    expect(homeStacks(DEFAULT_ON)).toEqual({
      top: ['markets-tape'],
      left: ['book', 'needs-you', 'setups', 'coming-up', 'alerts'],
      right: ['watching', 'telegram', 'movers'],
      bottom: ['news-tape', 'au-tape'],
    });
  });

  it('sends a widget with no side of its own to the shorter stack, and a wide one after the stacks to the foot', () => {
    expect(homeStacks(['news-tape', 'book', 'market-story', 'economy', 'daily-brief', 'unknown-board'])).toEqual({
      top: ['news-tape'],
      left: ['book', 'economy'],
      right: ['market-story'],
      bottom: ['daily-brief', 'unknown-board'],
    });
  });

  it('draws the two stacks from 1100px', async () => {
    screenWidth(true);
    render(<CommandLayout sections={sections} />);
    await waitFor(() => expect(document.querySelector('[data-home-wide]')).not.toBeNull());
    expect(ids('[data-home-wide] > [data-widget]')).toEqual(['markets-tape', 'news-tape', 'au-tape']);
    // Needs you, on Home by default since 18 Dec, sits under the book instead of dropping out.
    expect(ids('[data-home-stack="left"] > [data-widget]')).toEqual(['book', 'needs-you', 'setups', 'coming-up', 'alerts']);
    expect(ids('[data-home-stack="right"] > [data-widget]')).toEqual(['watching', 'telegram', 'movers']);
    // 12px between cards, down a stack and between rows; 16px between the two columns (Lyra-check-a, 21 Dec).
    const grid = document.querySelector('[data-home-widgets]')!.className.split(' ');
    expect(grid).toEqual(expect.arrayContaining(['gap-3', 'min-[1100px]:gap-x-4']));
    expect(grid).not.toContain('min-[1100px]:gap-4');
    for (const stack of document.querySelectorAll('[data-home-stack]')) expect(stack.className.split(' ')).toContain('gap-3');
  });

  it('keeps one column in the reader order on a phone', async () => {
    screenWidth(false);
    render(<CommandLayout sections={sections} />);
    await waitFor(() => expect(ids('[data-home-widgets] > [data-widget]')).toContain('au-tape'));
    expect(document.querySelector('[data-home-wide]')).toBeNull();
    expect(ids('[data-home-widgets] > [data-widget]')).toEqual(DEFAULT_ON);
  });
});
