// @vitest-environment jsdom
/**
 * Row 438 (audit V4-075): the /settings name list never prints the word "Unknown". A sector,
 * industry or exchange the data does not have is a dash in the table and is left out of the
 * phone card. (The account heading and the fold are #446's; see its settings-first-run-484 test.)
 */
import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SettingsPanel } from '@/components/SettingsPanel';
import { demoDashboardData } from '@/lib/demo-data';
import type { DashboardData } from '@/types/scanner';

vi.mock('@/components/TickerLogo', () => ({ TickerLogo: () => null }));
vi.mock('@/components/ThemeToggle', () => ({ ThemeToggle: () => null }));
afterEach(cleanup);

const [first, second] = demoDashboardData.tickers;
const data = {
  ...demoDashboardData,
  mode: 'supabase',
  tickers: [
    { ...first!, symbol: 'AAA', sector: 'Unknown', industry: 'Unknown', exchange: 'NASDAQ' },
    { ...second!, symbol: 'BBB', sector: 'Technology', industry: 'Semiconductors', exchange: 'NYSE' },
  ],
} as DashboardData;

describe('the name list (V4-075)', () => {
  it('shows a dash, not Unknown, and leaves it out of the phone card', () => {
    const { container } = render(<SettingsPanel data={data} />);
    const rows = Array.from(container.querySelectorAll('tbody tr'));
    const row = rows.find((tr) => tr.textContent?.includes('AAA'))!;
    expect(container.textContent).not.toContain('Unknown');
    const missing = row.querySelectorAll('[data-fact="missing"]');
    expect(missing).toHaveLength(2);
    for (const cell of missing) {
      expect(cell.textContent).toBe('-');
      expect(cell.className).toContain('max-md:hidden');
    }
    const known = rows.find((tr) => tr.textContent?.includes('BBB'))!;
    expect(known.textContent).toContain('Technology');
    expect(known.querySelectorAll('[data-fact="missing"]')).toHaveLength(0);
  });
});
