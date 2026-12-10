// @vitest-environment jsdom
import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { FundamentalsRow } from '@/lib/sec/read';
import { SecFundamentalsView, usd } from '../SecFundamentalsView';

const ROWS: FundamentalsRow[] = [
  {
    symbol: 'NVDA',
    name: 'Nvidia',
    state: 'ok',
    readAt: '2026-12-07T00:00:00Z',
    figures: { periodEnd: '2026-01-25', filed: '2026-02-25', form: '10-K', revenue: 130_500_000_000, revenueGrowth: 65.5, grossMargin: 71.1, operatingMargin: null, netIncome: -420_000_000, freeCashFlow: null, cash: null, longTermDebt: null },
  },
  { symbol: 'TSM', name: 'Taiwan Semiconductor', state: 'none' },
  { symbol: 'ZS', name: 'Zscaler', state: 'failed' },
];

describe('SecFundamentalsView', () => {
  it('names the source, each fiscal year and filing date, and what is unavailable', () => {
    const { container } = render(<SecFundamentalsView rows={ROWS} />);
    const text = container.textContent!;
    expect(text).toContain('SEC EDGAR');
    expect(text).toContain('Read from SEC 7 Dec 2026');
    // Row 579: each figure row carries the shared Source link to SEC, with the day it was read.
    expect(container.querySelector('a[data-source-link="link"]')?.getAttribute('href')).toContain('sec.gov/cgi-bin/browse-edgar');
    expect(text).toContain('Source: SEC EDGAR');
    expect(text).toContain('Year to 25 Jan 2026 · 10-K filed 25 Feb 2026');
    expect(text).toContain('no recent US-dollar annual figures at SEC for: TSM');
    expect(text).toContain('SEC did not answer for: ZS');
    expect(text).not.toMatch(/sample|nightly|P\/E/i);
    expect(text).toContain('$131B');
  });

  it('writes money plainly and a missing figure as a dash', () => {
    expect(usd(-420_000_000)).toBe('-$420M');
    expect(usd(1_500_000_000)).toBe('$1.5B');
    expect(usd(null)).toBe('-');
  });
});

describe('row 579 - the stored source and read time are on the row', () => {
  it('both the table and the phone list carry a Source link to SEC with the read day', () => {
    const { container } = render(<SecFundamentalsView rows={ROWS} />);
    const links = [...container.querySelectorAll('a[data-source-link="link"]')];
    expect(links.length).toBe(2); // table row + phone card for the one name with figures
    for (const a of links) {
      expect(a.getAttribute('href')).toContain('CIK=NVDA');
      expect(a.getAttribute('target')).toBe('_blank');
      expect(a.textContent).toContain('read');
    }
  });
});
