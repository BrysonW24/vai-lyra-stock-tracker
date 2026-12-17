// @vitest-environment jsdom
/** A closed briefing row shows its takeaway, and says "private" only when Lyra has no ticker for the company. */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { briefingFromRow } from '@/lib/briefing';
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

  it('does not call a name Lyra scans private, even when the writer left listed unset', () => {
    render(<BriefingBody briefing={edition([item('Nvidia', { lyra_symbols: ['NVDA'] }), item('Oracle', { ticker: 'ORCL' })])} />);
    expect(document.body.textContent).not.toMatch(/private/);
  });

  it('says private when the writer says unlisted and Lyra has no ticker for it', () => {
    render(<BriefingBody briefing={edition([item('Some Startup')])} />);
    expect(document.body.textContent).toMatch(/private/);
  });
});
