// @vitest-environment jsdom
/**
 * The founder, 21 Dec: the tapes were "absolutely flying ... unreadable". Each had a fixed time for one
 * loop, so 120 headlines went by at 474 pixels a second. jsdom has no layout, so the widths are given here;
 * tests/e2e/tapes.e2e.ts measures the real ones in a browser.
 */
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Tape, type TapeItem } from '@/components/Tape';

const LEAD = 90;
const HOLD = 44;
let row = 1_120;
let letter = 6.8;
let resized: (() => void)[] = [];
let seen: ((entries: { isIntersecting: boolean }[]) => void)[] = [];

const loopWidth = (words: string[]) => words.reduce((width, text) => width + text.length * letter + 16, 0);
const items = (count: number): TapeItem[] =>
  Array.from({ length: count }, (_, i) => {
    const words = `Example headline ${i} ${'x'.repeat((i % 5) * 10)}`;
    return { key: String(i), words, draw: (copy) => <a href="https://example.com/story" aria-hidden={copy || undefined}>{words}</a> };
  });
const tape = (count: number) => <Tape name="News" lead={<span>News</span>} kind="headlines" still="scroll" items={items(count)} />;

beforeEach(() => {
  row = 1_120;
  letter = 6.8;
  resized = [];
  seen = [];
  vi.stubGlobal('ResizeObserver', class {
    constructor(callback: () => void) { resized.push(callback); }
    observe() {}
    disconnect() {}
  });
  vi.stubGlobal('IntersectionObserver', class {
    constructor(callback: (entries: { isIntersecting: boolean }[]) => void) { seen.push(callback); }
    observe() {}
    disconnect() {}
  });
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockImplementation(function (this: HTMLElement) {
    return this.classList.contains('tape') ? row : 0;
  });
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
    const width = this.parentElement?.classList.contains('tape') && this.tagName === 'SPAN'
      ? LEAD
      : this.parentElement?.classList.contains('w-max') ? loopWidth([...this.querySelectorAll('a')].map((link) => link.textContent ?? '')) : 0;
    return { width } as DOMRect;
  });
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const run = () => document.querySelector('.tape-run') as HTMLElement | null;
const box = () => document.querySelector('.tape') as HTMLElement;
const seconds = () => Number.parseFloat(run()!.style.animationDuration);

describe('a tape', () => {
  it.each([2, 12, 120])('with %i entries never moves faster than 50px a second, and never shows a gap', (count) => {
    for (const width of [343, 1_120, 1_280]) {
      row = width;
      render(tape(count));
      const loop = loopWidth(items(count).map((item) => item.words));
      if (loop <= width - LEAD) {
        expect(run()).toBeNull();
      } else {
        expect(loop / seconds()).toBeLessThanOrEqual(50);
        expect(loop / seconds()).toBeGreaterThan(40);
        // It moves left by one copy, so at the end of the loop only the other copies are left to fill the row.
        const left = run()!.children.length - 1;
        expect(left * loop).toBeGreaterThanOrEqual(width - LEAD - HOLD);
      }
      cleanup();
    }
  });

  it('stands still with no hold button and no second copy when everything fits, and moves again when it does not', () => {
    render(tape(2));
    expect(run()).toBeNull();
    expect(screen.queryByRole('button', { name: 'Pause the News tape' })).toBeNull();
    expect(screen.getAllByRole('link')).toHaveLength(2);

    row = 343;
    act(() => resized.forEach((callback) => callback()));
    expect(run()?.children).toHaveLength(2);
    expect(screen.getByRole('button', { name: 'Pause the News tape' })).toBeTruthy();
  });

  it('measures again when its content gets wider', () => {
    render(tape(12));
    const before = seconds();
    letter = 9;
    act(() => resized.forEach((callback) => callback()));
    expect(seconds()).toBeGreaterThan(before);
    expect(loopWidth(items(12).map((item) => item.words)) / seconds()).toBeCloseTo(45, 0);
  });

  it('keeps its place when that changes the time of a loop, however long it has run', () => {
    render(tape(12));
    const before = seconds();
    // 500 loops: hours on a tape this long. A hundredth of a second out each loop would show here.
    const moving = { currentTime: before * 1000 * 500.25 };
    run()!.getAnimations = () => [moving as unknown as Animation];
    letter = 6.9;
    act(() => resized.forEach((callback) => callback()));
    expect(seconds()).not.toBe(before);
    expect(moving.currentTime / (seconds() * 1000)).toBeCloseTo(0.25, 3);
  });

  it('waits under a finger, off the screen and in a hidden tab, and a mouse press does not stop it', () => {
    render(tape(12));
    const waits = () => box().hasAttribute('data-waits');
    const row = run()!.parentElement!;
    fireEvent(row, new MouseEvent('pointerdown', { bubbles: true }));
    expect(waits()).toBe(false);
    const finger = new MouseEvent('pointerdown', { bubbles: true });
    Object.defineProperty(finger, 'pointerType', { value: 'touch' });
    fireEvent(row, finger);
    expect(waits()).toBe(true);
    fireEvent.pointerCancel(row);
    expect(waits()).toBe(false);

    act(() => seen.forEach((callback) => callback([{ isIntersecting: false }])));
    expect(waits()).toBe(true);
    act(() => seen.forEach((callback) => callback([{ isIntersecting: true }])));
    expect(waits()).toBe(false);

    const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(true);
    fireEvent(document, new Event('visibilitychange'));
    expect(waits()).toBe(true);
    hidden.mockReturnValue(false);
    fireEvent(document, new Event('visibilitychange'));
    expect(waits()).toBe(false);
  });
});
