// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { MarketReadView } from '../MarketReadView';
import { WorthALook } from '../OneRead';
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

const region = (name: string) => screen.getByRole('region', { name });
const explanation = () => screen.queryByRole('region', { name: 'Checked explanation' });

describe('Updates as one read (updates-one-read-b-v3.html)', () => {
  it('opens on the pulse: which way the day went, the group that led, and the three figures', () => {
    render(<MarketReadView read={read} available now={close} view={view} />);
    expect(screen.getByText('US session · Fri 11 Dec')).toBeTruthy();
    const pulse = region('Pulse');
    expect([...pulse.querySelectorAll('p > span.block')].map((line) => line.textContent)).toEqual(['More fell than rose.', 'Cloud led lower.']);
    expect([...pulse.querySelectorAll('dd')].map((figure) => figure.textContent)).toEqual(['26', '35', '-0.5%']);
    expect([...pulse.querySelectorAll('dt')].map((label) => label.textContent)).toEqual(['higher', 'lower', 'Middle move']);
    expect(pulse.textContent).toContain('62 names read');
  });

  it('puts the cards in the order of a read: pulse, worth a look, by group, then the earlier rows', () => {
    render(<MarketReadView read={read} available now={close} view={view} names={<section aria-label="Your names" />} story={<section aria-label="Where sources agree" />} />);
    const order = ['Pulse', 'Your names', 'Worth a look', 'By group', 'Where sources agree'].map(region);
    order.slice(1).forEach((card, index) => {
      expect(order[index]!.compareDocumentPosition(card) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    });
    const explain = screen.getByRole('button', { name: 'Explain these facts' });
    expect(order[4]!.compareDocumentPosition(explain) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(explain.compareDocumentPosition(screen.getByText('Biggest moves')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('shows one setup under Worth a look, the newest strong one, and sends the rest to the radar', () => {
    render(<MarketReadView read={read} available now={close} view={view} />);
    const card = region('Worth a look');
    expect(card.textContent).toContain('1 new strong setup');
    expect(within(card).getByText('SWKS').closest('a')?.getAttribute('href')).toBe('/tickers/SWKS');
    // A name that stayed strong and a name that left are on the radar, not here.
    expect(card.textContent).not.toContain('MSFT');
    expect(card.textContent).not.toContain('AVGO');
    expect(within(card).getByText('Open radar').closest('a')?.getAttribute('href')).toBe('/radar');
    expect(card.textContent).toContain('All 2 strong setups');
    expect(screen.queryByText('Strong setups')).toBeNull();
  });

  it('says what could go wrong beside the setup once its closes are read, and that it could not check when they are not', () => {
    const closes = [{ day: '2026-11-11', close: 64 }, { day: '2026-11-27', close: 66 }, { day: '2026-12-11', close: 71.04 }];
    const { rerender } = render(<WorthALook view={view} quote={{ company: 'Skyworks Solutions', price: 'US$71.04', move: 4.1, moveText: '+4.1% today' }} closes={closes} />);
    const card = region('Worth a look');
    expect(card.textContent).toContain('US$71.04');
    expect(card.textContent).toContain('+4.1% today');
    expect(card.textContent).toContain('What could go wrong');
    expect(card.textContent).toContain('Already up 11% in 30 days');
    expect(card.textContent).toContain('Daily closes, Wed 11 Nov to Fri 11 Dec');
    rerender(<WorthALook view={view} closes={null} />);
    expect(region('Worth a look').textContent).toContain('Lyra could not check what could go wrong');
    // Still being read: the row holds its place with outlines, and never a guess.
    rerender(<WorthALook view={view} />);
    const waiting = within(region('Worth a look')).getByText('What could go wrong').closest('li')!;
    expect(waiting.getAttribute('aria-busy')).toBe('true');
    expect(waiting.querySelectorAll('[data-outline]')).toHaveLength(2);
    expect(waiting.textContent).toBe('What could go wrong');
  });

  it('is one column on a phone and two fixed stacks on a laptop: the pulse and your names left, the rest right', () => {
    render(<MarketReadView read={read} available now={close} view={view} names={<section aria-label="Your names" />} story={<section aria-label="Where sources agree" />} />);
    const columns = document.querySelector('[data-one-read]')!;
    // A grid of two stacks, never balanced columns: a late card cannot move another across.
    expect(columns.className).toContain('xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]');
    expect(columns.className).not.toContain('columns-2');
    const stack = (side: string) => [...columns.querySelector(`[data-stack="${side}"]`)!.children].map((card) => card.getAttribute('aria-label') ?? card.textContent);
    expect([...columns.children].map((each) => each.getAttribute('data-stack'))).toEqual(['left', 'right']);
    expect(stack('left')).toEqual(['Pulse', 'Your names']);
    expect(stack('right')).toEqual(['Worth a look', 'By group', 'Where sources agree', 'Explain these facts', 'Open the full read']);
    expect(columns.contains(screen.getByText('Biggest moves'))).toBe(false);
  });

  it('draws no stacks at all with no read', () => {
    render(<MarketReadView read={null} available now={close} />);
    expect(document.querySelector('[data-one-read]')).toBeNull();
  });

  it('draws each group as a bar, best to worst, with the short names of the phone design', () => {
    render(<MarketReadView read={read} available now={close} view={{ ...view, groups: [{ name: 'Semiconductors', mean: 3.4 }, { name: 'Cloud and data', mean: -4.3 }] }} />);
    const card = region('By group');
    expect(card.textContent).toContain('Average move');
    expect(card.textContent).toMatch(/Chips.*\+3\.4%.*Cloud.*-4\.3%/);
    expect(card.textContent).not.toContain('Semiconductors');
  });

  it('keeps Biggest moves as a row that opens, further down', () => {
    render(<MarketReadView read={read} available now={close} view={view} />);
    expect(screen.getByText('Up to +8.7% · down to -8.8%')).toBeTruthy();
    const row = screen.getByText('Biggest moves');
    expect(row.closest('details')?.open).toBe(false);
    fireEvent.click(row);
    expect(row.closest('details')?.open).toBe(true);
  });

  it('has one explanation, behind Explain these facts: the checked read, one sentence a line, above the pulse', () => {
    render(<MarketReadView read={{ ...read, writer: { model: 'llama-3.3-70b', provider: 'groq' } }} available now={close} view={view} />);
    expect(screen.queryByText("Lyra's read")).toBeNull();
    expect(explanation()).toBeNull();
    expect(document.body.textContent).not.toContain('Chips led, up 3.4%.');
    fireEvent.click(screen.getByRole('button', { name: 'Explain these facts' }));
    const opened = explanation()!;
    expect([...opened.querySelectorAll('p > span.block')].map((line) => line.textContent?.replace(/\s+/g, ' '))).toEqual(['Chips led, up 3.4%.', 'Cloud was down 4.3%.', 'Two names changed.']);
    expect(opened.textContent).toContain('AI-generated');
    expect(opened.textContent).toContain('Your holdings and watchlist were not sent');
    expect(opened.textContent).not.toContain('Written by');
    expect(opened.compareDocumentPosition(region('Pulse')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(document.activeElement).toBe(opened);
    // Asked once: the button goes, and the full read is still one tap away.
    expect(screen.queryByRole('button', { name: 'Explain these facts' })).toBeNull();
    expect(screen.getByText('Open the full read').closest('a')?.getAttribute('href')).toBe('/updates/read');
    const source = screen.getByText(/Daily closes: Yahoo Finance/).closest('details')!;
    expect(source.textContent).toContain('Written by a free open-source model');
    expect(source.textContent).not.toContain('llama');
  });

  it('keeps the whole first sentence of the explanation, leading phrase and list included, on a day with no session', () => {
    const sentence = 'On a down day for software, chips, cloud and data names held up best.';
    render(<MarketReadView read={{ ...read, prose: `${sentence} Two names changed.` }} available now={new Date('2026-12-13T17:00:00Z')} view={view} />);
    fireEvent.click(screen.getByRole('button', { name: 'Explain these facts' }));
    expect(within(explanation()!).getByText(sentence)).toBeTruthy();
  });

  it('keeps the prior close through a weekend and a full exchange holiday', () => {
    const { rerender } = render(<MarketReadView read={read} available now={new Date('2026-12-13T17:00:00Z')} view={view} />);
    expect(screen.getByText('Sun 13 Dec')).toBeTruthy();
    expect(screen.getByText('No US session today.')).toBeTruthy();
    expect(screen.getByText("These are Friday's figures.")).toBeTruthy();
    expect(screen.getByText('Next session Mon 14 Dec, 9:30am New York')).toBeTruthy();
    expect(region('Pulse')).toBeTruthy();
    rerender(<MarketReadView read={{ ...read, session: '2026-12-24' }} available now={new Date('2026-12-25T22:00:00Z')} view={view} />);
    expect(screen.getByText("These are Thursday's figures.")).toBeTruthy();
    expect(screen.getByText('Next session Mon 28 Dec, 9:30am New York')).toBeTruthy();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('keeps the figures when the writer or the original session facts are unavailable', () => {
    const { rerender } = render(<MarketReadView read={{ ...read, prose: null }} available now={close} view={{ ...view, strong: [], left: [], rises: [], falls: [], groups: [] }} />);
    expect(screen.queryByRole('button', { name: 'Explain these facts' })).toBeNull();
    expect(screen.queryByText('Biggest moves')).toBeNull();
    expect(screen.queryByRole('region', { name: 'By group' })).toBeNull();
    expect(region('Worth a look').textContent).toContain('No name became a strong setup at this close.');
    // With no group to name, the pulse is the one sentence.
    expect([...region('Pulse').querySelectorAll('p > span.block')].map((line) => line.textContent)).toEqual(['More fell than rose.']);
    rerender(<MarketReadView read={read} available now={close} view={null} />);
    expect(screen.getByText('One flat').closest('details')).toBeNull();
    expect(screen.queryByRole('region', { name: 'Pulse' })).toBeNull();
    expect(screen.queryByRole('region', { name: 'Worth a look' })).toBeNull();
    rerender(<MarketReadView read={null} available now={close} />);
    expect(screen.getByRole('alert').textContent).toContain("Today's read");
    expect(screen.queryByText('Middle move')).toBeNull();
    expect(screen.queryByText('Open the full read')).toBeNull();
  });

  it('offers Try again under a read that did not load, and not under one that did', () => {
    const { rerender } = render(<MarketReadView read={read} failed={{ lastGoodAt: '2026-12-11T22:03:00Z' }} available now={close} view={view} />);
    expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy();
    rerender(<MarketReadView read={read} available now={close} view={view} />);
    expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull();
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
    render(<BriefingPreview briefing={briefing} book={{ mode: 'none' }} companies={{ NBIS: { name: 'Nebius Group', industry: 'Cloud' } }} />);
    const [followed, unknown] = screen.getAllByRole('listitem');
    expect(within(followed).getByText('Nebius lines up a $3.5 billion Citi facility')).toBeTruthy();
    expect(within(followed).getByText('NBIS · Nebius Group · Cloud · Company release')).toBeTruthy();
    expect(within(unknown).getByText('Micron breaks ground on a $100 billion plant')).toBeTruthy();
    expect(within(unknown).getByText('Micron · Semiconductors · Company release')).toBeTruthy();
    // With no company to draw a logo for, the row still starts in line with the others.
    expect(unknown.querySelector('svg.lucide-newspaper')).toBeTruthy();
  });
});
