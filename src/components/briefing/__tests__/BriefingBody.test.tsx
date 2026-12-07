// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import { briefingFromRow, type Briefing } from '@/lib/briefing';
import { BriefingBody } from '../BriefingView';

/**
 * One evening's briefing as a reader sees it. Pinned: with a book, the items touching it come first
 * under "Your book" (the order their Telegram or email copy uses), a desk whose only item moved up
 * says so rather than "nothing new", the free briefing names the open model that wrote it and the
 * pages Lyra opened, and the evening's fun fact links to the page it was checked against.
 */

vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

afterEach(cleanup);

const item = (headline: string, extra: Record<string, unknown> = {}) => ({
  headline,
  theme: 'semiconductors',
  desk: 'news',
  listed: false,
  what_happened: `${headline} happened.`,
  why_it_matters: 'It matters for the group.',
  risks: 'Timing was not given.',
  sources: [{ label: 'Example Wire', url: `https://news.example/${headline.length}` }],
  ...extra,
});

function freeBriefing(): Briefing {
  return briefingFromRow({
    finished_at: '2026-11-19T09:40:00Z',
    payload: {
      date: '2026-11-19',
      items: [item('AMD wins a chip order', { listed: true, ticker: 'AMD', lyra_symbols: ['AMD'] }), item('Cerebras files to list', { desk: 'ipo', lyra_symbols: ['NVDA'] }), item('Grid operator buys transformers', { theme: 'power-grid' })],
      model: 'gemma-4-e4b-qat',
      provider: 'local',
      fetches: 9,
      removed: 2,
      fun_fact: { text: 'The first stock exchange opened in Amsterdam in 1602.', source: 'Example', url: 'https://facts.example/1602' },
    },
  })!;
}

describe('BriefingBody', () => {
  it('puts the items that touch the reader\'s book first, and says what the cut did', () => {
    render(<BriefingBody briefing={freeBriefing()} symbols={['NVDA']} />);
    const book = screen.getByText('Your book').closest('section')!;
    expect(within(book).getByText('Cerebras files to list')).toBeTruthy();
    expect(within(book).queryByText('AMD wins a chip order')).toBeNull();
    expect(screen.getByText('1 item touches your holdings (NVDA).')).toBeTruthy();
    // Its only desk item moved up: the desk says where it went.
    expect(screen.getByText('Covered under Your book above.')).toBeTruthy();
    expect(screen.getAllByText('Cerebras files to list')).toHaveLength(1);
  });

  it('shows the briefing as written when the reader has no book', () => {
    render(<BriefingBody briefing={freeBriefing()} />);
    expect(screen.queryByText('Your book')).toBeNull();
    expect(screen.queryByText(/touches your holdings/)).toBeNull();
    expect(screen.getByText('Cerebras files to list')).toBeTruthy();
  });

  it('names the open model that wrote it, the pages Lyra opened, and the fun fact with its source', () => {
    render(<BriefingBody briefing={freeBriefing()} />);
    expect(screen.getByText("3 items, each checked against the source it was taken from (2 removed by those checks). Written by gemma-4-e4b-qat, an open-source model running on Lyra's own machine, from 9 pages Lyra opened itself.")).toBeTruthy();
    expect(screen.getByText(/The first stock exchange opened in Amsterdam in 1602\./)).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Example' }).getAttribute('href')).toBe('https://facts.example/1602');
  });

  it('keeps the paid briefing\'s own provenance line', () => {
    const paid = briefingFromRow({ payload: { date: '2026-11-18', items: [item('AMD wins a chip order')], model: 'claude-opus-5-5', searches: 12, fetches: 6 } })!;
    render(<BriefingBody briefing={paid} />);
    expect(screen.getByText('1 item, each checked against the source it was taken from. Researched by Claude Opus 5.5 with 12 searches and 6 pages opened.')).toBeTruthy();
  });
});
