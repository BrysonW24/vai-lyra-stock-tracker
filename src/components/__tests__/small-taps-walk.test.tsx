// @vitest-environment jsdom
/**
 * Small taps Lyra-walk measured on 0.388.0: the chart tool toggles (BB 29px, RSI 32px wide at 375) and the
 * 404 bar's Lyra mark (32px wide) are 44px both ways, the chart tools read at the 12px floor, and the More
 * detail row (18px at 1280) is at least 28px for a mouse.
 */
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { TickerChartView } from '@/components/TickerChartView';
import { SystemBar } from '@/components/SystemMessage';
import { TickerDetail } from '@/components/TickerDetail';
import { demoDashboardData } from '@/lib/demo-data';

vi.mock('next/navigation', () => ({ useRouter: () => ({ back: vi.fn(), push: vi.fn() }) }));
vi.mock('next/link', () => ({ default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => <a href={href} {...rest}>{children}</a> }));
vi.mock('@/components/TradingViewChart', () => ({
  DEFAULT_CHART_INDICATORS: { bb: false, rsi: true, macd: true },
  TradingViewChart: () => <iframe title="advanced chart TradingView widget" />,
}));
vi.mock('@/components/PineExportButton', () => ({ PineExportButton: () => null }));
vi.mock('@/lib/account-save', () => ({ accountSave: vi.fn() }));

afterEach(cleanup);

describe('small taps from the 0.388.0 walk', () => {
  it('makes every chart tool toggle a 44px tap both ways, at 12px or more', () => {
    const { container } = render(<TickerChartView symbol="NVDA" exchange="NASDAQ" companyName="Nvidia" fullSetup={false} />);
    for (const name of ['BB', 'RSI', 'MACD']) {
      const classes = screen.getByRole('button', { name }).className.split(/\s+/);
      expect(classes).toContain('min-h-[44px]');
      expect(classes).toContain('min-w-11');
    }
    const tiny = [...container.querySelectorAll('[class]')].filter((el) => /text-\[(?:[0-9]|1[01])px\]/.test(el.getAttribute('class') ?? ''));
    expect(tiny.map((el) => el.textContent)).toEqual([]);
  });

  it('keeps the More detail row 44px tall on a phone and at least 28px for a mouse', () => {
    const intel = { news: [], newsSource: 'live' as const, events: [], eventsSource: 'live' as const, pageMode: 'supabase' as const };
    const { container } = render(<TickerDetail signal={demoDashboardData.signals[0]!} intel={intel} chart={<div />} book={<div />} />);
    const classes = container.querySelector('[data-testid="ticker-more"] > summary')!.className.split(/\s+/);
    expect(classes).toContain('min-h-[44px]');
    expect(classes).toContain('sm:min-h-[28px]');
    expect(classes).not.toContain('sm:min-h-0');
  });

  it('gives the 404 bar\'s Lyra mark a 44px square tap', () => {
    render(<SystemBar />);
    const classes = screen.getByRole('link', { name: 'Lyra home' }).className.split(/\s+/);
    expect(classes).toContain('min-h-11');
    expect(classes).toContain('min-w-11');
  });
});
