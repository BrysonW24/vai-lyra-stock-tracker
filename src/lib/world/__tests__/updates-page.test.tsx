import { isValidElement, Suspense, type ReactElement, type ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';

/**
 * The Updates page with everything around it stubbed, and a world board that never answers - the
 * way a stalled Yahoo behaves. The market read must still be on the page.
 */
const fixtures = vi.hoisted(() => ({
  read: { kind: 'market_read', session: '2026-11-17', factsHash: 'abc', publishedAt: '2026-11-17T22:00:00.000Z', figures: [], prose: null, proseNote: null, writer: null },
}));

const store = vi.hoisted(() => ({ away: false }));

vi.mock('@/components/AppShell', () => ({ AppShell: ({ children }: { children: ReactNode }) => children }));
// The lists Production always returns (src/lib/data.ts), empty: the page reads the scan's names for Your names,
// so an answer with no `signals` list is not one the page can be given.
vi.mock('@/lib/data', () => ({
  getDashboardData: async () => ({ generatedFrom: 'demo', mode: 'demo', signals: [], alerts: [], tickers: [], portfolio: [], watchlist: [], signalChanges: [], scoreHistory: [] }),
}));
vi.mock('@/lib/updates/store', () => ({ updatesAvailable: () => true, loadLatestRead: async () => { if (store.away) throw new Error('store away'); return fixtures.read; }, loadFacts: async () => null }));
const briefingRead = vi.hoisted(() => ({ status: 'empty' as 'empty' | 'failed' }));
vi.mock('@/lib/briefing-live', () => ({ readLatestBriefing: async () => ({ status: briefingRead.status }) }));
vi.mock('@/lib/world/fetch', () => ({ getWorldSnapshot: () => new Promise(() => undefined) }));

import UpdatesPage from '@/app/updates/page';
import { PlainRow } from '@/components/ScreenKit';
import { TryAgain } from '@/components/TryAgain';
import { MarketReadView } from '@/components/updates/MarketReadView';
import { ScoreLabel } from '@/components/track-record/ScoreLabel';
import { WorldBoardLoader } from '@/components/updates/WorldBoardView';
import type { SessionView } from '@/lib/updates/session-view';
import { forgetLastReadForTests } from '@/lib/updates/last-read';

/** Every element in a rendered tree that `match` accepts. */
function findAll(node: ReactNode, match: (element: ReactElement) => boolean, out: ReactElement[] = []): ReactElement[] {
  if (Array.isArray(node)) {
    for (const child of node) findAll(child as ReactNode, match, out);
    return out;
  }
  if (!isValidElement(node)) return out;
  if (match(node)) out.push(node);
  findAll((node.props as { children?: ReactNode }).children, match, out);
  return out;
}

describe('the Updates page', () => {
  it('renders the market read without waiting for the world board', async () => {
    const outcome = await Promise.race([UpdatesPage(), new Promise<'waited'>((resolve) => setTimeout(() => resolve('waited'), 2_000))]);
    expect(outcome).not.toBe('waited');
    const page = outcome as ReactElement;
    const [readView] = findAll(page, (element) => element.type === MarketReadView);
    expect((readView!.props as { read: unknown }).read).toBe(fixtures.read);
    // The board is there, streamed behind its own boundary, to fill in when it is read.
    const [boundary] = findAll(page, (element) => element.type === Suspense);
    expect(boundary).toBeDefined();
    expect(findAll((boundary!.props as { children?: ReactNode }).children, (element) => element.type === WorldBoardLoader)).toHaveLength(1);
  });

  it('hands Worth a look the line on what the score is worth, while its closes are read and after', async () => {
    const [readView] = findAll((await UpdatesPage()) as ReactElement, (element) => element.type === MarketReadView);
    const view: SessionView = { names: 1, up: 1, down: 0, flat: 0, middle: 0.4, strong: [{ symbol: 'AAA', company: 'Triple A', group: 'Chips', score: 91, isNew: true }], left: [], rises: [], falls: [], groups: [] };
    const card = (readView!.props as { worth: (view: SessionView) => ReactElement }).worth(view);
    const { fallback, children } = card.props as { fallback: ReactElement; children: ReactElement };
    for (const drawn of [fallback, children]) expect((drawn.props as { label?: ReactElement }).label?.type).toBe(ScoreLabel);
  });

  it('says a failed briefing read failed, with Try again, and never that none is published', async () => {
    const seconds = (page: ReactElement) => findAll(page, (element) => element.type === PlainRow).map((row) => (row.props as { second?: string }).second);
    const tryAgain = (page: ReactElement) => findAll(page, (element) => element.type === TryAgain);
    // The rows are handed to the read view as its children.
    const rows = async () => {
      const [view] = findAll((await UpdatesPage()) as ReactElement, (element) => element.type === MarketReadView);
      return (view!.props as { children: ReactElement }).children;
    };

    briefingRead.status = 'failed';
    const failed = await rows();
    expect(seconds(failed)).toContain('Could not load just now');
    expect(seconds(failed)).not.toContain('None published yet');
    expect(tryAgain(failed)).toHaveLength(1);

    briefingRead.status = 'empty';
    const empty = await rows();
    expect(seconds(empty)).toContain('None published yet');
    expect(tryAgain(empty)).toHaveLength(0);
  });

  it('offers one Try again, not two, when the read and the briefing both failed', async () => {
    const view = async () => findAll((await UpdatesPage()) as ReactElement, (element) => element.type === MarketReadView)[0]!.props as { read: unknown; failed?: unknown; children: ReactElement };
    const buttons = (rows: ReactElement) => findAll(rows, (element) => element.type === TryAgain);
    const said = (rows: ReactElement) => findAll(rows, (element) => element.type === PlainRow).map((row) => (row.props as { second?: string }).second);
    briefingRead.status = 'failed';
    try {
      // This server loads the read, then the store goes away: the read keeps its last figures and its own Try again.
      await view();
      store.away = true;
      const kept = await view();
      expect(kept.read).toBe(fixtures.read);
      expect(kept.failed).toBeTruthy();
      expect(said(kept.children)).toContain('Could not load just now');
      expect(buttons(kept.children)).toHaveLength(0);
      // With no read to keep there is no button above, so the briefing's row keeps the one.
      forgetLastReadForTests();
      const none = await view();
      expect(none.read).toBeNull();
      expect(buttons(none.children)).toHaveLength(1);
    } finally {
      store.away = false;
      briefingRead.status = 'empty';
      forgetLastReadForTests();
    }
  });
});
