// @vitest-environment jsdom
/** A closed briefing row shows its takeaway, and says "private" only when Lyra has no ticker for the company. */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { briefingCard, briefingFromRow } from '@/lib/briefing';
import { BriefingBody } from '../BriefingView';

vi.mock('next/link', () => ({ default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => <a href={href} {...rest}>{children}</a> }));
afterEach(cleanup);

const item = (headline: string, extra: Record<string, unknown> = {}) => ({
  headline, theme: 'semiconductors', desk: 'news', listed: false,
  what_happened: `${headline} happened.`, why_it_matters: 'It matters.', risks: 'None given.',
  sources: [{ label: 'Wire', url: `https://news.example/${headline.length}` }], ...extra,
});
const edition = (items: unknown[]) => briefingFromRow({ payload: { date: '2026-11-19', items, model: 'claude-opus-5-5', searches: 1, fetches: 1 } })!;

describe('briefing rows', () => {
  it('shows the takeaway on the closed row, not only the company name', () => {
    render(<BriefingBody briefing={edition([item('Nvidia', { lead: 'Nvidia says demand for its newest chips is sold out for a year.', lyra_symbols: ['NVDA'], ticker: 'NVDA' })])} />);
    expect(screen.getByText('Nvidia says demand for its newest chips is sold out for a year.')).toBeTruthy();
    expect(screen.getAllByText('Nvidia says demand for its newest chips is sold out for a year.')).toHaveLength(1);
  });

  it('never says private: the writer\'s listed flag defaults to false, so false only means nobody set it', () => {
    render(<BriefingBody briefing={edition([item('Nvidia', { lyra_symbols: ['NVDA'] }), item('Oracle', { ticker: 'ORCL' }), item('Some Startup')])} />);
    expect(document.body.textContent).not.toMatch(/private/);
  });

  it('names an item with no theme by the desk that found it, not "Elsewhere in tech"', () => {
    const briefing = edition([
      item('Pentagon awards a drone contract', { theme: 'other', desk: 'government' }),
      item('A chip maker raises prices', { theme: 'other' }),
    ]);
    render(<BriefingBody briefing={briefing} />);
    const government = screen.getByText('Pentagon awards a drone contract').closest('article')!;
    expect(government.textContent).toContain('Government money');
    expect(government.textContent).not.toContain('Elsewhere in tech');
    expect(screen.getByText('A chip maker raises prices').closest('article')!.textContent).toContain('Elsewhere in tech');
    expect(briefingCard(briefing).items.map((card) => card.label)).toEqual(['Government money', 'Elsewhere in tech']);
  });
});
