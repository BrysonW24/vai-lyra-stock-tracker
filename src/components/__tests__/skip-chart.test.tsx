// @vitest-environment jsdom
/** Audit V4-158: a "Skip chart" link sits before the chart frame and lands after it. */
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { TickerChartView } from '@/components/TickerChartView';

vi.mock('next/navigation', () => ({ useRouter: () => ({ back: vi.fn(), push: vi.fn() }) }));
vi.mock('@/components/TradingViewChart', () => ({
  DEFAULT_CHART_INDICATORS: { bb: false, rsi: false, macd: false },
  TradingViewChart: () => <iframe title="advanced chart TradingView widget" />,
}));
vi.mock('@/components/PineExportButton', () => ({ PineExportButton: () => null }));

afterEach(cleanup);

describe('Skip chart (V4-158)', () => {
  it('is a link before the chart that targets a stop after it', () => {
    const { container } = render(<TickerChartView symbol="NVDA" exchange="NASDAQ" companyName="Nvidia" fullSetup={false} />);
    const link = screen.getByRole('link', { name: 'Skip chart' });
    const frame = container.querySelector('iframe') as HTMLElement;
    const target = container.querySelector('#after-chart') as HTMLElement;
    expect(link.getAttribute('href')).toBe('#after-chart');
    expect(target.tabIndex).toBe(-1);
    // Document order: link, then the frame, then the landing point.
    expect(link.compareDocumentPosition(frame) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(frame.compareDocumentPosition(target) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });
});
