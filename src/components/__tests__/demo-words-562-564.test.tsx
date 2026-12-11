// @vitest-environment jsdom
/**
 * Rows 562 and 564 (v0.184.0 second looker): no raw UTC stamp or internal id on /trading and /small-caps, no
 * internal words on the home tiles, and no "Finish" button that is not the end of the tour.
 */
import { act, cleanup, fireEvent, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: () => {} }), usePathname: () => '/', useSearchParams: () => new URLSearchParams() }));
Object.defineProperty(window, 'matchMedia', {
  value: (query: string) => ({ matches: false, media: query, addEventListener: () => {}, removeEventListener: () => {}, addListener: () => {}, removeListener: () => {} }),
  configurable: true,
});

import { ActivationSequence } from '@/components/activation/ActivationSequence';
import { MetricStrip } from '@/components/MetricStrip';
import { SignalIntelligenceBoard } from '@/components/smallcaps/SignalIntelligenceBoard';
import { TradingReadiness } from '@/components/trading/TradingReadiness';
import { demoDashboardData } from '@/lib/demo-data';
import type { DashboardData } from '@/types/scanner';
import type { PreTradeReport } from '@/lib/trading/types';

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const sydney = () => vi.spyOn(Intl.DateTimeFormat.prototype, 'resolvedOptions').mockReturnValue({ timeZone: 'Australia/Sydney' } as Intl.ResolvedDateTimeFormatOptions);

describe('row 562: times and ids the reader sees', () => {
  it('/trading shows when it was checked in the reader\'s zone and never the intent id or a raw stamp', () => {
    sydney();
    const report: PreTradeReport = { intentId: 'demo-momentum_recovery-nvda-2026-12-10', passed: false, requiresApproval: true, checks: [], blocking: [], warnings: [], evaluatedAt: '2026-12-10T14:08:31.778Z' };
    const text = render(
      <TradingReadiness
        report={report}
        killSwitches={[]}
        demoIntent={{ symbol: 'NVDA', side: 'buy', orderType: 'limit', quantity: 10, notionalValue: 1850, strategyId: 'momentum_recovery', reasonCode: 'momentum_recovery_entry' }}
      />,
    ).container.textContent ?? '';
    expect(text).toMatch(/Checked 11 Dec, 1:08 am Sydney time/);
    expect(text).not.toContain('2026-12-10T14');
    expect(text).not.toContain('demo-momentum_recovery-nvda-2026-12-10');
    expect(text).not.toMatch(/intent demo/);
  });

  it('/small-caps writes when the board was worked out as visible text, not a hover note', () => {
    sydney();
    const { container } = render(
      <SignalIntelligenceBoard convergence={[]} stats={{ dataPoints: 4, convergentEntities: 1 } as never} generatedAt="2026-12-10T14:01:53.685Z" />,
    );
    expect(container.textContent).toMatch(/Worked out 11 Dec, 1:01 am Sydney time/);
    expect(container.textContent).not.toContain('2026-12-10T14');
    expect(container.querySelector('[title^="Generated"]')).toBeNull();
  });
});

describe('row 564: plain words on the home tiles', () => {
  const account = { ...demoDashboardData, mode: 'supabase' } as unknown as DashboardData;

  function faces(data: DashboardData) {
    vi.useFakeTimers();
    const view = render(<MetricStrip data={data} />);
    let seen = view.container.textContent ?? '';
    for (let i = 0; i < 40; i++) {
      act(() => void vi.advanceTimersByTime(1500));
      seen += view.container.textContent ?? '';
    }
    return seen;
  }

  it('says holdings and watched, hourly or daily, and Lyra’s bot - not Overlay, Backend bot or 1H', () => {
    const seen = faces(account);
    expect(seen).not.toMatch(/Overlay \d/);
    expect(seen).not.toContain('Backend bot');
    expect(seen).not.toMatch(/\d · 1H/);
    expect(seen).toMatch(/\d+ holdings, \d+ watched/);
    expect(seen).toContain('Lyra’s bot');
    expect(seen).toMatch(/\d+ names · (hourly|daily)/);
  });
});

describe('V5-008: the Finish button is the end of the tour', () => {
  it('scene 3 of 4 says Continue, and only the last scene finishes', () => {
    render(<ActivationSequence mode="intro" onDone={() => {}} />);
    const button = (label: RegExp) => Array.from(document.querySelectorAll('button')).find((b) => label.test(b.textContent ?? ''));
    for (let i = 0; i < 2; i++) fireEvent.click(button(/^Continue/)!);
    expect(document.body.textContent).toContain('Tour 3 of 4');
    expect(button(/^Finish$/)).toBeUndefined();
    expect(button(/^Continue/)).toBeDefined();
  });
});
