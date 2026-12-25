// @vitest-environment jsdom
/**
 * /trading as learn-live-trading-v3.html draws it: Off over seven empty steps, a hollow dot and one line a
 * gate with what it needs one tap down, the Paper Bot as the main button, and the two sheets in the render's words: the switches' short lines with
 * the six it shows first, and the example's checks one plain line each, its first two the render's.
 */
import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/data', () => ({ getDashboardData: async () => ({}) }));
vi.mock('@/lib/local-day-server', () => ({ savedZone: async () => 'Australia/Sydney' }));
vi.mock('@/components/AppShell', () => ({ AppShell: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }));

import TradingPage from '@/app/trading/page';
import { TradingReadiness } from '@/components/trading/TradingReadiness';
import type { PreTradeCheck, PreTradeReport, TradingMode } from '@/lib/trading/types';

const rowsOf = (root: HTMLElement) =>
  Array.from(root.querySelectorAll('li')).map((li) => Array.from(li.querySelectorAll('span')).filter((s) => s.children.length === 0).map((s) => s.textContent));

describe('/trading, as drawn', () => {
  it('draws Off with no step filled, a hollow dot on each gate, and the Paper Bot as the main button', async () => {
    const { container } = render(await TradingPage());
    expect(screen.getByText('Switched off')).toBeTruthy();
    expect(container.querySelector('[data-gate-steps] .bg-blue')).toBeNull();
    const gates = within(screen.getByRole('region', { name: 'Before it can turn on' })).getAllByRole('button');
    expect(gates).toHaveLength(7);
    for (const gate of gates) expect(gate.querySelector('[data-check]')?.getAttribute('data-check')).toBe('not');
    // What a gate needs is one tap down, so the list is one line a gate.
    expect(screen.queryByText('On data never seen')).toBeNull();
    const switches = screen.getByRole('button', { name: /^Safety switches Display only/ });
    expect(within(switches).getByText('11 ready').className).toContain('text-ink-2');
    const example = screen.getByRole('button', { name: /Example blocked order/ });
    expect(within(example).getByText('5 blocks')).toBeTruthy();
    expect(within(example).getByText('Not a real company')).toBeTruthy();
    const paper = screen.getByRole('link', { name: 'Open the Paper Bot' });
    expect(paper.getAttribute('href')).toBe('/paper-bot');
    expect(paper.className).toContain('lyra-brand-gradient');
    expect(container.textContent).toContain('Lyra does not place trades.');
  });

  it('opens a gate on what it needs, in short and in full, and closes back to the list', async () => {
    render(await TradingPage());
    fireEvent.click(screen.getByRole('button', { name: 'Paper trading proves it, not met' }));
    const sheet = within(screen.getByRole('dialog', { name: 'Paper trading proves it' }));
    expect(sheet.getByText('30 trades, positive after costs')).toBeTruthy();
    expect(sheet.getByText('Not met')).toBeTruthy();
    expect(sheet.getByText(/^At least 30 completed paper trades/)).toBeTruthy();
    expect(sheet.getByText('Lyra never ticks a gate ahead of time.')).toBeTruthy();
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('names the safety switches in a few words, the render\'s six first', async () => {
    render(await TradingPage());
    fireEvent.click(screen.getByRole('button', { name: /^Safety switches Display only/ }));
    const dialog = screen.getByRole('dialog');
    expect(rowsOf(dialog).slice(0, 6)).toEqual([
      ['Global', 'Stops everything', 'Inactive'],
      ['User', 'Stops this account', 'Inactive'],
      ['Strategy', 'Stops one strategy', 'Inactive'],
      ['Broker', 'On an outage', 'Inactive'],
      ['Symbol', 'Blocks one ticker', 'Inactive'],
      ['Daily loss', 'At the loss limit', 'Inactive'],
    ]);
    expect(within(dialog).getByRole('button', { name: 'Show all 11' })).toBeTruthy();
  });

  it('draws a down chevron on the rows that open the rest in place, and a right one on the rows that open a sheet', async () => {
    render(await TradingPage());
    const opener = screen.getByRole('button', { name: /^Safety switches Display only/ });
    expect(opener.querySelector('svg.lucide-chevron-right')).toBeTruthy();
    fireEvent.click(opener);
    const more = within(screen.getByRole('dialog')).getByRole('button', { name: 'Show all 11' });
    expect(more.querySelector('svg.lucide-chevron-down')).toBeTruthy();
    expect(more.querySelector('svg.lucide-chevron-right')).toBeNull();
  });

  it('shows the example order, then each check as one plain line, no code names', async () => {
    render(await TradingPage());
    fireEvent.click(screen.getByRole('button', { name: /Example blocked order/ }));
    const dialog = screen.getByRole('dialog');
    const rows = rowsOf(dialog);
    expect(rows[0]).toEqual(['Example Co · buy 10', 'EXMPL, a made-up company', 'Sample']);
    expect(rows.slice(1, 3)).toEqual([
      ['Trading is disabled', 'Block'],
      ['No daily loss limit set', 'Block'],
    ]);
    expect(within(dialog).getByText('5 checks')).toBeTruthy();
    expect(within(dialog).getByText('15 passed, 0 warnings')).toBeTruthy();
    // One bar: what passed against what blocked, as wide as their counts.
    const parts = Array.from(dialog.querySelectorAll<HTMLElement>('[data-check-bar] > span')).map((part) => Number(part.style.flexGrow));
    expect(parts).toEqual([15, 5]);
    // The order's value and the time it was checked wait at the end of the full list.
    expect(dialog.textContent).not.toContain('US$1,850');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Show all 20 checks' }));
    expect(dialog.textContent).toMatch(/US\$1,850 · limit order\s*Checked .+ · needs approval: yes/);
    const all = rowsOf(dialog).slice(1);
    expect(all).toHaveLength(20);
    expect(all.slice(0, 5).map((row) => row[0])).toEqual([
      'Trading is disabled',
      'No daily loss limit set',
      'No order size limit set',
      'Strategy not on the allowed list',
      'No broker connected',
    ]);
    expect(dialog.textContent).not.toMatch(/momentum_recovery|ADV \$|vs max/);
    // A ticker that can trade says what held: it is not halted.
    expect(all.map((row) => row[0])).toContain('Ticker not halted');
    expect(dialog.textContent).not.toContain('Ticker can trade');
  });
});

describe('the mode check names the mode it passed on, never "Trading is enabled"', () => {
  const pass = (id: string, label: string): PreTradeCheck => ({ id, label, passed: true, severity: 'blocking', detail: '' }) as PreTradeCheck;
  const linesFor = (tradingMode: TradingMode) => {
    const checks = [pass('trading_mode', 'Trading enabled'), pass('symbol_tradable', 'Symbol tradable')];
    const report: PreTradeReport = { intentId: 'x', passed: true, requiresApproval: true, checks, blocking: [], warnings: [], evaluatedAt: '2026-12-21T00:00:00Z' };
    const view = render(
      <TradingReadiness report={report} tradingMode={tradingMode} killSwitches={[]}
        demoIntent={{ symbol: 'EXMPL', side: 'buy', orderType: 'limit', quantity: 10, notionalValue: 1850, strategyId: 's', reasonCode: 'r' }} />,
    );
    fireEvent.click(view.getByRole('button', { name: /Example blocked order/ }));
    const lines = rowsOf(view.getByRole('dialog')).slice(1).map((row) => row[0]);
    view.unmount();
    return lines;
  };

  it('paper only, and paper with each order approved', () => {
    expect(linesFor('paper_only')).toEqual(['Paper trading only', 'Ticker not halted']);
    expect(linesFor('approval_required')).toEqual(['Paper trading, you approve each order', 'Ticker not halted']);
  });

  it('a live mode is said as a setting, not as trading that is on', () => {
    expect(linesFor('live_limited')[0]).toBe('Set to limited live trading');
    expect(linesFor('live_full')[0]).toBe('Set to live trading');
    for (const mode of ['paper_only', 'approval_required', 'live_limited', 'live_full'] as const) {
      expect(linesFor(mode)).not.toContain('Trading is enabled');
    }
  });
});
