// @vitest-environment jsdom
/**
 * Home's What moved card before the first paint. Only the browser knows what is owned, so the server sends the card
 * with the mark the early script's word reads. Here: what is sent, and what the real early script says of this
 * browser. That the stylesheet then shows or takes away the card and its cell is checked in a real browser, which is
 * the only thing that applies it (tests/e2e/moved-first-draw.e2e.ts).
 */
import { renderToString } from 'react-dom/server';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SimpleMoved } from '@/components/simple/SimpleMoved';
import { demoDashboardData } from '@/lib/demo-data';
import { SETUP_FIRST_DRAW_SCRIPT } from '@/lib/setup-first-draw';
import type { DashboardData } from '@/types/scanner';

vi.mock('next/link', () => ({ default: ({ href, children, ...props }: { href: string; children: ReactNode }) => <a href={href} {...props}>{children}</a> }));
vi.mock('@/lib/use-solo-quotes', () => ({ useSoloQuotes: () => ({}) }));

const solo: DashboardData = { ...demoDashboardData, mode: 'solo', generatedFrom: 'demo', signals: [], watchlist: [], portfolio: [], unavailable: false, baseCurrency: null, fx: null };

/** The card as the server sends it, with the early script run over what this browser keeps. */
function firstDrawing(kept: Record<string, string>) {
  localStorage.clear();
  for (const [key, value] of Object.entries(kept)) localStorage.setItem(key, value);
  document.documentElement.removeAttribute('data-setup');
  new Function(SETUP_FIRST_DRAW_SCRIPT)();
  document.body.innerHTML = `<div data-widget="moved">${renderToString(<SimpleMoved data={solo} />)}</div>`;
  const cell = document.querySelector<HTMLElement>('[data-widget="moved"]')!;
  return { card: cell.firstElementChild as HTMLElement, only: cell.childElementCount === 1, said: (document.documentElement.getAttribute('data-setup') ?? '').split(' ') };
}

afterEach(() => {
  document.body.innerHTML = '';
  document.documentElement.removeAttribute('data-setup');
  localStorage.clear();
});

describe("What moved your portfolio, in the page's first drawing", () => {
  it('is sent with every row and line it can have, all but the first marked for the early script', () => {
    const { card } = firstDrawing({});
    expect(card.querySelector('h2')?.textContent).toBe('What moved your portfolio');
    const marks = (what: string) => [...card.querySelectorAll(what)].map((part) => part.getAttribute('data-setup-if'));
    expect(marks('[data-skeleton]')).toEqual([null, 'row-2', 'row-3', 'row-4', 'row-5']);
    expect(marks('[data-foot-line]')).toEqual([null, 'holds-mixed', 'holds-mixed']);
  });

  it('is the only thing in its cell, and waits on the word for someone who owns something', () => {
    const { card, only } = firstDrawing({});
    expect(only).toBe(true);
    expect(card.getAttribute('data-setup-if')).toBe('holds');
  });

  it('is given that word by the early script when this browser keeps a holding', () => {
    const { said } = firstDrawing({ 'lyra.portfolio.holdings': JSON.stringify([{ symbol: 'NVDA', quantity: 2, averageBuyPrice: 100 }]) });
    expect(said).toContain('holds');
  });

  it('is given a word for each more name this browser keeps, at most five, and one for shares in two currencies', () => {
    const words = (...symbols: string[]) =>
      firstDrawing({ 'lyra.portfolio.holdings': JSON.stringify(symbols.map((symbol) => ({ symbol, quantity: 1, averageBuyPrice: 10 }))) }).said.filter((word) => /^(row-|holds-mixed)/.test(word));
    expect(words('NVDA')).toEqual([]);
    // Two purchases of one name are one row.
    expect(words('NVDA', 'nvda', 'AMD')).toEqual(['row-2']);
    expect(words('BHP.AX', 'CBA.AX', 'CSL.AX')).toEqual(['row-2', 'row-3']);
    expect(words('NVDA', 'BHP.AX')).toEqual(['row-2', 'holds-mixed']);
    expect(words('A', 'B', 'C', 'D', 'E', 'F', 'G')).toEqual(['row-2', 'row-3', 'row-4', 'row-5']);
  });

  it('is not given it when this browser keeps only names to watch, or nothing', () => {
    expect(firstDrawing({ 'lyra.watchlist.items': JSON.stringify([{ symbol: 'AMD' }]) }).said).not.toContain('holds');
    expect(firstDrawing({}).said).not.toContain('holds');
  });
});
