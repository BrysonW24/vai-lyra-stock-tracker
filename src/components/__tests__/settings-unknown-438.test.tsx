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
  it('leaves an unknown sector, industry or exchange out of the row, never printing Unknown', () => {
    const { container } = render(<SettingsPanel data={data} />);
    const rows = Array.from(container.querySelectorAll('li[data-name]'));
    const row = rows.find((li) => li.textContent?.includes('AAA'))!;
    expect(container.textContent).not.toContain('Unknown');
    // AAA has only its exchange; the unknown industry is not shown as a dash or a word.
    expect(row.textContent).toContain('NASDAQ');
    expect(row.textContent).not.toMatch(/Unknown|\s-\s/);
    const known = rows.find((li) => li.textContent?.includes('BBB'))!;
    expect(known.textContent).toContain('Semiconductors');
    expect(known.textContent).toContain('NYSE');
    // The sector shows once the list spans more than one; here both read Technology or Unknown, so it stays off the rows.
    expect(known.textContent).not.toContain('Technology');
  });
});
