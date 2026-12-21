// @vitest-environment jsdom
/** Settings counts the names the scan reads: a name on file but not switched on is not one of them. */
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SettingsPanel } from '@/components/SettingsPanel';
import { demoDashboardData } from '@/lib/demo-data';

vi.mock('@/components/ThemeToggle', () => ({ ThemeToggle: () => null }));

afterEach(cleanup);

describe('the scanned-name count', () => {
  it('leaves out names that are on file but not scanned, and says how many', () => {
    const tickers = demoDashboardData.tickers.map((ticker, i) => ({ ...ticker, isActive: true, scanEnabled: i >= 4 }));
    const { container } = render(<SettingsPanel data={{ ...demoDashboardData, mode: 'supabase', tickers }} />);
    expect(container.querySelector('[aria-label="Scan list"]')?.textContent).toContain(`What Lyra scans${tickers.length - 4}names`);
    expect(container.querySelector('[data-scan-summary]')?.textContent).toBe('4 on file, not scanned');
    fireEvent.click(screen.getByRole('button', { name: `All ${tickers.length}` }));
    fireEvent.click(screen.getByRole('button', { name: `Show all ${tickers.length}` }));
    const cells = [...container.querySelectorAll('[data-status]')].map((cell) => cell.textContent);
    expect(cells.filter((text) => text === 'Not scanned')).toHaveLength(4);
    expect(cells.filter((text) => text === 'Scanned')).toHaveLength(tickers.length - 4);
  });
});

describe('the scored line under the count, for an account', () => {
  const account = (coverage?: { listed: number; scored: number; priceOnly: number }) => ({
    ...demoDashboardData,
    mode: 'supabase' as const,
    latestRun: { ...demoDashboardData.latestRun, coverage },
  });
  const line = (container: HTMLElement) => container.querySelector('[data-scan-scored]')?.textContent;

  it('says all scored when none was missed', () => {
    const { container } = render(<SettingsPanel data={account({ listed: 99, scored: 99, priceOnly: 0 })} />);
    expect(line(container)).toBe('All 99 scored on the last scan');
  });

  it('says how many of the listed names were scored when some were missed', () => {
    const { container } = render(<SettingsPanel data={account({ listed: 99, scored: 97, priceOnly: 2 })} />);
    expect(line(container)).toBe('97 of 99 scored on the last scan');
  });

  it('says nothing when the counts are unavailable', () => {
    const { container } = render(<SettingsPanel data={account(undefined)} />);
    expect(line(container)).toBeUndefined();
  });
});

