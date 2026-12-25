// @vitest-environment jsdom
/** Edit brings the add form into view and keeps it there while the rows above it fill in, until the reader moves. */
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AddWatchRuleForm } from '@/components/watchlist/AddWatchRuleForm';
import { WATCHLIST_EDIT_EVENT } from '@/lib/local-watchlist';

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock('@/lib/supabase/client', () => ({ isSupabaseConfigured: () => true }));

let aligned: unknown[] = [];
let watching = new Set<{ grow: () => void; seen: Element[] }>();

/** jsdom lays nothing out, so a test says when the page grew. A disconnected observer hears nothing, as in a browser. */
class PageObserver {
  private readonly entry: { grow: () => void; seen: Element[] };
  constructor(callback: ResizeObserverCallback) {
    this.entry = { grow: () => callback([], this as unknown as ResizeObserver), seen: [] };
  }
  observe(element: Element) {
    this.entry.seen.push(element);
    watching.add(this.entry);
  }
  unobserve() {}
  disconnect() {
    watching.delete(this.entry);
  }
}
const grow = () => [...watching].forEach((entry) => entry.grow());

beforeEach(() => {
  aligned = [];
  watching = new Set();
  vi.useFakeTimers();
  vi.stubGlobal('ResizeObserver', PageObserver);
  vi.stubGlobal('fetch', async () => new Response(JSON.stringify({ ok: true })));
  Element.prototype.scrollIntoView = function (this: Element, how) { aligned.push([this.id, how]); };
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  Reflect.deleteProperty(Element.prototype, 'scrollIntoView');
});

const AT_THE_TOP = ['watch-rule', { block: 'start', behavior: 'instant' }];
const edit = (symbol = 'AMD') => act(() => {
  window.dispatchEvent(new CustomEvent(WATCHLIST_EDIT_EVENT, { detail: { symbol, targetBuyPrice: 100, targetSignalScore: 70 } }));
});
function page() {
  return render(
    <main>
      <button type="button">Elsewhere</button>
      <section id="watch-rule"><AddWatchRuleForm /></section>
    </main>,
  );
}

describe('the add form after Edit', () => {
  it('stays put until an edit is asked for', () => {
    page();
    grow();
    expect(aligned).toEqual([]);
  });

  it('comes to the top with the price box in focus and More already open', () => {
    page();
    let moreOpen: string | null | undefined;
    Element.prototype.scrollIntoView = function () { moreOpen ??= document.querySelector('[aria-controls="watch-rule-more"]')?.getAttribute('aria-expanded'); };
    edit();
    expect(moreOpen).toBe('true');
    expect((document.activeElement as HTMLInputElement).name).toBe('targetPrice');
  });

  it('is brought back to the top each time the page above it grows', () => {
    const { container } = page();
    edit();
    expect(aligned).toEqual([AT_THE_TOP]);
    expect([...watching].flatMap(({ seen }) => seen)).toContain(container.querySelector('main'));
    grow();
    grow();
    expect(aligned).toEqual([AT_THE_TOP, AT_THE_TOP, AT_THE_TOP]);
  });

  it.each([
    ['turns the wheel', () => fireEvent.wheel(window)],
    ['touches the page', () => fireEvent.touchStart(document.body)],
    ['presses anywhere', () => fireEvent(document.body, new Event('pointerdown', { bubbles: true }))],
    ['presses a key that moves the page', () => fireEvent.keyDown(document.body, { key: 'PageDown' })],
    ['goes to another control', () => act(() => screen.getByRole('button', { name: 'Elsewhere' }).focus())],
  ])('is let go once the reader %s', (_what, move) => {
    page();
    edit();
    move();
    grow();
    expect(aligned).toEqual([AT_THE_TOP]);
  });

  it('is still held while the reader types a price', () => {
    page();
    edit();
    fireEvent.keyDown(document.activeElement!, { key: '1' });
    grow();
    expect(aligned).toHaveLength(2);
  });

  it('is let go after three seconds, and when the form goes', () => {
    const { unmount } = page();
    edit();
    act(() => { vi.advanceTimersByTime(3_000); });
    grow();
    expect(aligned).toHaveLength(1);
    edit();
    unmount();
    grow();
    expect(aligned).toHaveLength(2);
  });

  it('is held again for a second edit, by one watcher only', () => {
    page();
    edit();
    fireEvent.wheel(window);
    edit();
    edit('NVDA');
    expect(watching.size).toBe(1);
    grow();
    expect(aligned).toHaveLength(4);
  });
});
