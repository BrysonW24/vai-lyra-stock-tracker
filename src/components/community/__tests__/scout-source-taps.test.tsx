// @vitest-environment jsdom
/**
 * /whats-new, Scout tab: each story's title under "What the scout saw" links to its source, and was the
 * bare text (36px tall on a phone with touch, 17px with a mouse; Lyra-walk, live 0.517.0). It now has
 * padding on its inline box: about 44px tall at every width, with a mouse or touch, the line unchanged.
 */
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { ScoutFeed } from '@/components/community/ScoutFeed';

vi.mock('@/lib/community', () => ({
  communityApiBase: () => '',
  communityStoredKey: () => null,
  communityParticipantKey: async () => 'key',
  forgetCommunityKey: () => {},
}));

beforeEach(() => {
  const runAt = new Date().toISOString();
  const body = {
    ok: true,
    run: { runAt, itemsFetched: 12, itemsUnmapped: 1, ideasFiled: 0, sourcesActive: 3, sourcesGated: 0, windowSaturated: false, themeCounts: {}, drumbeats: [] },
    items: [
      { id: 'a', title: 'Storage tender doubles', url: 'https://example.com/a', sourceName: 'Example Wire', publishedAt: null, themes: [], unmapped: true },
      { id: 'b', title: 'A story with no link', url: null, sourceName: 'Example Wire', publishedAt: null, themes: [], unmapped: true },
    ],
  };
  vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify(body))));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it('gives each story title link a 44px tap at every width, and leaves a story with no link as text', async () => {
  render(<ScoutFeed />);
  const title = await screen.findByText('Storage tender doubles');
  const link = title.closest('a')!;
  expect(link.getAttribute('href')).toBe('https://example.com/a');
  const classes = link.className.split(' ');
  // Half of (44px less one line) above and below: 44px tall, and inline, so the line does not move.
  expect(classes).toEqual(expect.arrayContaining(['inline', 'py-[calc((44px-1lh)/2)]', '[box-decoration-break:clone]']));
  // The same at every width: nothing tied to a breakpoint.
  expect(classes.some((c) => /^(sm|md|lg|xl|max-sm|max-md):(py|min-h|h)-/.test(c))).toBe(false);
  expect(screen.getByText('A story with no link').closest('a')).toBeNull();
});
