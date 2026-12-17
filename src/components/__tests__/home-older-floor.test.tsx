// @vitest-environment jsdom
/**
 * Home's older parts keep the floor: nothing under 12px, and every button, link, box and picker 44px
 * on a phone and with touch and at least 28px with a mouse on a laptop. Looks only: every number,
 * slot, saved target and alert choice is unchanged.
 */
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('next/link', () => ({
  default: ({ href, children, className, 'aria-label': label }: { href: string; children: ReactNode; className?: string; 'aria-label'?: string }) => (
    <a href={href} className={className} aria-label={label}>
      {children}
    </a>
  ),
}));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }) }));
vi.mock('@/components/TradingViewChart', () => ({ TradingViewChart: () => null, DEFAULT_CHART_INDICATORS: {} }));
vi.mock('@/components/TickerLogo', () => ({ TickerLogo: () => null }));

import { HoldingsMomentumBoard } from '@/components/HoldingsMomentumBoard';
import { HoldingSetupSlide } from '@/components/HoldingSetupSlide';
import { HoldingIntelSlide } from '@/components/HoldingIntelSlide';
import { GoalTargetEditor } from '@/components/GoalTargetEditor';
import { UnmuteAlertsButton } from '@/components/simple/UnmuteAlertsButton';
import { demoDashboardData } from '@/lib/demo-data';

afterEach(cleanup);

const UNDER_FLOOR = /\btext-\[(8|9|10|11)(\.5)?px\]|\btext-2xs\b/;
const under = (root: ParentNode) =>
  Array.from(root.querySelectorAll<HTMLElement>('[class]'))
    .filter((el) => UNDER_FLOOR.test(String(el.getAttribute('class'))))
    .map((el) => el.textContent);
const BASE_44 = /(^|\s)(min-h-11|h-11|min-h-\[44px\]|min-h-\[(4[4-9]|[5-9]\d)px\])(\s|$)/;
const LAPTOP_UNDER_28 = /(^|\s)(sm|md|lg):(min-h|h)-(0|[1-6])(\s|$)/;
const shortControls = (root: ParentNode) =>
  Array.from(root.querySelectorAll<HTMLElement>('button, a[href], input:not([type="checkbox"]):not([type="radio"]), select'))
    .filter((el) => el.getAttribute('role') !== 'switch')
    .filter((el) => {
      const c = String(el.getAttribute('class'));
      return !BASE_44.test(c) || LAPTOP_UNDER_28.test(c);
    })
    .map((el) => el.getAttribute('aria-label') ?? el.getAttribute('title') ?? el.textContent);

describe("Home's holdings board", () => {
  it('draws every holding, its slides and its controls at 12px or more, 44px on touch and 28px with a mouse', () => {
    const { portfolio, signals, tickers } = demoDashboardData;
    const { container } = render(<HoldingsMomentumBoard holdings={portfolio} signals={signals} tickers={tickers} />);
    expect(container.querySelectorAll('select').length).toBeGreaterThan(0);
    expect(under(container)).toEqual([]);
    expect(shortControls(container)).toEqual([]);
    const collapse = screen.getAllByRole('button', { name: /^(Collapse|Expand) [A-Z.]+$/ })[0]!;
    expect(collapse.className.split(' ')).toEqual(expect.arrayContaining(['h-11', 'w-11', 'md:h-7', 'md:w-7']));
  });

  it('draws the setup and intel slides on their own at 12px or more', () => {
    const signal = demoDashboardData.signals[0]!;
    const setup = render(<HoldingSetupSlide signal={signal} ticker={demoDashboardData.tickers[0]} />);
    expect(under(setup.container)).toEqual([]);
    setup.unmount();
    const intel = render(<HoldingIntelSlide symbol={signal.symbol} intel={{ feed: [], hypeMap: {}, source: 'sample' }} pageMode="demo" />);
    expect(under(intel.container)).toEqual([]);
  });
});

describe('the goal target editor', () => {
  it('closed and open: 12px, every button and the amount box 44px on touch and 28px with a mouse', () => {
    const { container } = render(<GoalTargetEditor currentTarget={5000} />);
    expect(shortControls(container)).toEqual([]);
    fireEvent.click(screen.getByRole('button', { name: /Edit target/ }));
    expect(container.querySelector('input')).toBeTruthy();
    expect(under(container)).toEqual([]);
    expect(shortControls(container)).toEqual([]);
  });
});

describe('the muted-alerts button', () => {
  it('is 44px on touch and 28px with a mouse', () => {
    const { container } = render(<UnmuteAlertsButton />);
    expect(shortControls(container)).toEqual([]);
  });
});
