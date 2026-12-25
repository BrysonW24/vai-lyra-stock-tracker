// @vitest-environment jsdom
/** A headline on Home or Updates opens its own story on /briefing. Each case follows the link that is really drawn. */
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ReactElement } from 'react';
import { SimpleEveningBriefing } from '@/components/simple/SimpleEveningBriefing';
import { BriefingPreview } from '@/components/updates/BriefingPreview';
import { briefingCard, briefingFromRow, type Briefing } from '@/lib/briefing';

const stored = vi.hoisted(() => ({ briefings: [] as unknown[] }));
vi.mock('@/lib/data', () => ({ getDashboardData: async () => ({ tickers: [] }) }));
vi.mock('@/lib/briefing-live', () => ({ getBriefings: async () => ({ briefings: stored.briefings, source: 'live', failed: false }) }));
vi.mock('@/lib/updates/book', () => ({ bookFor: () => ({ mode: 'account', symbols: ['CCJ'] }) }));
vi.mock('@/components/AppShell', () => ({ AppShell: ({ children }: { children: React.ReactNode }) => <>{children}</> }));
import BriefingPage from '@/app/briefing/page';

const item = (n: number, extra: Record<string, unknown> = {}) => ({
  headline: `Company ${n}`, lead: `Company ${n} opened a new plant`, theme: 'semiconductors', desk: 'news',
  what_happened: `What happened at company ${n}.`, why_it_matters: 'It matters.', risks: 'Costs may rise.',
  sources: [{ label: 'Wire', url: `https://news.example.test/${n}` }], ...extra,
});
const edition = (date: string, items: unknown[]) => briefingFromRow({ payload: { date, items, model: 'claude-opus-5-5', searches: 1, fetches: 1 } })!;
const tonight = edition('2026-12-23', [item(1), item(2), item(3, { headline: 'Cameco', ticker: 'CCJ', lyra_symbols: ['CCJ'], theme: 'nuclear-uranium' })]);

const scrolled: string[] = [];
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-23T22:00:00Z'));
  vi.stubGlobal('fetch', vi.fn(async () => new Response('{}', { status: 401 })));
  scrolled.length = 0;
  Element.prototype.scrollIntoView = function (this: Element) { scrolled.push(this.textContent ?? ''); };
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  Reflect.deleteProperty(Element.prototype, 'scrollIntoView');
});

/** The address of a drawn headline, then the page it opens. */
function hrefOf(drawn: ReactElement, words: string): string {
  render(drawn);
  const href = screen.getByText(words).closest('a')!.getAttribute('href')!;
  cleanup();
  return href;
}
async function follow(href: string, briefings: Briefing[]) {
  stored.briefings = briefings;
  const story = new URL(href, 'http://localhost').searchParams.get('story') ?? undefined;
  const page = await BriefingPage({ searchParams: Promise.resolve({ story }) });
  await act(async () => { render(page); });
}
const opened = () => screen.getAllByRole('button', { expanded: true }).map((button) => button.textContent);

describe('a briefing headline opens its own story', () => {
  it.each([1, 2])('from Home, headline %i', async (n) => {
    const href = hrefOf(<SimpleEveningBriefing read={{ status: 'stored', briefing: briefingCard(tonight) }} />, `Company ${n} opened a new plant`);
    await follow(href, [tonight]);
    expect(opened()).toEqual([expect.stringContaining(`Company ${n} opened a new plant`)]);
    expect(screen.getByText(`What happened at company ${n}.`, { exact: false })).toBeTruthy();
    expect(scrolled.at(-1)).toContain(`Company ${n}`);
  });

  it('from Updates, where a held name comes first', async () => {
    const href = hrefOf(<BriefingPreview briefing={tonight} book={{ mode: 'account', symbols: ['CCJ'] }} />, 'Company 3 opened a new plant');
    await follow(href, [tonight]);
    expect(screen.getByText('What happened at company 3.', { exact: false })).toBeTruthy();
    expect(opened()).toHaveLength(1);
  });

  it('opens the right evening when newer ones have come out since', async () => {
    const href = hrefOf(<BriefingPreview briefing={tonight} book={{ mode: 'none' }} />, 'Company 2 opened a new plant');
    const newer = ['2026-12-28', '2026-12-27', '2026-12-26', '2026-12-25', '2026-12-24'].map((date, i) => edition(date, [item(10 + i)]));
    await follow(href, [...newer, tonight]);
    const evening = screen.getByRole('button', { name: /Wed 23 Dec/ });
    expect(evening.getAttribute('aria-expanded')).toBe('true');
    expect(within(evening.closest('li')!).getByText('What happened at company 2.', { exact: false })).toBeTruthy();
  });

  it.each([444, 500])('lands the top of a story %ipx tall clear of the top bar on the shortest phone', async (tall) => {
    // Where a browser puts the top of it on a 553px screen. tests/e2e/briefing-story-top.e2e.ts measures the bar.
    const tops: number[] = [];
    Element.prototype.scrollIntoView = function (this: Element, how) {
      const room = Number(this.className.match(/scroll-mt-\[calc\((\d+)px/)?.[1] ?? 0);
      tops.push((how as ScrollIntoViewOptions).block === 'start' ? room : (553 - tall) / 2);
    };
    const href = hrefOf(<BriefingPreview briefing={tonight} book={{ mode: 'none' }} />, 'Company 2 opened a new plant');
    await follow(href, [tonight]);
    expect(tops.at(-1)).toBeGreaterThan(65);
  });

  it('says so when the story is no longer held, and opens nothing in its place', async () => {
    await follow('/briefing?story=2026-11-01.gone', [tonight]);
    expect(screen.getByText('That story is not in these briefings.')).toBeTruthy();
    expect(screen.queryAllByRole('button', { expanded: true })).toHaveLength(0);
  });

  it('goes to the story once: a section picked afterwards does not pull the page back', async () => {
    const href = hrefOf(<BriefingPreview briefing={tonight} book={{ mode: 'none' }} />, 'Company 1 opened a new plant');
    await follow(href, [tonight]);
    const before = scrolled.length;
    fireEvent.click(screen.getByRole('button', { name: 'Your book' }));
    fireEvent.click(screen.getByRole('button', { name: /^All/ }));
    expect(scrolled).toHaveLength(before);
  });

  it('keeps the story at the top while the page above it fills in, until a section is picked', async () => {
    const pages = new Set<{ grow: () => void; seen: Element[] }>();
    vi.stubGlobal('ResizeObserver', class {
      private readonly entry: { grow: () => void; seen: Element[] };
      constructor(callback: ResizeObserverCallback) { this.entry = { grow: () => callback([], this as unknown as ResizeObserver), seen: [] }; }
      observe(element: Element) { this.entry.seen.push(element); pages.add(this.entry); }
      unobserve() {}
      disconnect() { pages.delete(this.entry); }
    });
    const grow = () => act(() => [...pages].filter(({ seen }) => seen.some((box) => box.parentElement === document.body)).forEach((page) => page.grow()));
    const href = hrefOf(<BriefingPreview briefing={tonight} book={{ mode: 'none' }} />, 'Company 1 opened a new plant');
    await follow(href, [tonight]);
    const before = scrolled.length;
    grow();
    expect(scrolled).toHaveLength(before + 1);
    expect(scrolled.at(-1)).toContain('Company 1');
    fireEvent.click(screen.getByRole('button', { name: 'Your book' }));
    grow();
    expect(scrolled).toHaveLength(before + 1);
  });

  it('opens at the top, with nothing open, from the plain address', async () => {
    await follow('/briefing', [tonight]);
    expect(screen.queryAllByRole('button', { expanded: true })).toHaveLength(0);
    expect(scrolled).toHaveLength(0);
  });
});
