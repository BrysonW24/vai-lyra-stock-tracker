// @vitest-environment jsdom
import { beforeEach, describe, it, expect } from 'vitest';
import {
  COMMAND_LAYOUT_KEY,
  HOME_WIDGETS,
  HOME_WIDGET_GROUPS,
  LEGACY_COMMAND_LAYOUT_KEY,
  addWidget,
  clearCommandLayout,
  defaultLayout,
  homeStacks,
  loadCommandLayout,
  moveShown,
  removeWidget,
  resolveOrder,
  saveCommandLayout,
} from '@/lib/command-layout';
import { installMemoryStorage } from '../../../tests/setup/memory-storage';

/**
 * 2026-07-27 audit V3: the command-shell layout decision seam (resolveOrder / defaultLayout) was
 * unpinned. resolveOrder must be forward-compatible: keep the user's saved order for sections that
 * still exist, DROP sections that no longer exist, and APPEND newly-added sections in their default
 * position - so a shipped new card is never silently lost and a removed one never leaves a hole.
 */
const KNOWN = ['a', 'b', 'c', 'd'];

describe('resolveOrder', () => {
  it('returns the known order untouched when there is no saved state', () => {
    expect(resolveOrder(null, KNOWN)).toEqual(KNOWN);
    expect(resolveOrder(undefined, KNOWN)).toEqual(KNOWN);
    expect(resolveOrder([], KNOWN)).toEqual(KNOWN);
  });

  it('preserves a saved reordering of still-existing sections', () => {
    expect(resolveOrder(['c', 'a', 'b', 'd'], KNOWN)).toEqual(['c', 'a', 'b', 'd']);
  });

  it('drops saved ids that no longer exist', () => {
    expect(resolveOrder(['b', 'ghost', 'a'], KNOWN)).toEqual(['b', 'a', 'c', 'd']);
  });

  it('appends newly-added known sections after the saved order (never loses a new card)', () => {
    // Saved layout only knew a + b; c and d shipped later -> they appear at the end.
    expect(resolveOrder(['b', 'a'], KNOWN)).toEqual(['b', 'a', 'c', 'd']);
  });

  it('never duplicates or omits a known section', () => {
    const out = resolveOrder(['d', 'ghost', 'd', 'a'], KNOWN);
    expect([...out].sort()).toEqual([...KNOWN].sort());
  });
});

const HOME = ['markets-tape', 'book', 'watching', 'au-tape', 'goal-cockpit', 'prime', 'scores'];

describe('defaultLayout', () => {
  it('orders by known and hides only the widgets that are off until added', () => {
    const layout = defaultLayout(HOME);
    expect(layout.order).toEqual(HOME);
    expect(layout.hidden).toEqual(['au-tape', 'goal-cockpit', 'prime', 'scores']);
  });

  it('turns the Australia tape on for a reader in Australia, and nothing else', () => {
    expect(defaultLayout(HOME, true).hidden).toEqual(['goal-cockpit', 'prime', 'scores']);
  });

  it('turns on a card that is on for this reader, such as the goal card for a reader with a goal', () => {
    expect(defaultLayout(HOME, false, ['goal-cockpit']).hidden).toEqual(['au-tape', 'prime', 'scores']);
    expect(defaultLayout(HOME, true, ['goal-cockpit']).hidden).toEqual(['prime', 'scores']);
  });

  it('hides nothing it does not know: a new card is never silently lost', () => {
    expect(defaultLayout(['goal', 'something-new']).hidden).toEqual([]);
  });
});

describe('the widget list', () => {
  it('gives every widget a plain name and one of the three headings', () => {
    const groups = new Set(HOME_WIDGET_GROUPS.map((group) => group.id));
    for (const [id, meta] of Object.entries(HOME_WIDGETS)) {
      expect(meta.label, id).toMatch(/^[A-Z]/);
      expect(meta.label, id).not.toMatch(/tile|trigger|feed|cockpit|-/i);
      expect(groups.has(meta.group), id).toBe(true);
    }
  });
});

describe('what is saved on the device', () => {
  beforeEach(() => installMemoryStorage());

  it('round-trips the reader\u2019s order and what they turned off', () => {
    saveCommandLayout({ order: ['watching', 'book', 'markets-tape', 'au-tape', 'goal-cockpit', 'prime', 'scores'], hidden: ['book'] });
    const loaded = loadCommandLayout(HOME);
    expect(loaded.order.slice(0, 3)).toEqual(['watching', 'book', 'markets-tape']);
    // What the reader chose stands: they turned the book off and everything else on.
    expect(loaded.hidden).toEqual(['book']);
  });

  it('shows the goal card to a reader with a goal who has saved nothing, and leaves a saved Home as it was saved', () => {
    expect(loadCommandLayout(HOME, false, ['goal-cockpit']).hidden).toEqual(['au-tape', 'prime', 'scores']);
    // They turned the goal card off, or saved their Home while it was off: either way it is their saved choice.
    saveCommandLayout({ order: ['watching', 'book', 'markets-tape', 'au-tape', 'goal-cockpit', 'prime', 'scores'], hidden: ['au-tape', 'goal-cockpit', 'prime', 'scores'] });
    expect(loadCommandLayout(HOME, false, ['goal-cockpit']).hidden).toEqual(['au-tape', 'goal-cockpit', 'prime', 'scores']);
  });

  it('starts a widget added since the last save in its default state', () => {
    window.localStorage.setItem(COMMAND_LAYOUT_KEY, JSON.stringify({ order: ['book', 'watching'], hidden: [], seen: ['book', 'watching'] }));
    const loaded = loadCommandLayout(HOME);
    expect(loaded.order).toEqual(['book', 'watching', 'markets-tape', 'au-tape', 'goal-cockpit', 'prime', 'scores']);
    expect(loaded.hidden).toEqual(['au-tape', 'goal-cockpit', 'prime', 'scores']);
  });

  it('carries over a layout saved by the old Full view, with its four strips as four widgets', () => {
    window.localStorage.setItem(LEGACY_COMMAND_LAYOUT_KEY, JSON.stringify({ order: ['goal-cockpit', 'context', 'scores'], hidden: ['scores'] }));
    const loaded = loadCommandLayout([...HOME, 'news-tape', 'insight']);
    expect(loaded.order.slice(0, 6)).toEqual(['goal-cockpit', 'markets-tape', 'au-tape', 'news-tape', 'insight', 'scores']);
    // The reader had the goal card and the strips on, so they stay on; a widget they never saw keeps its default.
    expect(loaded.hidden).toEqual(['prime', 'scores']);
  });

  it('falls back to the default when what is saved cannot be read', () => {
    window.localStorage.setItem(COMMAND_LAYOUT_KEY, '{not json');
    expect(loadCommandLayout(HOME)).toEqual(defaultLayout(HOME));
  });

  it('reset clears both the new and the old saved layout', () => {
    window.localStorage.setItem(LEGACY_COMMAND_LAYOUT_KEY, JSON.stringify({ order: ['scores'], hidden: [] }));
    saveCommandLayout({ order: HOME, hidden: [] });
    clearCommandLayout();
    expect(loadCommandLayout(HOME)).toEqual(defaultLayout(HOME));
  });
});

describe('add, remove and reorder', () => {
  const state = { order: ['a', 'b', 'c', 'd'], hidden: ['b'] };

  it('moves a shown widget past the next shown one, skipping what is off', () => {
    expect(moveShown(state, 'a', 1).order).toEqual(['c', 'b', 'a', 'd']);
    expect(moveShown(state, 'c', -1).order).toEqual(['c', 'b', 'a', 'd']);
  });

  it('does nothing at either end', () => {
    expect(moveShown(state, 'a', -1)).toBe(state);
    expect(moveShown(state, 'd', 1)).toBe(state);
  });

  it('adds a widget at the foot of Home and removes one without losing its place in the list', () => {
    expect(addWidget(state, 'b')).toEqual({ order: ['a', 'c', 'd', 'b'], hidden: [] });
    expect(removeWidget(state, 'c')).toEqual({ order: ['a', 'b', 'c', 'd'], hidden: ['b', 'c'] });
    expect(removeWidget(state, 'b')).toBe(state);
  });
});

describe('Home on a laptop, with the reader\'s own money first (24 Dec)', () => {
  it('puts Your book and Needs you side by side, then the Markets tape across, then the stacks', () => {
    const stacks = homeStacks(['book', 'needs-you', 'markets-tape', 'watching', 'telegram', 'setups', 'movers', 'news-tape', 'coming-up', 'alerts']);
    expect(stacks.lead).toEqual(['book', 'needs-you']);
    expect(stacks.top).toEqual(['markets-tape']);
    expect(stacks.left).toEqual(['telegram', 'setups', 'coming-up', 'alerts']);
    expect(stacks.right).toEqual(['watching', 'movers']);
    expect(stacks.bottom).toEqual(['news-tape']);
  });

  it('leads with nothing when a tape is first, or when more than three cards come before the first tape', () => {
    expect(homeStacks(['markets-tape', 'book', 'needs-you']).lead).toEqual([]);
    // Four cards ahead of the first tape: no first row, and the tape follows the stacks to the foot.
    expect(homeStacks(['book', 'needs-you', 'watching', 'telegram', 'markets-tape']).lead).toEqual([]);
    expect(homeStacks(['book', 'needs-you', 'watching', 'telegram', 'markets-tape']).bottom).toEqual(['markets-tape']);
    expect(homeStacks(['book', 'needs-you']).lead).toEqual([]);
  });

  it('with three cards before the first tape, leads with the first two, runs the tape across and starts the stacks with the third (25 Dec)', () => {
    // Until 25 Dec this order led with nothing and sent the tape to the foot. Ones to watch is third now, so the rule changed.
    const stacks = homeStacks(['book', 'needs-you', 'watching', 'markets-tape']);
    expect(stacks).toEqual({ lead: ['book', 'needs-you'], top: ['markets-tape'], left: [], right: ['watching'], bottom: [] });
  });
});
