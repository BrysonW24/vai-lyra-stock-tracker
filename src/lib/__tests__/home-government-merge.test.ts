// @vitest-environment jsdom
/**
 * One government card replaced three (awards, gov-caps, themes), as home-widgets-markets.html draws them. A
 * saved layout with any of them reads as the one card, once, where the first shown one sat; all three off
 * stays off; reading never writes.
 */
import { beforeEach, describe, expect, it } from 'vitest';
import { COMMAND_LAYOUT_KEY, GOVERNMENT_WIDGET, HOME_WIDGETS, OLD_GOVERNMENT_PARTS, loadCommandLayout } from '@/lib/command-layout';
import { installMemoryStorage } from '../../../tests/setup/memory-storage';

const KNOWN = ['book', 'movers', 'government', 'scores', 'holdings', 'economy'];
const save = (order: string[], hidden: string[] = [], seen: string[] = order) =>
  window.localStorage.setItem(COMMAND_LAYOUT_KEY, JSON.stringify({ order, hidden, seen }));
const shown = (state: { order: string[]; hidden: string[] }) => state.order.filter((id) => !state.hidden.includes(id));

beforeEach(() => installMemoryStorage());

describe('the government card', () => {
  it('is a widget under its drawn name, and the three it replaced are not', () => {
    expect(HOME_WIDGETS[GOVERNMENT_WIDGET]?.label).toBe('Government money and themes');
    for (const old of OLD_GOVERNMENT_PARTS) expect(HOME_WIDGETS[old]).toBeUndefined();
  });

  it.each(OLD_GOVERNMENT_PARTS)('with only %s on, the card is on in its place', (old) => {
    save(['book', old, 'movers']);
    expect(shown(loadCommandLayout(KNOWN)).slice(0, 3)).toEqual(['book', 'government', 'movers']);
  });

  it('with all three on, is on once where the first sat', () => {
    save(['themes', 'book', 'awards', 'movers', 'gov-caps']);
    const state = loadCommandLayout(KNOWN);
    expect(shown(state).slice(0, 3)).toEqual(['government', 'book', 'movers']);
    expect(state.order.filter((id) => id === 'government')).toHaveLength(1);
  });

  it('with all three removed, or a layout from before the card, stays off', () => {
    save(['book', 'awards', 'gov-caps', 'themes'], ['awards', 'gov-caps', 'themes']);
    expect(loadCommandLayout(KNOWN).hidden).toContain('government');
    save(['movers', 'book']);
    expect(loadCommandLayout(KNOWN).hidden).toContain('government');
  });

  it('maps a layout that also holds the old scores and holdings boards, each to its own card', () => {
    save(['charts', 'awards', 'book', 'metrics']);
    expect(shown(loadCommandLayout(KNOWN)).slice(0, 4)).toEqual(['holdings', 'government', 'book', 'scores']);
  });

  it('reading never rewrites what is saved', () => {
    save(['book', 'themes', 'movers'], ['movers']);
    const before = window.localStorage.getItem(COMMAND_LAYOUT_KEY);
    loadCommandLayout(KNOWN);
    expect(window.localStorage.getItem(COMMAND_LAYOUT_KEY)).toBe(before);
  });
});
