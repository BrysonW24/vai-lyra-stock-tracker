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
    expect(container.querySelector('[data-scan-summary]')?.textContent).toBe(
      `Lyra scans ${tickers.length - 4} names. 4 other names are on file but not scanned.`,
    );
    fireEvent.click(screen.getByRole('button', { name: `All ${tickers.length}` }));
    fireEvent.click(screen.getByRole('button', { name: `Show all ${tickers.length}` }));
    const cells = [...container.querySelectorAll('[data-status]')].map((cell) => cell.textContent);
    expect(cells.filter((text) => text === 'Not scanned')).toHaveLength(4);
    expect(cells.filter((text) => text === 'Scanned')).toHaveLength(tickers.length - 4);
  });
});
