// @vitest-environment jsdom
/**
 * Row 572, the rest (the files were in other lanes' pull requests when #504 went up):
 * - /trading drew why a check failed in red and amber at 75%, 4.24 to 1 and 4.0 on the raised
 *   panel. Since learn-live-trading.html (20 Dec) the reason is in full ink and the state is on an
 *   amber tag, so no reason is drawn at a reduced strength.
 * - /trades drew the empty undo cell's dash at 60% of the dim ink, 2.69 to 1 dark and 2.42 light;
 *   it is full dim ink, 5.31 and 5.28. The table frame and row lines use the app's line colour,
 *   not 70% of it.
 * Both screens' small lines are 12px on a phone.
 */
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { TradingReadiness } from '@/components/trading/TradingReadiness';
import { TradeLogView } from '@/components/trades/TradeLogView';
import type { PreTradeCheck, PreTradeReport } from '@/lib/trading/types';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const classesOf = (el: Element) => (el.getAttribute('class') ?? '').split(/\s+/).filter(Boolean);
const smallLinesWithoutFloor = (root: Element) =>
  [...root.querySelectorAll('*')].filter((el) => {
    const cls = classesOf(el);
    return cls.some((c) => /^text-\[(9|10|11)px\]$/.test(c)) && !cls.includes('max-md:text-xs');
  });

describe('/trading says why a check failed in full ink (row 572)', () => {
  // Since learn-live-trading.html (20 Dec): a check is one line, the reason itself, in full ink, and the
  // state is the tag's (a block amber, as the render says: the kit keeps red for "down"). Still no
  // colour at a reduced strength.
  const blocked: PreTradeCheck = { id: 'cash', label: 'Enough cash', passed: false, severity: 'blocking', detail: 'The order needs more cash than the account holds.' } as PreTradeCheck;
  const warned: PreTradeCheck = { id: 'size', label: 'Position size', passed: false, severity: 'warning', detail: 'This would be a large share of the book.' } as PreTradeCheck;
  const report: PreTradeReport = { intentId: 'x', passed: false, requiresApproval: true, checks: [blocked, warned], blocking: [blocked], warnings: [warned], evaluatedAt: '2026-12-11T00:00:00Z' };

  it('draws the reasons in full ink with the state on an amber tag, and every small line 12px on a phone', () => {
    const { container } = render(<TradingReadiness report={report} tradingMode="disabled" killSwitches={[]} demoIntent={{ symbol: 'NVDA', side: 'buy', orderType: 'limit', quantity: 10, notionalValue: 1850, strategyId: 'momentum_recovery', reasonCode: 'momentum_recovery_entry' }} />);
    fireEvent.click(screen.getByRole('button', { name: /Example blocked order/ }));
    // A check the sheet has no words for shows the engine's reason.
    const block = screen.getByText(blocked.detail);
    const warning = screen.getByText(warned.detail);
    for (const el of [block, warning]) {
      expect(classesOf(el)).toContain('text-ink');
      expect(classesOf(el).some((c) => /\/\d+$/.test(c) && /^text-/.test(c))).toBe(false);
    }
    expect(within(block.closest('li')!).getByText('Block').className).toContain('text-accent');
    expect(within(warning.closest('li')!).getByText('Warning').className).toContain('text-accent');
    expect(smallLinesWithoutFloor(container).map((el) => el.textContent?.slice(0, 30))).toEqual([]);
  });
});

describe('/trades draws its quiet marks in full dim ink (row 572)', () => {
  it('shows the empty undo dash at full dim ink, the table in the line colour, small lines 12px on a phone', async () => {
    const log = { id: 'a', created_at: '2026-12-10T01:00:00Z', status: 'undone', side: 'buy', symbol: 'NVDA', quantity_delta: 2, fill_price: 100, avg_cost_before: 0, avg_cost_after: 100, source: 'manual' };
    vi.stubGlobal('fetch', async () => ({ ok: true, status: 200, json: async () => ({ ok: true, logs: [log] }) }));
    const { container } = render(<TradeLogView />);
    const dash = await screen.findByText('-', { selector: 'span' });
    expect(classesOf(dash)).toContain('text-ink-dim');
    expect(classesOf(dash).some((c) => /^text-ink-dim\//.test(c))).toBe(false);
    const frame = container.querySelector('table')?.parentElement as HTMLElement;
    expect(classesOf(frame)).toContain('border-line');
    for (const row of container.querySelectorAll('tbody tr')) expect(classesOf(row)).toContain('border-line');
    expect([...container.querySelectorAll('[class*="border-line/"]')]).toHaveLength(0);
    expect(smallLinesWithoutFloor(container).map((el) => el.textContent?.slice(0, 30))).toEqual([]);
  });
});
