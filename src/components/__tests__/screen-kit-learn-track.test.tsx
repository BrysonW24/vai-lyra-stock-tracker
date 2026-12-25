// @vitest-environment jsdom
/**
 * learn-home.html's open track: the track's bar on its LessonCard, and the topics card of link chips.
 */
import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { kitChipClass, kitLabelClass } from '@/components/ScreenKit';
import { LessonCard } from '@/components/ScreenKitCards';
import { ChipLinks } from '@/components/ScreenKitForms';

afterEach(cleanup);

const classes = (el: Element) => (el.getAttribute('class') ?? '').split(/\s+/);

describe('LessonCard progress, the open track bar', () => {
  it('draws an 8px round bar 10px under the line, filled to the share, and not read', () => {
    const { container } = render(<LessonCard label="Track · 2 of 5 done" line="Trade with a calm head." progress={0.4} />);
    const line = screen.getByRole('heading', { name: 'Trade with a calm head.' });
    const bar = line.nextElementSibling!;
    expect(bar.getAttribute('aria-hidden')).toBe('true');
    expect(classes(bar)).toEqual(expect.arrayContaining(['mt-[10px]', 'h-[8px]', 'rounded-full', 'bg-track', 'overflow-hidden']));
    const fill = bar.firstElementChild as HTMLElement;
    expect(classes(fill)).toEqual(expect.arrayContaining(['h-full', 'rounded-full', 'bg-blue']));
    expect(fill.style.width).toBe('40%');
    // Inside the card's 16px: the head keeps its padding, so the bar ends 16px above the foot.
    expect(classes(line.parentElement!)).toContain('p-[16px]');
    // The count is said once, in the label's words.
    expect(container.textContent).toBe('Track · 2 of 5 done' + 'Trade with a calm head.');
  });

  it('keeps the share between none and all', () => {
    const { rerender } = render(<LessonCard label="Track" line="Line." progress={1.4} />);
    const fill = () => screen.getByRole('heading', { name: 'Line.' }).nextElementSibling!.firstElementChild as HTMLElement;
    expect(fill().style.width).toBe('100%');
    rerender(<LessonCard label="Track" line="Line." progress={-0.2} />);
    expect(fill().style.width).toBe('0%');
  });

  it('draws no bar without a share, or with one that is not a number', () => {
    const { rerender } = render(<LessonCard label="Track" line="Line." />);
    expect(screen.getByRole('heading', { name: 'Line.' }).nextElementSibling).toBeNull();
    rerender(<LessonCard label="Track" line="Line." progress={Number.NaN} />);
    expect(screen.getByRole('heading', { name: 'Line.' }).nextElementSibling).toBeNull();
  });
});

describe('ChipLinks, a card of link chips', () => {
  const items = [
    { label: 'Position sizing', href: '/education?topic=position-sizing' },
    { label: 'Trimming a sharp move', href: '/education?topic=trimming' },
    { label: 'Overextension risk', href: '/education?topic=overextension' },
  ];

  it('is a card titled in the label look, with each chip a link', () => {
    render(<ChipLinks title="Topics in this track" items={items} />);
    const card = screen.getByRole('region', { name: 'Topics in this track' });
    const title = within(card).getByRole('heading', { name: 'Topics in this track' });
    expect(title.className).toContain(kitLabelClass);
    const links = within(card).getAllByRole('link');
    expect(links.map((link) => [link.textContent, link.getAttribute('href')])).toEqual(items.map((item) => [item.label, item.href]));
  });

  it('draws each chip 44px, round, 16px sides, 14px ink-2 on the panel with the strong line, 8px apart', () => {
    render(<ChipLinks title="Topics in this track" items={items} />);
    const chip = screen.getByRole('link', { name: 'Position sizing' });
    expect(classes(chip)).toEqual(expect.arrayContaining(['min-h-11', 'rounded-full', 'px-[16px]', 'text-sub']));
    expect(chip.className).toContain(kitChipClass);
    expect(classes(screen.getByRole('list', { name: 'Topics in this track' }))).toContain('gap-[8px]');
  });

  it('sets the chips 8px under the title, 16px from the sides and 12px off the foot', () => {
    render(<ChipLinks title="Topics in this track" items={items} />);
    const inset = screen.getByRole('list', { name: 'Topics in this track' }).parentElement!;
    expect(classes(inset)).toEqual(expect.arrayContaining(['mt-[8px]', 'mx-[16px]', 'mb-[12px]']));
    expect(classes(screen.getByRole('heading', { name: 'Topics in this track' }))).toEqual(expect.arrayContaining(['px-[16px]', 'pt-[12px]']));
  });

  it('draws two topics that open the same page as two chips', () => {
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {});
    render(<ChipLinks title="Topics in this track" items={[{ label: 'Position sizing', href: '/education' }, { label: 'Overextension risk', href: '/education' }]} />);
    expect(screen.getAllByRole('link').map((link) => link.textContent)).toEqual(['Position sizing', 'Overextension risk']);
    expect(errors).not.toHaveBeenCalled();
    errors.mockRestore();
  });

  it('draws nothing for no links', () => {
    const { container } = render(<ChipLinks title="Topics in this track" items={[]} />);
    expect(container.innerHTML).toBe('');
  });
});
