// @vitest-environment jsdom
/**
 * One Scores card replaced three boards (metrics, compact-feed, strongest). A saved layout with any of them
 * reads as the one card, once, where the first shown one sat; all three off stays off; reading never writes.
 * It uses the same function as the holdings card, so a layout with both old sets is mapped twice.
 */
import { beforeEach, describe, expect, it } from 'vitest';
import {
  COMMAND_LAYOUT_KEY,
  HOME_WIDGETS,
  OLD_HOLDINGS_PARTS,
  OLD_SCORES_PARTS,
  SCORES_WIDGET,
  loadCommandLayout,
  mergeOldParts,
} from '@/lib/command-layout';
import { installMemoryStorage } from '../../../tests/setup/memory-storage';

const KNOWN = ['book', 'movers', 'scores', 'holdings', 'watchlist', 'prime'];
const save = (order: string[], hidden: string[] = [], seen: string[] = order) =>
  window.localStorage.setItem(COMMAND_LAYOUT_KEY, JSON.stringify({ order, hidden, seen }));
const shown = (state: { order: string[]; hidden: string[] }) => state.order.filter((id) => !state.hidden.includes(id));

beforeEach(() => installMemoryStorage());

describe('the Scores card', () => {
  it('is a widget, and the three boards it replaced are not', () => {
    expect(HOME_WIDGETS[SCORES_WIDGET]?.label).toBe('Scores at a glance');
    for (const old of OLD_SCORES_PARTS) expect(HOME_WIDGETS[old]).toBeUndefined();
    expect(HOME_WIDGETS.prime).toBeDefined();
  });

  it('one of the three on: the card is on, in its place', () => {
    save(['book', 'metrics', 'movers']);
    expect(shown(loadCommandLayout(KNOWN)).slice(0, 3)).toEqual(['book', 'scores', 'movers']);
  });

  it('all three on: on once, where the first sat', () => {
    save(['strongest', 'book', 'compact-feed', 'movers', 'metrics']);
    const state = loadCommandLayout(KNOWN);
    expect(shown(state).slice(0, 3)).toEqual(['scores', 'book', 'movers']);
    expect(state.order.filter((id) => id === 'scores')).toHaveLength(1);
  });

  it('all three removed: the card stays off', () => {
    save(['book', 'metrics', 'compact-feed', 'strongest'], ['metrics', 'compact-feed', 'strongest']);
    expect(loadCommandLayout(KNOWN).hidden).toContain('scores');
  });

  it('a layout from before the card has it off', () => {
    save(['movers', 'book']);
    expect(loadCommandLayout(KNOWN).hidden).toContain('scores');
  });

  it('leaves prime where it was, on or off', () => {
    save(['prime', 'metrics', 'book'], ['prime']);
    const state = loadCommandLayout(KNOWN);
    expect(state.hidden).toContain('prime');
    expect(state.order.indexOf('prime')).toBeLessThan(state.order.indexOf('scores'));
  });

  it('maps a layout that holds both old sets, each to its own card', () => {
    save(['charts', 'metrics', 'book', 'runners', 'strongest']);
    const state = loadCommandLayout(KNOWN);
    expect(shown(state).slice(0, 3)).toEqual(['holdings', 'scores', 'book']);
    for (const old of [...OLD_HOLDINGS_PARTS, ...OLD_SCORES_PARTS]) expect(state.order).not.toContain(old);
  });

  it('reading never rewrites what is saved', () => {
    save(['book', 'metrics', 'movers'], ['movers']);
    const before = window.localStorage.getItem(COMMAND_LAYOUT_KEY);
    loadCommandLayout(KNOWN);
    expect(window.localStorage.getItem(COMMAND_LAYOUT_KEY)).toBe(before);
  });

  it('is the one shared function: any ids, any card', () => {
    expect(mergeOldParts({ order: ['a', 'b', 'c'], hidden: [], seen: ['a', 'b', 'c'] }, ['a', 'b'], 'ab').order).toEqual(['ab', 'c']);
  });
});
