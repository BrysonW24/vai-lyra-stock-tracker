// @vitest-environment jsdom
/**
 * Home on a laptop: Your book and Needs you side by side first (24 Dec), the Markets tape across under them, two
 * stacks side by side (the book side on the left, the watch side on the right), then the News and
 * Australia tapes across the foot. A phone keeps one column in the reader's own order.
 */
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CommandLayout } from '@/components/CommandLayout';
import { COMMAND_LAYOUT_KEY, OLD_DEFAULT_ORDER, heldFromFirstRow, homeStacks, saveCommandLayout, stacksThenRest } from '@/lib/command-layout';
import { installMemoryStorage } from '../../../tests/setup/memory-storage';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: () => {}, refresh: () => {} }) }));

const DEFAULT_ON = ['book', 'needs-you', 'markets-tape', 'watching', 'telegram', 'setups', 'movers', 'news-tape', 'coming-up', 'alerts', 'au-tape'];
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
  it('leads with the book and what needs you, then the tapes across, the setups side on the left and the watch side on the right', () => {
    expect(homeStacks(DEFAULT_ON)).toEqual({
      lead: ['book', 'needs-you'],
      top: ['markets-tape'],
      left: ['telegram', 'setups', 'coming-up', 'alerts'],
      right: ['watching', 'movers'],
      bottom: ['news-tape', 'au-tape'],
    });
  });

  it('with Ones to watch third, ahead of the tapes: the first row is still the two, the tapes run across, and it heads the left stack', () => {
    // Lyra's order since 25 Dec: your money, what needs you, the opportunities, then the market.
    const ORDER = ['book', 'needs-you', 'setups', 'markets-tape', 'market-map', 'watching', 'telegram', 'movers', 'news-tape', 'coming-up', 'alerts', 'au-tape'];
    expect(homeStacks(ORDER)).toEqual({
      lead: ['book', 'needs-you'],
      top: ['markets-tape', 'market-map'],
      left: ['setups', 'telegram', 'coming-up', 'alerts'],
      right: ['watching', 'movers'],
      bottom: ['news-tape', 'au-tape'],
    });
    // The stacks hold for the whole of that order, so a laptop draws two level columns and no rows of two.
    const wide = stacksThenRest(ORDER, ORDER)!;
    expect(wide.pairs).toEqual([]);
    expect(wide.rest).toEqual([]);
    expect(wide.stacks.left[0]).toBe('setups');
    // With the tapes off, three narrow cards open the page and nothing wide follows them at once: rows of two, the first still the two.
    const off = stacksThenRest(ORDER.filter((id) => id !== 'markets-tape' && id !== 'market-map'), ORDER)!;
    expect(off.pairs[0]).toEqual(['book', 'needs-you']);
  });

  it('before the app starts, Ones to watch is held from the first row, so it never takes half of Your portfolio\'s', () => {
    expect(heldFromFirstRow(['book', 'needs-you', 'setups', 'markets-tape', 'watching'])).toBe('setups');
    // A tape third runs across on its own, and with Next for you off the two that are left share the row.
    expect(heldFromFirstRow(['book', 'needs-you', 'markets-tape', 'setups'])).toBeNull();
    expect(heldFromFirstRow(['book', 'setups', 'markets-tape'])).toBeNull();
    expect(heldFromFirstRow([])).toBeNull();
  });

  it('a reader who saved the order of before 25 Dec keeps it: Ones to watch counts as theirs to place, so the columns give way to their own order', () => {
    // What this reader gets today, written down so a change to it is seen. Their first row and tapes are as before. Ones to
    // watch sits where they left it, which is no longer Lyra's place for it, so from that card on Home is in their order,
    // and the two cards above it share a row in place of the two columns.
    const ORDER = ['book', 'needs-you', 'setups', 'markets-tape', 'market-map', 'watching', 'telegram', 'movers', 'news-tape', 'coming-up', 'alerts', 'au-tape'];
    const SAVED = ['book', 'needs-you', 'markets-tape', 'market-map', 'watching', 'telegram', 'setups', 'movers', 'news-tape', 'coming-up', 'alerts', 'au-tape'];
    expect(stacksThenRest(SAVED, ORDER)).toEqual({
      stacks: { lead: ['book', 'needs-you'], top: ['markets-tape', 'market-map'], left: [], right: [], bottom: [] },
      pairs: [['watching', 'telegram']],
      rest: ['setups', 'movers', 'news-tape', 'coming-up', 'alerts', 'au-tape'],
    });
  });

  it("puts every card of today's Home in the column that ends level: what moved your portfolio on the left, the markets by region on the right", () => {
    // The page's own order. With what moved it on the left the columns end about 160px apart for a reader who owns something, without it about 480px.
    const TODAY = ['book', 'needs-you', 'setups', 'markets-tape', 'market-map', 'moved', 'watching', 'telegram', 'world', 'movers', 'new-this-week', 'themes-week', 'news-tape', 'coming-up', 'alerts', 'au-tape'];
    expect(stacksThenRest(TODAY, TODAY)).toEqual({
      stacks: {
        lead: ['book', 'needs-you'],
        top: ['markets-tape', 'market-map'],
        left: ['setups', 'moved', 'telegram', 'coming-up', 'alerts'],
        right: ['watching', 'world', 'movers', 'new-this-week'],
        bottom: ['themes-week', 'news-tape', 'au-tape'],
      },
      pairs: [],
      rest: [],
    });
  });

  it('sends a widget with no side of its own to the shorter stack, and a wide one after the stacks to the foot', () => {
    expect(homeStacks(['news-tape', 'book', 'market-story', 'economy', 'daily-brief', 'unknown-board'])).toEqual({
      lead: [],
      top: ['news-tape'],
      left: ['book', 'economy'],
      right: ['market-story'],
      bottom: ['daily-brief', 'unknown-board'],
    });
  });

  describe('after a change in Customise', () => {
    const KNOWN = [...DEFAULT_ON, 'world', 'evening-briefing', 'scores'];
    const after = (shown: string[]) => stacksThenRest(shown, KNOWN);
    const lyras = homeStacks(DEFAULT_ON);

    it('keeps the two stacks when a card is added, with the added ones after them in the order they were added', () => {
      expect(after([...DEFAULT_ON, 'evening-briefing'])).toEqual({ stacks: lyras, pairs: [], rest: ['evening-briefing'] });
      expect(after([...DEFAULT_ON, 'scores', 'evening-briefing', 'world'])).toEqual({ stacks: lyras, pairs: [], rest: ['scores', 'evening-briefing', 'world'] });
    });

    const off = (...gone: string[]) => after(DEFAULT_ON.filter((id) => !gone.includes(id)));

    it('draws rows of two of about one height when one of its cards is taken off, and the one left over has a row to itself', () => {
      const watch = ['watching', 'coming-up'];
      const notes = ['telegram', 'alerts'];
      const names = ['setups', 'movers'];
      expect(['watching', 'coming-up', 'telegram', 'alerts', 'setups', 'movers'].map((id) => off(id)!.pairs)).toEqual([
        [notes, names, ['coming-up']],
        [['watching'], notes, names],
        [watch, names, ['alerts']],
        [watch, ['telegram'], names],
        [watch, notes, ['movers']],
        [watch, notes, ['setups']],
      ]);
      expect(off('movers')!.stacks).toEqual({ ...lyras, left: [], right: [] });
    });

    it('keeps the rows when the card is put back, which adds it at the end', () => {
      const without = DEFAULT_ON.filter((id) => id !== 'movers');
      expect(after([...without, 'movers'])).toEqual({ ...after(without)!, rest: ['movers'] });
    });

    it('keeps the two stacks when only a tape under them is taken off', () => {
      expect(off('news-tape')).toEqual({ stacks: { ...lyras, bottom: ['au-tape'] }, pairs: [], rest: [] });
    });

    it('opens on the book and what needs you when the Markets tape is off, so the book is never beside a far shorter card', () => {
      expect(off('markets-tape')!.pairs[0]).toEqual(['book', 'needs-you']);
      expect(off('markets-tape', 'needs-you')!.pairs[0]).toEqual(['book']);
    });

    it("draws the reader's own order from the first card they moved", () => {
      expect(after(['movers', ...DEFAULT_ON.filter((id) => id !== 'movers')])).toBeNull();
      const tapeUp = ['book', 'needs-you', 'markets-tape', 'watching', 'telegram', 'setups', 'news-tape', 'movers', 'coming-up', 'alerts', 'au-tape'];
      expect(after(tapeUp)).toEqual({ stacks: { ...lyras, left: [], right: [], bottom: ['news-tape'] }, pairs: [['watching', 'telegram'], ['setups']], rest: ['movers', 'coming-up', 'alerts', 'au-tape'] });
    });

    it('places every card once, in stacks only while they hold all of its cards, for every set of cards', () => {
      const added = [[], ['evening-briefing'], ['scores', 'world']];
      let checked = 0;
      for (let set = 0; set < 2 ** DEFAULT_ON.length; set++) {
        for (const extra of added) {
          const shown = [...DEFAULT_ON.filter((_, at) => set & (1 << at)), ...extra];
          const wide = after(shown);
          checked += 1;
          if (!wide) continue; // The reader's own order: the rows wrap, and a card alone in one takes it.
          const { lead, top, left, right, bottom } = wide.stacks;
          expect([...lead, ...top, ...left, ...right, ...wide.pairs.flat(), ...bottom, ...wide.rest].sort(), shown.join()).toEqual([...shown].sort());
          for (const pair of wide.pairs) expect([1, 2], shown.join()).toContain(pair.length);
          if (wide.pairs.length) expect([...left, ...right], shown.join()).toEqual([]);
          else expect([left, right], shown.join()).toEqual([lyras.left, lyras.right]);
        }
      }
      expect(checked).toBe(3 * 2 ** DEFAULT_ON.length);
    });

    it('has no stacks when one of them would hold nothing, or when Home is empty', () => {
      expect(after(['book', 'markets-tape', 'watching', 'movers'])).toMatchObject({ stacks: { left: [], right: [] }, pairs: [['watching'], ['movers']] });
      expect(after([])).toBeNull();
    });
  });

  it('draws a card added in Customise after the stacks, on a laptop', async () => {
    screenWidth(true);
    saveCommandLayout({ order: [...DEFAULT_ON, 'evening-briefing'], hidden: [] });
    render(<CommandLayout sections={[...sections, { id: 'evening-briefing', node: <p>widget evening-briefing</p> }]} />);
    await waitFor(() => expect(ids('[data-home-widgets] [data-widget]')).toContain('evening-briefing'));
    expect(ids('[data-home-stack="left"] > [data-widget]')).toEqual(['telegram', 'setups', 'coming-up', 'alerts']);
    expect(ids('[data-home-wide] > [data-widget]')).toEqual(['markets-tape', 'news-tape', 'au-tape', 'evening-briefing']);
  });

  it('draws rows in place of the stacks when a card is off, each card once', async () => {
    screenWidth(true);
    saveCommandLayout({ order: DEFAULT_ON, hidden: ['setups'] });
    render(<CommandLayout sections={sections} />);
    await waitFor(() => expect(document.querySelectorAll('[data-home-pair]')).toHaveLength(3));
    expect([...document.querySelectorAll('[data-home-pair]')].map((pair) => [...pair.children].map((card) => card.getAttribute('data-widget')))).toEqual([['watching', 'coming-up'], ['telegram', 'alerts'], ['movers']]);
    expect(document.querySelector('[data-home-stack]')).toBeNull();
    expect(ids('[data-home-widgets] [data-widget]').sort()).toEqual(DEFAULT_ON.filter((id) => id !== 'setups').sort());
  });

  it('draws the two stacks from 1100px', async () => {
    screenWidth(true);
    render(<CommandLayout sections={sections} />);
    await waitFor(() => expect(document.querySelector('[data-home-wide]')).not.toBeNull());
    // The reader's own money is the first row; the Markets tape runs across under it, not at the foot.
    expect(ids('[data-home-lead] > [data-widget]')).toEqual(['book', 'needs-you']);
    expect([...document.querySelector('[data-home-wide]')!.children].map((child) => child.getAttribute('data-widget') ?? (child.hasAttribute('data-home-lead') ? 'lead' : 'stack'))).toEqual(['lead', 'markets-tape', 'stack', 'stack', 'news-tape', 'au-tape']);
    expect(ids('[data-home-stack="left"] > [data-widget]')).toEqual(['telegram', 'setups', 'coming-up', 'alerts']);
    expect(ids('[data-home-stack="right"] > [data-widget]')).toEqual(['watching', 'movers']);
    // 12px between cards, down a stack and between rows; 16px between the two columns (Lyra-check-a, 21 Dec).
    const grid = document.querySelector('[data-home-widgets]')!.className.split(' ');
    expect(grid).toEqual(expect.arrayContaining(['gap-[12px]', 'min-[1100px]:gap-[16px]']));
    for (const stack of document.querySelectorAll('[data-home-stack]')) expect(stack.className.split(' ')).toContain('gap-[12px]');
  });

  it('keeps one column in the reader order on a phone', async () => {
    screenWidth(false);
    render(<CommandLayout sections={sections} afterBook={<p>setup row</p>} />);
    await waitFor(() => expect(ids('[data-home-widgets] > [data-widget]')).toContain('au-tape'));
    // The setup row is drawn under Your book, inside its cell.
    expect(document.querySelector('[data-widget="book"] [data-after-book]')?.textContent).toBe('setup row');
    expect(document.querySelector('[data-home-wide]')).toBeNull();
    expect(ids('[data-home-widgets] > [data-widget]')).toEqual(DEFAULT_ON);
  });

  it('keeps a saved order, and offers one tap back to Lyra\'s order in Customise', async () => {
    screenWidth(false);
    // A reader who arranged Home keeps their order: nobody's choices are reset.
    const mine = ['watching', 'book', 'markets-tape'];
    window.localStorage.setItem(COMMAND_LAYOUT_KEY, JSON.stringify({ order: mine, hidden: DEFAULT_ON.filter((id) => !mine.includes(id)), seen: DEFAULT_ON }));
    render(<CommandLayout sections={sections} />);
    await waitFor(() => expect(ids('[data-home-widgets] > [data-widget]')).toEqual(mine));
    fireEvent.click(screen.getByRole('button', { name: /Customise/ }));
    fireEvent.click(await screen.findByRole('button', { name: "Reset to Lyra's order" }));
    await waitFor(() => expect(ids('[data-home-widgets] > [data-widget]').slice(0, 3)).toEqual(['book', 'needs-you', 'markets-tape']));
  });

  it('keeps the setup row under the header when Your book is off Home', async () => {
    screenWidth(false);
    const mine = ['watching'];
    window.localStorage.setItem(COMMAND_LAYOUT_KEY, JSON.stringify({ order: mine, hidden: DEFAULT_ON.filter((id) => !mine.includes(id)), seen: DEFAULT_ON }));
    render(<CommandLayout sections={sections} afterBook={<p>setup row</p>} />);
    await waitFor(() => expect(ids('[data-home-widgets] > [data-widget]')).toEqual(mine));
    expect(screen.getByText('setup row')).toBeTruthy();
    expect(document.querySelector('[data-home-widgets]')!.textContent).not.toContain('setup row');
  });

  describe('a saved order that is only Lyra\'s old default', () => {
    // Written out as it stood on 23 Dec 2026, never built from today's order: the rule must still know it after a card moves.
    const OLD_DEFAULT = ['markets-tape', 'book', 'needs-you', 'watching', 'telegram', 'setups', 'movers', 'news-tape', 'coming-up', 'alerts', 'au-tape'];
    const save = (order: string[], extra: object = {}) => window.localStorage.setItem(COMMAND_LAYOUT_KEY, JSON.stringify({ order, hidden: [], seen: order, ...extra }));

    it('is not a choice anyone made: Home gives the new order, and the two stacks on a laptop', async () => {
      screenWidth(true);
      save(OLD_DEFAULT);
      render(<CommandLayout sections={sections} />);
      await waitFor(() => expect(document.querySelector('[data-home-wide]')).not.toBeNull());
      expect(ids('[data-home-lead] > [data-widget]')).toEqual(['book', 'needs-you']);
      expect(ids('[data-home-stack="left"] > [data-widget]')).toEqual(['telegram', 'setups', 'coming-up', 'alerts']);
    });

    it('gives the new order on a phone too', async () => {
      screenWidth(false);
      save(OLD_DEFAULT);
      render(<CommandLayout sections={sections} />);
      await waitFor(() => expect(ids('[data-home-widgets] > [data-widget]')).toContain('au-tape'));
      expect(ids('[data-home-widgets] > [data-widget]')).toEqual(DEFAULT_ON);
    });

    it('keeps an order one swap away from it, untouched', async () => {
      screenWidth(false);
      const swapped = ['markets-tape', 'needs-you', 'book', ...DEFAULT_ON.slice(3)];
      save(swapped);
      render(<CommandLayout sections={sections} />);
      await waitFor(() => expect(ids('[data-home-widgets] > [data-widget]')).toEqual(swapped));
    });

    it('keeps it when one card was taken off Home', async () => {
      screenWidth(false);
      window.localStorage.setItem(COMMAND_LAYOUT_KEY, JSON.stringify({ order: OLD_DEFAULT, hidden: ['movers'], seen: OLD_DEFAULT }));
      render(<CommandLayout sections={sections} />);
      await waitFor(() => expect(ids('[data-home-widgets] > [data-widget]')).toEqual(OLD_DEFAULT.filter((id) => id !== 'movers')));
    });

    it('keeps the Markets tape first for a reader who puts it there from now on', async () => {
      screenWidth(false);
      saveCommandLayout({ order: OLD_DEFAULT, hidden: [] });
      render(<CommandLayout sections={sections} />);
      await waitFor(() => expect(ids('[data-home-widgets] > [data-widget]')).toEqual(OLD_DEFAULT));
    });

    it('still knows the old default after Lyra moves another card', async () => {
      screenWidth(false);
      // A later Home: Watching now leads, and a card that did not exist on 23 Dec sits third.
      const later = ['watching', 'book', 'what-moved', 'needs-you', 'markets-tape', 'telegram', 'setups', 'movers', 'news-tape', 'coming-up', 'alerts', 'au-tape'];
      save(OLD_DEFAULT);
      render(<CommandLayout sections={later.map((id) => ({ id, node: <p>{`widget ${id}`}</p> }))} />);
      await waitFor(() => expect(ids('[data-home-widgets] > [data-widget]')).toContain('au-tape'));
      expect(ids('[data-home-widgets] > [data-widget]')).toEqual(later);
    });

    it('knows it as Customise really saved it, with every card Home had and the rest off', async () => {
      screenWidth(false);
      const all = [...OLD_DEFAULT_ORDER];
      const on = new Set(OLD_DEFAULT.filter((id) => id !== 'au-tape'));
      window.localStorage.setItem(COMMAND_LAYOUT_KEY, JSON.stringify({ order: all, hidden: all.filter((id) => !on.has(id)), seen: all }));
      render(<CommandLayout sections={sections} />);
      await waitFor(() => expect(ids('[data-home-widgets] > [data-widget]')).toContain('alerts'));
      expect(ids('[data-home-widgets] > [data-widget]').slice(0, 3)).toEqual(['book', 'needs-you', 'markets-tape']);
    });

    it('keeps the Australia tape off for a reader in Australia who switched it off', async () => {
      screenWidth(false);
      save(OLD_DEFAULT, { hidden: ['au-tape'] });
      render(<CommandLayout sections={sections} />);
      await waitFor(() => expect(ids('[data-home-widgets] > [data-widget]')).toContain('alerts'));
      expect(ids('[data-home-widgets] > [data-widget]').slice(0, 3)).toEqual(['book', 'needs-you', 'markets-tape']);
      expect(ids('[data-home-widgets] > [data-widget]')).not.toContain('au-tape');
    });

    it('keeps the Australia tape on for a reader elsewhere who switched it on', async () => {
      screenWidth(false);
      const zone = vi.spyOn(Intl.DateTimeFormat.prototype, 'resolvedOptions').mockReturnValue({ timeZone: 'Europe/London' } as Intl.ResolvedDateTimeFormatOptions);
      try {
        save(OLD_DEFAULT);
        render(<CommandLayout sections={sections} />);
        await waitFor(() => expect(ids('[data-home-widgets] > [data-widget]')).toContain('alerts'));
        expect(ids('[data-home-widgets] > [data-widget]').slice(0, 3)).toEqual(['book', 'needs-you', 'markets-tape']);
        expect(ids('[data-home-widgets] > [data-widget]')).toContain('au-tape');
      } finally {
        zone.mockRestore();
      }
    });
  });
});
