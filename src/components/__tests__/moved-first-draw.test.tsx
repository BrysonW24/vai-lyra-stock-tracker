// @vitest-environment jsdom
/**
 * Home's What moved card before the first paint. Only the browser knows what is owned, so the server sends the card
 * with the mark the early script's word reads: its room is there from the start for someone who owns something, and
 * for anyone else neither the card nor its cell takes any. Held to the real stylesheet and the real early script.
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { renderToString } from 'react-dom/server';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SimpleMoved } from '@/components/simple/SimpleMoved';
import { demoDashboardData } from '@/lib/demo-data';
import { SETUP_FIRST_DRAW_SCRIPT } from '@/lib/setup-first-draw';
import type { DashboardData } from '@/types/scanner';

vi.mock('next/link', () => ({ default: ({ href, children, ...props }: { href: string; children: ReactNode }) => <a href={href} {...props}>{children}</a> }));
vi.mock('@/lib/use-solo-quotes', () => ({ useSoloQuotes: () => ({}) }));

const css = readFileSync(path.join(process.cwd(), 'src/app/globals.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const rules = (css.match(/[^{}]+\{[^{}]*\}/g) ?? []).filter((rule) => rule.includes('data-setup')).join('\n');
const solo: DashboardData = { ...demoDashboardData, mode: 'solo', generatedFrom: 'demo', signals: [], watchlist: [], portfolio: [], unavailable: false, baseCurrency: null, fx: null };

/** The page as the server sends it, with the early script run over what this browser keeps. */
function firstDrawing(kept: Record<string, string>) {
  localStorage.clear();
  for (const [key, value] of Object.entries(kept)) localStorage.setItem(key, value);
  document.documentElement.removeAttribute('data-setup');
  new Function(SETUP_FIRST_DRAW_SCRIPT)();
  const style = document.createElement('style');
  style.textContent = rules;
  document.head.append(style);
  document.body.innerHTML = `<div data-widget="moved">${renderToString(<SimpleMoved data={solo} />)}</div>`;
  return { cell: document.querySelector<HTMLElement>('[data-widget="moved"]')!, card: document.querySelector<HTMLElement>('[data-setup-if="holds"]')! };
}
const shown = (element: HTMLElement) => getComputedStyle(element).display !== 'none';

afterEach(() => {
  document.head.querySelectorAll('style').forEach((style) => style.remove());
  document.body.innerHTML = '';
  document.documentElement.removeAttribute('data-setup');
  localStorage.clear();
});

describe("What moved your portfolio, in the page's first drawing", () => {
  it('is sent with its whole room, marked for someone who owns something', () => {
    const { card } = firstDrawing({});
    expect(card.querySelector('h2')?.textContent).toBe('What moved your portfolio');
    expect(card.querySelectorAll('[data-skeleton]')).toHaveLength(5);
    expect(card.querySelector('[data-moved-foot]')).toBeTruthy();
  });

  it('shows from the first paint for someone who owns something', () => {
    const { cell, card } = firstDrawing({ 'lyra.portfolio.holdings': JSON.stringify([{ symbol: 'NVDA', quantity: 2, averageBuyPrice: 100 }]) });
    expect(document.documentElement.getAttribute('data-setup')).toContain('holds');
    expect(shown(card)).toBe(true);
    expect(shown(cell)).toBe(true);
  });

  it('takes no room, and its cell no gap, for someone who owns nothing', () => {
    const { cell, card } = firstDrawing({ 'lyra.watchlist.items': JSON.stringify([{ symbol: 'AMD' }]) });
    expect(shown(card)).toBe(false);
    expect(shown(cell)).toBe(false);
  });
});
