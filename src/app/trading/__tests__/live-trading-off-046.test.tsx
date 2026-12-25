// @vitest-environment jsdom
/**
 * V4-046 (Lyra-comms ruling, after V4-059: a sample never names a real company). /trading is
 * "Live trading (switched off)", and its demo order is an example on a made-up ticker, never a
 * real name beside BUY. The example must be labelled before the first order figure in its sheet.
 */
import { render, fireEvent, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { SURFACE_LABELS } from '@/lib/surfaces';

vi.mock('@/lib/data', () => ({ getDashboardData: async () => ({}) }));
vi.mock('@/lib/local-day-server', () => ({ savedZone: async () => 'Australia/Sydney' }));
vi.mock('@/components/AppShell', () => ({ AppShell: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }));

import TradingPage, { metadata } from '@/app/trading/page';

describe('live trading, switched off (V4-046)', () => {
  it('has one name in the tab and the page labels', () => {
    expect(metadata.title).toBe('Live trading (switched off)');
    expect(SURFACE_LABELS['/trading']).toBe('Live trading (switched off)');
  });

  it('keeps all gates unmet and the fictional order labelled before the first example figure', async () => {
    const { container } = render(await TradingPage());
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Live trading');
    expect(screen.getByText('Off')).toBeTruthy();
    expect(screen.getByText('0 of 7 gates met')).toBeTruthy();
    expect(screen.getAllByRole('button', { name: /, not met$/ })).toHaveLength(7);
    expect(screen.queryByRole('button', { name: /, met$/ })).toBeNull();
    expect(container.textContent).not.toMatch(/EXMPL|NVDA|Live Bot/);
    fireEvent.click(screen.getByRole('button', { name: /Example blocked order/ }));
    const sheet = screen.getByRole('dialog');
    expect(sheet.querySelector('[data-mark="example"]')).toBeTruthy();
    expect(sheet.textContent).toContain('EXMPL');
    expect(sheet.textContent).toContain('EXMPL, a made-up company');
    expect(sheet.textContent).not.toMatch(/NVDA|Live Bot/);
    expect(sheet.textContent).toContain('Demo - not your account');
    expect(sheet.textContent!.indexOf('Demo - not your account')).toBeLessThan(sheet.textContent!.indexOf('Blocked by'));
    fireEvent.click(within(sheet).getByText('Show all 20 checks'));
    expect(within(sheet).getAllByText('Block')).toHaveLength(5);
    expect(within(sheet).getAllByText('Pass')).toHaveLength(15);
  });
});
