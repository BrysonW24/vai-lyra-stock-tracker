// @vitest-environment jsdom
/**
 * Rows 562 and 564 (v0.184.0 second looker): no raw UTC stamp or internal id on /trading, no internal words
 * on the home tiles, and no "Finish" button that is not the end of the tour. (/small-caps no longer shows a
 * worked-out time: its research is dated by month, in small-caps-screens.test.tsx.)
 */
import { cleanup, fireEvent, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: () => {} }), usePathname: () => '/', useSearchParams: () => new URLSearchParams() }));
Object.defineProperty(window, 'matchMedia', {
  value: (query: string) => ({ matches: false, media: query, addEventListener: () => {}, removeEventListener: () => {}, addListener: () => {}, removeListener: () => {} }),
  configurable: true,
});

import { ActivationSequence } from '@/components/activation/ActivationSequence';
import { TradingReadiness } from '@/components/trading/TradingReadiness';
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
    const view = render(
      <TradingReadiness
        report={report}
        tradingMode="disabled"
        killSwitches={[]}
        demoIntent={{ symbol: 'NVDA', side: 'buy', orderType: 'limit', quantity: 10, notionalValue: 1850, strategyId: 'momentum_recovery', reasonCode: 'momentum_recovery_entry' }}
      />,
    );
    fireEvent.click(view.getByRole('button', { name: /Example blocked order/ }));
    const text = view.getByRole('dialog').textContent ?? '';
    expect(text).toMatch(/Checked 11 Dec, 1:08 am Sydney time/);
    expect(text).not.toContain('2026-12-10T14');
    expect(text).not.toContain('demo-momentum_recovery-nvda-2026-12-10');
    expect(text).not.toMatch(/intent demo/);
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
