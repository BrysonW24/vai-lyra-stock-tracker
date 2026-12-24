// @vitest-environment jsdom
/** The Paper Bot's fact card shows only facts that say where they were checked, with that page as a link. */
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Insight } from '@/components/Insight';
import { SOURCED_FACTS } from '@/lib/finance-facts';

beforeEach(() => {
  window.localStorage.clear();
  vi.useFakeTimers();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const card = (container: HTMLElement) => container.querySelector('section')!;
/** The fact on the card, found by its whole body, with the link beside it. */
const shown = () => {
  const fact = SOURCED_FACTS.find((item) => screen.queryByText(item.body));
  return { fact, link: screen.queryByRole('link', { name: /opens in a new tab/ }) };
};
const wait = (ms: number) => act(() => { vi.advanceTimersByTime(ms); });

describe('the Paper Bot fact card', () => {
  it('shows a sourced fact and links to that fact\'s own page, through a whole turn of the list', () => {
    render(<Insight />);
    const seen = new Set<string>();
    for (let turn = 0; turn < SOURCED_FACTS.length; turn += 1) {
      const { fact, link } = shown();
      expect(fact, 'the fact on the card is a sourced one').toBeTruthy();
      expect(link?.getAttribute('href')).toBe(fact!.url);
      expect(link?.textContent).toContain(fact!.source);
      seen.add(fact!.id);
      wait(20_000);
    }
    expect(seen.size).toBe(SOURCED_FACTS.length);
  });

  it('keeps the link outside the button that asks for another fact', () => {
    render(<Insight />);
    expect(shown().link?.closest('button')).toBeNull();
    const before = shown().fact!.id;
    fireEvent.click(screen.getByText(shown().fact!.body));
    expect(shown().fact!.id).not.toBe(before);
  });

  it('holds the fact while a pointer or the keyboard is on the card, and moves on after', () => {
    const { container } = render(<Insight />);
    const first = shown().fact!.id;
    fireEvent.pointerEnter(card(container));
    wait(60_000);
    expect(shown().fact!.id).toBe(first);
    fireEvent.pointerLeave(card(container));
    wait(20_000);
    const second = shown().fact!.id;
    expect(second).not.toBe(first);

    act(() => shown().link!.focus());
    wait(60_000);
    expect(shown().fact!.id).toBe(second);
    act(() => shown().link!.blur());
    wait(20_000);
    expect(shown().fact!.id).not.toBe(second);
  });

  it('the moving view links each fact too, and only its first copy is in the Tab order', () => {
    const { container } = render(<Insight />);
    fireEvent.click(screen.getAllByRole('button', { name: 'Switch insight view' })[0]!);
    const links = [...container.querySelectorAll<HTMLAnchorElement>('a[target="_blank"]')];
    const pages = SOURCED_FACTS.slice(0, 16).map((fact) => fact.url);
    expect(links.filter((link) => link.tabIndex !== -1).map((link) => link.getAttribute('href'))).toEqual(pages);
    for (const link of links.filter((item) => item.tabIndex === -1)) expect(link.closest('[aria-hidden="true"]')).toBeTruthy();
  });
});
