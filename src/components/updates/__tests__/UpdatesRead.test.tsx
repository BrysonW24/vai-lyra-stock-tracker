// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { MarketReadView } from '../MarketReadView';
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
  it('shows the whole first sentence, leading phrase and list included, never cut (Lyra-comms, 21 Dec)', () => {
    const sentence = 'On a down day for software, chips, cloud and data names held up best.';
    render(<MarketReadView read={{ ...read, prose: `${sentence} Two names changed.` }} available now={new Date('2026-12-13T17:00:00Z')} view={view} />);
    const row = screen.getByText("Lyra's read").closest('summary') as HTMLElement;
    const line = within(row).getByText(sentence);
    expect(line.className.split(/\s+/)).not.toContain('line-clamp-2');
    expect(line.className.split(/\s+/)).toContain('break-words');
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
    expect(source.textContent).toContain('Written by a free open-source model');
    expect(source.textContent).not.toContain('llama');
  });

  it('folds changes on a weekend and keeps the prior close through a full exchange holiday', () => {
    const { rerender } = render(<MarketReadView read={read} available now={new Date('2026-12-13T17:00:00Z')} view={view} />);
    expect(screen.getByText('Sun 13 Dec')).toBeTruthy();
    expect(screen.getByText('No US session today.')).toBeTruthy();
    expect(screen.getByText("These are Friday's figures.")).toBeTruthy();
    expect(screen.getByText('Next session Mon 14 Dec, 9:30am New York')).toBeTruthy();
    expect(screen.getByText('Strong setups').closest('details')?.open).toBe(false);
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

  it('leads each briefing row with the news, then the company and the source, as the full briefing does', () => {
    const story = {
      what_happened: 'Signed a facility', why_it_matters: 'It funds growth', risks: 'Heavy debt', theme: 'semiconductors',
      sources: [{ label: 'Company release', url: 'https://example.org/report' }],
    };
    const briefing = briefingFromRow({
      payload: {
        date: '2026-12-11',
        items: [
          { ...story, ticker: 'NBIS', lyra_symbols: ['NBIS'], headline: 'Nebius (Nasdaq: NBIS)', lead: 'Nebius lines up a $3.5 billion Citi facility' },
          // The writer sometimes starts mid-sentence, and leaves the ticker out.
          { ...story, headline: 'Micron', lead: 'breaks ground on a $100 billion plant' },
        ],
      },
    })!;
    render(<BriefingPreview briefing={briefing} book={{ mode: 'none', symbols: [] }} companies={{ NBIS: { name: 'Nebius Group', industry: 'Cloud' } }} />);
    const [followed, unknown] = screen.getAllByRole('listitem');
    expect(within(followed).getByText('Nebius lines up a $3.5 billion Citi facility')).toBeTruthy();
    expect(within(followed).getByText('NBIS · Nebius Group · Cloud · Company release')).toBeTruthy();
    expect(within(unknown).getByText('Micron breaks ground on a $100 billion plant')).toBeTruthy();
    expect(within(unknown).getByText('Micron · Semiconductors · Company release')).toBeTruthy();
    // With no company to draw a logo for, the row still starts in line with the others.
    expect(unknown.querySelector('svg.lucide-newspaper')).toBeTruthy();
  });
});
