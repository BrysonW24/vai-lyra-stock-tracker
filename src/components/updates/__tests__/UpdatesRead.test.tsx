// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { leadClause, MarketReadView } from '../MarketReadView';
import { BriefingPreview } from '../BriefingPreview';
import type { PublishedRead } from '@/lib/updates/store';
import type { SessionView } from '@/lib/updates/session-view';
import { briefingFromRow } from '@/lib/briefing';

afterEach(cleanup);

const read: PublishedRead = {
  kind: 'market_read', session: '2026-12-11', factsHash: 'checked', publishedAt: '2026-12-11T22:03:00Z',
  figures: [{ title: 'The close', lines: ['One flat'] }], prose: 'Chips led, up 3.4%. Cloud was down 4.3%. Two names changed.', proseNote: null, writer: null,
};
const close = new Date(read.publishedAt);
const view: SessionView = {
  names: 62, up: 26, down: 35, flat: 1, middle: -0.5,
  strong: [
    { symbol: 'SWKS', company: 'Skyworks Solutions', group: 'Chips', score: 100, isNew: true },
    { symbol: 'MSFT', company: 'Microsoft', group: 'Software', score: 83, isNew: false },
  ],
  left: [{ symbol: 'AVGO', company: 'Broadcom', group: 'Chips', score: 57 }],
  rises: [{ symbol: 'UP', group: 'Cloud', move: 8.7 }],
  falls: [{ symbol: 'DOWN', group: 'Chips', move: -8.8 }],
  groups: [{ name: 'Chips', mean: 3.4 }, { name: 'Cloud', mean: -4.3 }],
};

describe('the read row on a day with no session', () => {
  it('keeps the first sentence up to its first comma, and a sentence with no comma or a one-word lead whole', () => {
    expect(leadClause('Chips led, up 3.4% on average.')).toBe('Chips led');
    expect(leadClause('Cybersecurity drove the session, all nine names up.')).toBe('Cybersecurity drove the session');
    expect(leadClause('Two names changed.')).toBe('Two names changed.');
    expect(leadClause('Overall, chips led.')).toBe('Overall, chips led.');
    expect(leadClause('Revenue of 1,200 rose.')).toBe('Revenue of 1,200 rose.');
  });
});

describe('Updates on a phone', () => {
  it('leads with the middle move, previews two sentences, and shows only the names that changed', () => {
    render(<MarketReadView read={read} available now={close} view={view} />);
    expect(screen.getByText('US session · Fri 11 Dec')).toBeTruthy();
    expect(screen.getByText('-0.5%')).toBeTruthy();
    expect(screen.getByText('26 higher · 35 lower')).toBeTruthy();
    expect(screen.getByText('62 names read')).toBeTruthy();
    expect(screen.getByText('Chips led, up 3.4%. Cloud was down 4.3%.')).toBeTruthy();
    expect(screen.getByText('Strong setups').closest('a')?.getAttribute('href')).toBe('/radar');
    expect(screen.getByText('1 new · 1 left')).toBeTruthy();
    expect(screen.getByText('SWKS').closest('a')?.getAttribute('href')).toBe('/tickers/SWKS');
    expect(screen.getByText('AVGO').closest('li')?.textContent).toContain('Left');
    expect(screen.queryByText('MSFT')).toBeNull();
    expect(screen.getByText('Up to +8.7% · down to -8.8%')).toBeTruthy();
    expect(screen.getByText('Chips +3.4% · Cloud -4.3%')).toBeTruthy();
    for (const title of ["Lyra's read", 'Biggest moves', 'By group']) {
      const row = screen.getByText(title);
      expect(row.closest('details')?.open).toBe(false);
      fireEvent.click(row);
      expect(row.closest('details')?.open).toBe(true);
    }
  });

  it('opens the read one sentence a line, and names its writer behind How it works (revision 3)', () => {
    render(<MarketReadView read={{ ...read, writer: { model: 'llama-3.3-70b', provider: 'groq' } }} available now={close} view={view} />);
    const opened = screen.getByText("Lyra's read").closest('details')!;
    const lines = [...opened.querySelectorAll('span.block')].map((line) => line.textContent?.replace(/\s+/g, ' '));
    expect(lines).toEqual(['Chips led, up 3.4%.', 'Cloud was down 4.3%.', 'Two names changed.']);
    expect(opened.textContent).toContain('AI-generated');
    expect(opened.textContent).not.toContain('Written by');
    const source = screen.getByText(/Daily closes: Yahoo Finance/).closest('details')!;
    expect(source.textContent).toContain('Written by llama-3.3-70b');
  });

  it('folds changes on a weekend and keeps the prior close through a full exchange holiday', () => {
    const { rerender } = render(<MarketReadView read={read} available now={new Date('2026-12-13T17:00:00Z')} view={view} />);
    expect(screen.getByText('Sun 13 Dec')).toBeTruthy();
    expect(screen.getByText('No US session today.')).toBeTruthy();
    expect(screen.getByText("These are Friday's figures.")).toBeTruthy();
    expect(screen.getByText('Next session Mon 14 Dec, 9:30am New York')).toBeTruthy();
    expect(screen.getByText('Strong setups').closest('details')?.open).toBe(false);
    // The closed read row gives the lead of its first sentence, as the weekend frame draws it.
    expect(screen.getByText('Chips led')).toBeTruthy();
    rerender(<MarketReadView read={{ ...read, session: '2026-12-24' }} available now={new Date('2026-12-25T22:00:00Z')} view={view} />);
    expect(screen.getByText("These are Thursday's figures.")).toBeTruthy();
    expect(screen.getByText('Next session Mon 28 Dec, 9:30am New York')).toBeTruthy();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('keeps the figures when the writer or the original session facts are unavailable', () => {
    const { rerender } = render(<MarketReadView read={{ ...read, prose: null }} available now={close} view={{ ...view, strong: [], left: [], rises: [], falls: [], groups: [] }} />);
    expect(screen.queryByText("Lyra's read")).toBeNull();
    expect(screen.queryByText('Biggest moves')).toBeNull();
    expect(screen.queryByText('By group')).toBeNull();
    expect(screen.getByText('No changes')).toBeTruthy();
    rerender(<MarketReadView read={read} available now={close} view={null} />);
    expect(screen.getByText('One flat').closest('details')).toBeNull();
    rerender(<MarketReadView read={null} available now={close} />);
    expect(screen.getByRole('alert').textContent).toContain("Today's read");
    expect(screen.queryByText('Middle move')).toBeNull();
  });

  it('recognises the New York 1pm early close and distinguishes it from a holiday', () => {
    render(<MarketReadView read={{ ...read, session: '2026-12-23' }} available now={new Date('2026-12-24T18:05:00Z')} />);
    // The waiting notice is amber (a status), not red: nothing broke.
    expect(screen.getByRole('status').textContent).toMatch(/Wed 23\sDec/);
    expect(screen.queryByText('No US session today.')).toBeNull();
  });

  it('previews the first two checked headlines in book order and keeps the full briefing reachable', () => {
    const briefing = briefingFromRow({
      payload: {
        date: '2026-12-11',
        items: ['AAA', 'BBB', 'CCC'].map((ticker) => ({
          ticker, headline: ticker + ' news', lyra_symbols: [ticker], what_happened: 'Released results',
          why_it_matters: 'Margin changed', risks: 'Demand', sources: [{ label: 'Company release', url: 'https://example.org/report' }],
        })),
      },
    })!;
    render(<BriefingPreview briefing={briefing} book={{ mode: 'account', symbols: ['CCC'] }} />);
    expect(screen.getAllByRole('listitem').map((node) => node.textContent?.slice(0, 3))).toEqual(['CCC', 'AAA']);
    expect(screen.getByText('Earlier briefings').closest('a')?.getAttribute('href')).toBe('/briefing');
  });
});
