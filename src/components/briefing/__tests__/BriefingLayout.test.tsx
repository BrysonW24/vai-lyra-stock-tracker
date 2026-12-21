// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { briefingFromRow } from '@/lib/briefing';
import { BriefingView } from '../BriefingView';

vi.mock('next/link', () => ({ default: ({ href, children }: { href: string; children: React.ReactNode }) => <a href={href}>{children}</a> }));
vi.mock('@/lib/updates/use-company-sizes', () => ({ useCompanySizes: () => () => 'mega' }));
afterEach(cleanup);

const item = (headline: string, extra: Record<string, unknown> = {}) => ({
  headline, theme: 'semiconductors', desk: 'news', listed: true, lyra_symbols: ['NVDA'],
  what_happened: `${headline} happened.`, why_it_matters: 'It matters.', risks: 'Timing.', not_disclosed: 'The price.',
  sources: [{ label: 'Wire', url: 'https://news.example/a' }], ...extra,
});
const edition = (date: string, items: unknown[]) => briefingFromRow({ payload: { date, items } })!;

describe('the briefing as rows', () => {
  const briefings = [
    edition('2026-12-11', [item('Chip order lands'), item('Lab files to list', { desk: 'ipo', theme: 'other', lyra_symbols: [] })]),
    ...['10', '09', '08', '07', '04'].map((d) => edition(`2026-12-${d}`, [item(`Old ${d}`)])),
  ];

  it('shows the count, section chips, and opens an item to what was not disclosed', () => {
    render(<BriefingView briefings={briefings} source="live" book={{ mode: 'none' } as never} />);
    expect(screen.getByText('Items, each checked against its source')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'All 2' })).toBeTruthy();
    expect(screen.queryByText(/^Not disclosed/)).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /Chip order lands/ }));
    expect(screen.getByText('Not disclosed: The price.')).toBeTruthy();
    expect(screen.getByRole('link', { name: /Wire/ })).toBeTruthy();
  });

  it('names a row with no theme by the desk that found it, not "Elsewhere in tech"', () => {
    const tonight = edition('2026-12-11', [
      item('Pentagon awards a drone contract', { desk: 'government', theme: 'other', lyra_symbols: [] }),
      item('A chip maker raises prices', { theme: 'other', lyra_symbols: [] }),
    ]);
    render(<BriefingView briefings={[tonight]} source="live" book={{ mode: 'none' } as never} />);
    const row = screen.getByRole('button', { name: /Pentagon awards a drone contract/ });
    expect(row.textContent).toContain('Government money');
    expect(row.textContent).not.toContain('Elsewhere in tech');
    expect(screen.getByRole('button', { name: /A chip maker raises prices/ }).textContent).toContain('Elsewhere in tech');
  });

  it('keeps Research, not advice, and says how each earlier edition was checked', () => {
    render(<BriefingView briefings={briefings} source="live" book={{ mode: 'none' } as never} />);
    expect(document.body.textContent).toContain('Research,\u00a0not\u00a0advice');
    // Tonight's count says what it counts; an earlier edition, opened, says how it was checked.
    fireEvent.click(screen.getByRole('button', { name: /Thu 10 Dec/ }));
    expect(screen.getAllByText(/each checked against the source it was taken from/).length).toBe(1);
  });

  it('a section chip narrows the rows, and earlier editions show three at first with Show older', () => {
    render(<BriefingView briefings={briefings} source="live" book={{ mode: 'none' } as never} />);
    const chips = screen.getByRole('group', { name: 'Sections' });
    const second = Array.from(chips.querySelectorAll('button'))[2]!;
    fireEvent.click(second);
    expect(screen.getAllByRole('button', { name: /happened|Chip order|Lab files/ }).length).toBe(1);
    expect(screen.getAllByRole('button', { name: /items?$/ })).toHaveLength(3);
    fireEvent.click(screen.getByRole('button', { name: 'Show older' }));
    expect(screen.getAllByRole('button', { name: /items?$/ })).toHaveLength(5);
    expect(screen.queryByRole('button', { name: 'Show older' })).toBeNull();
  });
});
