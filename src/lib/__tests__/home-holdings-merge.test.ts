// @vitest-environment jsdom
/**
 * One holdings card replaced three boards (charts, portfolio-exposure, runners). A layout saved with any
 * of them reads as the one card, once, where the first shown one sat; all three off stays off. Reading
 * never rewrites what is saved (Lyra-comms, 17 Dec).
 */
import { beforeEach, describe, expect, it } from 'vitest';
import {
  COMMAND_LAYOUT_KEY,
  HOLDINGS_WIDGET,
  HOME_WIDGETS,
  LEGACY_COMMAND_LAYOUT_KEY,
  OLD_HOLDINGS_PARTS,
  addWidget,
  loadCommandLayout,
  mergeOldHoldings,
  saveCommandLayout,
} from '@/lib/command-layout';
import { installMemoryStorage } from '../../../tests/setup/memory-storage';

// Real ids, so each one's default (on or off) is the one Home uses. 'holdings' is off by default.
const KNOWN = ['book', 'movers', 'holdings', 'watchlist', 'next-best'];

const save = (order: string[], hidden: string[] = [], seen: string[] = order) =>
  window.localStorage.setItem(COMMAND_LAYOUT_KEY, JSON.stringify({ order, hidden, seen }));
const shown = (state: { order: string[]; hidden: string[] }) => state.order.filter((id) => !state.hidden.includes(id));

beforeEach(() => {
  installMemoryStorage();
});

describe('the one holdings card', () => {
  it('is a widget, and the three boards it replaced are not', () => {
    expect(HOME_WIDGETS[HOLDINGS_WIDGET]?.label).toBe('Your holdings in depth');
    for (const old of OLD_HOLDINGS_PARTS) expect(HOME_WIDGETS[old]).toBeUndefined();
  });
});

describe('a layout saved with the old boards', () => {
  it('none of them: a layout from before the card keeps its order and the card starts off', () => {
    save(['movers', 'book']);
    const state = loadCommandLayout(KNOWN);
    expect(state.order.slice(0, 2)).toEqual(['movers', 'book']);
    expect(state.hidden).toContain('holdings');
  });

  it('one of them on: the card is on, in its place', () => {
    save(['book', 'charts', 'movers']);
    const state = loadCommandLayout(KNOWN);
    expect(shown(state)).toEqual(['book', 'holdings', 'movers']);
  });

  it('two of them, one on: the card is on once, where the shown one sat', () => {
    save(['book', 'runners', 'movers', 'charts'], ['charts']);
    const state = loadCommandLayout(KNOWN);
    expect(shown(state)).toEqual(['book', 'holdings', 'movers']);
    expect(state.order.filter((id) => id === 'holdings')).toHaveLength(1);
  });

  it('all three on: the card is on once, where the first sat', () => {
    save(['charts', 'book', 'portfolio-exposure', 'movers', 'runners']);
    const state = loadCommandLayout(KNOWN);
    expect(shown(state)).toEqual(['holdings', 'book', 'movers']);
  });

  it('all three removed: the card stays off', () => {
    save(['book', 'charts', 'portfolio-exposure', 'movers', 'runners'], ['charts', 'portfolio-exposure', 'runners']);
    const state = loadCommandLayout(KNOWN);
    expect(state.hidden).toContain('holdings');
    expect(shown(state)).toEqual(['book', 'movers']);
  });

  it('a mixed order: the card takes the first shown board\'s place, and everything else keeps its order', () => {
    save(
      ['portfolio-exposure', 'watchlist', 'book', 'charts', 'movers', 'runners', 'next-best'],
      ['portfolio-exposure', 'next-best'],
    );
    const state = loadCommandLayout(KNOWN);
    expect(state.order).toEqual(['watchlist', 'book', 'holdings', 'movers', 'next-best']);
    expect(shown(state)).toEqual(['watchlist', 'book', 'holdings', 'movers']);
  });

  it('a board the layout never saw took its default, off, so it does not turn the card on', () => {
    expect(mergeOldHoldings({ order: ['book', 'charts'], hidden: [], seen: ['book'] }).hidden).toContain('holdings');
  });

  it('reads the old Full view key the same way', () => {
    window.localStorage.setItem(LEGACY_COMMAND_LAYOUT_KEY, JSON.stringify({ order: ['runners', 'book'], hidden: [] }));
    // A widget that layout never saw (movers, on by default) joins after them, as for any new widget.
    expect(shown(loadCommandLayout(KNOWN)).slice(0, 2)).toEqual(['holdings', 'book']);
  });
});

describe('reading never rewrites', () => {
  it('opening Home leaves the saved layout exactly as it was', () => {
    save(['book', 'charts', 'movers'], ['movers']);
    const before = window.localStorage.getItem(COMMAND_LAYOUT_KEY);
    loadCommandLayout(KNOWN);
    loadCommandLayout(KNOWN);
    expect(window.localStorage.getItem(COMMAND_LAYOUT_KEY)).toBe(before);
  });

  it('a layout saved by this version reads back as saved, with no old board in it', () => {
    save(['book', 'charts', 'movers']);
    const changed = addWidget(loadCommandLayout(KNOWN), 'watchlist');
    saveCommandLayout(changed);
    const stored = JSON.parse(window.localStorage.getItem(COMMAND_LAYOUT_KEY) ?? '{}') as { order: string[]; seen: string[] };
    for (const old of OLD_HOLDINGS_PARTS) {
      expect(stored.order).not.toContain(old);
      expect(stored.seen).not.toContain(old);
    }
    expect(loadCommandLayout(KNOWN)).toEqual(changed);
    expect(shown(changed)).toEqual(['book', 'holdings', 'movers', 'watchlist']);
  });

  it('a card the reader turned off in this version stays off', () => {
    save(['book', 'holdings', 'movers'], ['holdings']);
    expect(loadCommandLayout(KNOWN).hidden).toContain('holdings');
  });
});
