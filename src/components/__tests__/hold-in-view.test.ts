// @vitest-environment jsdom
/** Where the shared hold puts its target. When it lets go is in watchlist/__tests__/edit-form-holds-still.test.tsx. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { holdInView } from '@/components/hold-in-view';

let grow = () => {};
let watched: Element[] = [];
let release = () => {};

beforeEach(() => {
  watched = [];
  vi.stubGlobal('ResizeObserver', class {
    constructor(callback: () => void) { grow = callback; }
    observe(element: Element) { watched.push(element); }
    unobserve() {}
    disconnect() { grow = () => {}; }
  });
  document.body.innerHTML = '<main><div><p>Above</p><section>Target</section></div></main>';
});
afterEach(() => {
  release();
  vi.unstubAllGlobals();
  document.body.innerHTML = '';
  Reflect.deleteProperty(Element.prototype, 'scrollIntoView');
  Reflect.deleteProperty(document.documentElement, 'scrollBy');
});

const target = () => document.querySelector<HTMLElement>('section')!;

describe('holdInView', () => {
  it('watches every box around the target, whatever fills them', () => {
    release = holdInView(target());
    expect(watched.map((element) => element.tagName)).toEqual(['DIV', 'MAIN']);
  });

  it('puts the target at the side it is given, each time', () => {
    const put: unknown[] = [];
    Element.prototype.scrollIntoView = (how) => { put.push(how); };
    release = holdInView(target(), 'nearest');
    grow();
    expect(put).toEqual([{ block: 'nearest', behavior: 'instant' }, { block: 'nearest', behavior: 'instant' }]);
  });

  it('puts a row back at the height it was at, by where the row is now', () => {
    // The row is 500 down the screen, then a card above it grows by 180 after it was put back.
    let top = 500;
    vi.spyOn(target(), 'getBoundingClientRect').mockImplementation(() => ({ top }) as DOMRect);
    document.documentElement.scrollBy = ((how: ScrollToOptions) => { top -= how.top ?? 0; }) as typeof document.documentElement.scrollBy;
    release = holdInView(target(), 220);
    expect(top).toBe(220);
    top += 180;
    grow();
    expect(top).toBe(220);
    grow();
    expect(top).toBe(220);
  });
});
