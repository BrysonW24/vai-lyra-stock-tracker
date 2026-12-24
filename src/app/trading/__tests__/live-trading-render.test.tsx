// @vitest-environment jsdom
/**
 * /trading as learn-live-trading.html draws it (20 Dec): small capitals over the gates, the quiet Paper
 * Bot button, the drawn icons, and the two sheets in the render's words: the switches' short lines with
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
  it('labels the gates in small capitals, and draws the gates, rows and button as the render does', async () => {
    const { container } = render(await TradingPage());
    const label = screen.getByRole('heading', { level: 2, name: 'Before it can turn on' });
    expect(label.className).toContain('uppercase');
    // A gate: its name 16px, the line under it 12px, and Not met in the muted pill.
    const gate = screen.getByText('Back-tests hold up');
    expect(gate.className).toContain('text-[16px]');
    expect(screen.getByText('On data never seen').className).toContain('text-xs');
    const notMet = screen.getAllByText('Not met')[0]!;
    expect(notMet.className).toContain('rounded-full');
    expect(notMet.className).toContain('bg-well');
    // The two rows: a stop sign and a shield with a tick, the count in ink-2 at 14px.
    const switches = screen.getByRole('button', { name: /Safety switches/ });
    expect(switches.querySelector('svg.lucide-octagon-minus')).toBeTruthy();
    expect(within(switches).getByText('11 ready').className).toContain('text-ink-2');
    const example = screen.getByRole('button', { name: /Example blocked order/ });
    expect(example.querySelector('svg.lucide-shield-check')).toBeTruthy();
    // The Paper Bot button is the quiet one: the one gradient here is the Lyra mark.
    const paper = screen.getByRole('link', { name: 'Open the Paper Bot' });
    expect(paper.getAttribute('href')).toBe('/paper-bot');
    expect(paper.className).toContain('bg-panel');
    expect(paper.className).not.toContain('lyra-brand-gradient');
    expect(container.textContent).toContain('Lyra does not place trades.');
  });

  it('names the safety switches in a few words, the render\'s six first', async () => {
    render(await TradingPage());
    fireEvent.click(screen.getByRole('button', { name: /Safety switches/ }));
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
    const opener = screen.getByRole('button', { name: /Safety switches/ });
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
    expect(rows[0]).toEqual(['EXMPL · Example Co', 'Made-up ticker · buy 10', 'Sample']);
    expect(rows.slice(1, 3)).toEqual([
      ['Trading is disabled', 'Block'],
      ['No daily loss limit set', 'Block'],
    ]);
    expect(within(dialog).getByText('Blocked by 5 checks').closest('[role="status"]')!.className).toContain('bg-accent-tint');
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
