// @vitest-environment jsdom
/**
 * /briefing as explore-briefing.html draws it: the edition's age first when it is not tonight's, the
 * count, short section chips, each item its own card with its company line, an opened item one
 * sentence to a line, the source line, and the two states with no edition: none yet, and a read that
 * failed.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { briefingFromRow } from '@/lib/briefing';
import { BriefingView } from '../BriefingView';

vi.mock('next/link', () => ({ default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => <a href={href} {...rest}>{children}</a> }));
vi.mock('@/lib/updates/use-company-sizes', () => ({ useCompanySizes: () => () => 'mega' }));

beforeEach(() => {
  // 1pm in Sydney on Sun 13 Dec 2026: the day the render's figures were read.
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-13T02:00:00Z'));
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const item = (headline: string, extra: Record<string, unknown> = {}) => ({
  headline, theme: 'agi-infrastructure', desk: 'news', listed: true, lyra_symbols: ['NBIS'],
  what_happened: 'A 364-day loan for data centres and GPUs.', why_it_matters: 'Bridge money, due within a year.', risks: 'It must be refinanced.',
  not_disclosed: 'collateral, covenants, amount drawn.', sources: [{ label: 'Nebius release', url: 'https://nebius.example/loan' }], ...extra,
});
const edition = (date: string, items: unknown[], extra: Record<string, unknown> = {}) => briefingFromRow({ payload: { date, items, ...extra } })!;
const none = { mode: 'none' } as never;
/** A notice's words: a line's last words are kept together with a no-break space. */
const words = (el: HTMLElement) => (el.textContent ?? '').replace(/\u00a0/g, ' ');
const companies = { NBIS: { name: 'Nebius Group', industry: 'AI cloud' } };

describe('an edition', () => {
  it('says first how old an edition is when it is not tonight\'s, and keeps the count to what it counts', () => {
    render(<BriefingView briefings={[edition('2026-10-24', [item('Nebius lines up a $3.5 billion Citi loan')])]} source="live" book={none} />);
    const notice = screen.getByRole('status');
    expect(words(notice)).toContain('Last briefing: Sat 24 Oct.');
    expect(words(notice)).toContain('50 days old.');
    expect(screen.getByText('Sat 24 Oct · evening edition')).toBeTruthy();
    const count = screen.getByRole('region', { name: 'Items in this edition' });
    expect(count.textContent).toContain('From public pages');
    expect(count.textContent).not.toMatch(/old|yesterday/);
    // Amber once the briefing has stopped; blue for yesterday's, which is the usual gap until the evening.
    const stoppedLook = notice.className;
    cleanup();
    render(<BriefingView briefings={[edition('2026-12-12', [item('Nebius lines up a $3.5 billion Citi loan')])]} source="live" book={none} />);
    const usual = screen.getByRole('status');
    expect(words(usual)).toContain('From yesterday.');
    expect(usual.className).not.toBe(stoppedLook);
    cleanup();
    render(<BriefingView briefings={[edition('2026-12-13', [item('Nebius lines up a $3.5 billion Citi loan')])]} source="live" book={none} />);
    expect(screen.queryByText(/^Last briefing/)).toBeNull();
    cleanup();
    render(<BriefingView briefings={[edition('2026-12-13', [item('Nebius lines up a $3.5 billion Citi loan')], { removed: 2 })]} source="live" book={none} />);
    expect(screen.getByRole('region', { name: 'Items in this edition' }).textContent).toContain('From public pages, 2 removed by those checks');
  });

  it('names each section with items by a short chip, and keeps the full name over its cards', () => {
    render(<BriefingView briefings={[edition('2026-12-13', [
      item('Nebius lines up a $3.5 billion Citi loan'),
      item('A lab files to list', { theme: 'other', desk: 'ipo', lyra_symbols: [] }),
      item('A small cap wins a grid order', { theme: 'other', desk: 'small_cap', lyra_symbols: [] }),
    ])]} source="live" book={none} />);
    const chips = screen.getByRole('group', { name: 'Sections' });
    expect([...chips.querySelectorAll('button')].map((b) => b.textContent)).toEqual(['All 3', 'AI labs', 'IPOs', 'Small caps']);
    expect(screen.getByRole('region', { name: 'AI labs and infrastructure' })).toBeTruthy();
    expect(screen.getByRole('region', { name: 'IPOs and filings' })).toBeTruthy();
  });

  it('heads a researched item with its headline and the company as the reader\'s list names it, the logo opening its page', () => {
    render(<BriefingView briefings={[edition('2026-12-13', [item('Nebius lines up a $3.5 billion Citi loan')], { model: 'claude-opus-5-5', searches: 16, fetches: 6 })]}
      source="live" companies={companies} book={none} />);
    const row = screen.getByRole('button', { name: /Nebius lines up a \$3.5 billion Citi loan/ });
    expect(row.textContent).toContain('NBIS · Nebius Group · AI cloud');
    expect(screen.getByRole('link', { name: 'NBIS page' }).getAttribute('href')).toBe('/tickers/NBIS');
    // Each item is its own card.
    expect(row.closest('li')?.className).toContain('terminal-panel');
    expect(document.body.textContent).toContain('Researched by Claude Opus 5.5 · 16 searches, 6 pages opened · Research,\u00a0not\u00a0advice');
  });

  it('never prints a model id, even for a Claude model it has no name for', () => {
    render(<BriefingView briefings={[edition('2026-12-13', [item('Nebius lines up a $3.5 billion Citi loan')], { model: 'claude-next-9', searches: 1, fetches: 1 })]} source="live" companies={companies} book={none} />);
    expect(document.body.textContent).toContain('Researched by Claude · 1 search, 1 page opened');
    expect(document.body.textContent).not.toContain('claude-next-9');
  });

  it('heads a free item with its takeaway, since its headline is only the company\'s name', () => {
    render(<BriefingView briefings={[edition('2026-12-13', [
      item('Micron', { lead: 'Micron breaks ground on a $100 billion AI chip plant.', lyra_symbols: [], ticker: 'MU', theme: 'semiconductors' }),
    ], { provider: 'groq', model: 'openai/gpt-oss-120b', fetches: 6 })]} source="live" book={none} />);
    const row = screen.getByRole('button', { name: /Micron breaks ground/ });
    expect(row.textContent).toContain('MU · Micron · Semiconductors');
    expect(document.body.textContent).toContain('Written by a free open-source model · 6 pages opened · Research,\u00a0not\u00a0advice');
    // The model's id means nothing to a reader (seen on /briefing, 21 Dec).
    expect(document.body.textContent).not.toMatch(/gpt-oss|groq/i);
  });

  it('opens an item to one sentence a line, what was not disclosed, its theme and its source last', () => {
    render(<BriefingView briefings={[edition('2026-12-13', [item('Nebius lines up a $3.5 billion Citi loan')])]} source="live" companies={companies} book={none} />);
    expect(screen.queryByText(/^Not disclosed/)).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /Nebius lines up/ }));
    expect(screen.getByText('A 364-day loan for data centres and GPUs.')).toBeTruthy();
    expect(screen.getByText('Bridge money, due within a year.')).toBeTruthy();
    expect(screen.getByText('Not disclosed: collateral, covenants, amount drawn.')).toBeTruthy();
    expect(screen.getByText('Risks: It must be refinanced.')).toBeTruthy();
    expect(document.body.textContent).not.toMatch(/Why it matters:/);
    expect(screen.getByRole('link', { name: 'AI labs and infrastructure theme' }).getAttribute('href')).toBe('/themes/agi-infrastructure');
    const source = screen.getByRole('link', { name: /Nebius release/ });
    expect(source.getAttribute('target')).toBe('_blank');
    const opened = source.closest('li')!;
    const links = [...opened.querySelectorAll('a')];
    expect(links[links.length - 1]).toBe(source);
  });

  it('opens an earlier edition as rows inside its card, not cards inside a card', () => {
    render(<BriefingView briefings={[edition('2026-12-13', [item('Tonight\'s loan')]), edition('2026-12-12', [item('Last night\'s loan')])]} source="live" companies={companies} book={none} />);
    fireEvent.click(screen.getByRole('button', { name: /Sat 12 Dec/ }));
    expect(screen.getByRole('button', { name: /Tonight's loan/ }).closest('li')?.className).toContain('terminal-panel');
    expect(screen.getByRole('button', { name: /Last night's loan/ }).closest('li')?.className).not.toContain('terminal-panel');
  });

  it('keeps the fun fact, with its source, in a closed row under Earlier, and draws none when the edition has none', () => {
    const fact = { fun_fact: { text: 'The first share was traded in 1602.', source: 'A museum', url: 'https://museum.example/fact' } };
    render(<BriefingView briefings={[edition('2026-12-13', [item('Nebius lines up a $3.5 billion Citi loan')], fact), edition('2026-12-12', [item('Last night\'s loan')])]} source="live" book={none} />);
    const row = screen.getByText('Fun fact').closest('details')!;
    expect(row.open).toBe(false);
    expect(row.textContent).toContain('The first share was traded in 1602.');
    expect(row.querySelector('a')?.getAttribute('href')).toBe('https://museum.example/fact');
    const earlier = screen.getByRole('region', { name: 'Earlier editions' });
    expect(earlier.compareDocumentPosition(row) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    cleanup();
    render(<BriefingView briefings={[edition('2026-12-13', [item('Nebius lines up a $3.5 billion Citi loan')])]} source="live" book={none} />);
    expect(screen.queryByText('Fun fact')).toBeNull();
  });
});

describe('no edition', () => {
  it('says there is none yet, points to Updates, and says what an edition needs', () => {
    render(<BriefingView briefings={[]} source="none" book={none} />);
    expect(screen.getByText('No edition yet')).toBeTruthy();
    expect(screen.getByText('No briefing yet.')).toBeTruthy();
    expect(screen.getByText('One appears when an item passes its source check.')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Read Updates instead' }).getAttribute('href')).toBe('/updates');
    expect(document.body.textContent).toContain('An edition needs at least one item checked against its page · How it works');
  });

  it('says the page did not load when a source did not answer, with Try again and nothing stale', () => {
    render(<BriefingView briefings={[]} source="none" failed book={none} />);
    expect(screen.getByText('Could not load')).toBeTruthy();
    expect(words(screen.getByRole('alert'))).toContain('This page did not load. Nothing is shown rather than something out of date.');
    expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy();
    expect(screen.queryByText('No briefing yet.')).toBeNull();
  });
});
