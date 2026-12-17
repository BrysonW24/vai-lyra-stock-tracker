// @vitest-environment jsdom
/**
 * Row 593 (audit V8-016): Home's "Expand all" / "Collapse all" button, and the Reset beside it,
 * paint at 12px (no smaller than the app's floor) and are 44px tall on a phone.
 */
import { cleanup, render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { HoldingsMomentumBoard } from '@/components/HoldingsMomentumBoard';
import { demoDashboardData } from '@/lib/demo-data';

vi.mock('next/link', () => ({
  default: ({ href, children, className }: { href: string; children: ReactNode; className?: string }) => (
    <a href={href} className={className}>
      {children}
    </a>
  ),
}));
vi.mock('@/components/TradingViewChart', () => ({ TradingViewChart: () => null, DEFAULT_CHART_INDICATORS: {} }));
vi.mock('@/components/HoldingSetupSlide', () => ({ HoldingSetupSlide: () => null }));
vi.mock('@/components/HoldingIntelSlide', () => ({ HoldingIntelSlide: () => null }));
vi.mock('@/components/TickerLogo', () => ({ TickerLogo: () => null }));
afterEach(cleanup);

describe('the Expand all button (row 593)', () => {
  it('is 12px text with a 44px tap target on a phone, and so is Reset', () => {
    const { portfolio, signals, tickers } = demoDashboardData;
    render(<HoldingsMomentumBoard holdings={portfolio} signals={signals} tickers={tickers} />);
    const toggle = screen.getByRole('button', { name: /^(Expand|Collapse) all$/ });
    expect(toggle.getAttribute('title')).toMatch(/^(Expand|Collapse) every holding$/);
    for (const button of [toggle, screen.getByRole('button', { name: 'Reset' })]) {
      const classes = button.className.split(/\s+/);
      expect(classes).toContain('text-xs');
      expect(classes.some((c) => /^text-\[(9|10|11)px\]$/.test(c))).toBe(false);
      // 44px on a phone and with touch, 28px with a mouse from md up (was 44px below sm only).
      expect(classes).toEqual(expect.arrayContaining(['min-h-11', 'md:min-h-7', 'md:[@media(pointer:coarse)]:min-h-11']));
    }
  });
});
