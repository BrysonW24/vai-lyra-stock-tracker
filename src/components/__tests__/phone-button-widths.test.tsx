// @vitest-environment jsdom
/**
 * Audit row 415: icon buttons that were under 28px wide on a phone get a 28px minimum width there.
 * Renders the real components and asserts on the real button nodes (jsdom does no layout, so the
 * class on the node is what can be measured here). Phone standard 3 later raises these to 44px.
 */
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CatalystRadarHelp } from '@/components/CatalystRadarHelp';
import { HoldingsMomentumBoard } from '@/components/HoldingsMomentumBoard';
import { Insight } from '@/components/Insight';
import { PanelCarousel } from '@/components/PanelCarousel';
import { PrimeSetupsHelp } from '@/components/PrimeSetupsHelp';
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
const FLOOR = 'max-sm:min-w-[28px]';

describe('buttons are at least 28px wide on a phone', () => {
  it('the two help buttons', () => {
    render(
      <>
        <PrimeSetupsHelp />
        <CatalystRadarHelp />
      </>,
    );
    // Row 605: each is now a 44px box everywhere (h-11/w-11, pinned to 44px), above the 28px floor.
    for (const name of ['How the 4/4 confirmation works', 'How the catalyst priority works']) {
      expect(screen.getByRole('button', { name }).className.split(' ')).toEqual(expect.arrayContaining(['h-11', 'w-11']));
    }
  });

  it('Previous and Next panel', () => {
    render(<PanelCarousel slides={[{ key: 'a', label: 'A', node: <p>a</p> }, { key: 'b', label: 'B', node: <p>b</p> }]} />);
    // Phone standard 3: raised from the 28px floor to a 44px box on a phone, and so are the tabs.
    for (const name of ['Previous panel', 'Next panel', 'A', 'B']) {
      expect(screen.getByRole('button', { name }).className.split(' ')).toEqual(expect.arrayContaining(['max-sm:min-h-11']));
    }
    for (const name of ['Previous panel', 'Next panel']) {
      expect(screen.getByRole('button', { name }).className.split(' ')).toEqual(expect.arrayContaining(['max-sm:min-w-11']));
    }
  });

  it('Switch insight view, in the panel layout and in the slider layout', () => {
    render(<Insight />);
    const panelSwitch = screen.getAllByRole('button', { name: 'Switch insight view' });
    expect(panelSwitch.length).toBeGreaterThan(0);
    for (const button of panelSwitch) expect(button.className).toContain(FLOOR);
    fireEvent.click(panelSwitch[0]);
    const sliderSwitch = screen.getAllByRole('button', { name: 'Switch insight view' });
    expect(sliderSwitch.length).toBeGreaterThan(0);
    for (const button of sliderSwitch) expect(button.className).toContain(FLOOR);
  });

  it('the holding Collapse button', () => {
    const { portfolio, signals, tickers } = demoDashboardData;
    render(<HoldingsMomentumBoard holdings={portfolio} signals={signals} tickers={tickers} />);
    const collapse = screen.getAllByRole('button', { name: /^(Collapse|Expand) [A-Z.]+$/ });
    expect(collapse.length).toBeGreaterThan(0);
    expect(collapse[0].className).toContain(FLOOR);
  });
});
