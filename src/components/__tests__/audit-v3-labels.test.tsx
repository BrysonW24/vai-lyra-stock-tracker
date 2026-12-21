// @vitest-environment jsdom
/** Words that said more than the figure behind them (audit v3 rows D04, C10, D27, C36). */
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { CalendarView } from '@/components/calendar/CalendarView';
import { InvestigationDrawerStack } from '@/components/findings/InvestigationDrawerStack';
import { MarketContextStrip } from '@/components/MarketContextStrip';
import { MarketReadView } from '@/components/updates/MarketReadView';
import { SoloMarketReadView } from '@/components/updates/SoloMarketRead';
import { DEMO_FINDINGS } from '@/lib/findings/demo-findings';
import { demoMarketContext } from '@/lib/market-context';
import { latestClosedSession, readMayBeStale } from '@/lib/updates/view';

afterEach(cleanup);

describe('the calendar callout', () => {
  it('says high or medium importance, because it counts both', () => {
    const signals = [{ symbol: 'CRWD', status: 'watchlist_setup' }] as never;
    const events = [{ id: 'e1', date: '2026-12-12', type: 'earnings', ticker: 'CRWD', title: 'CRWD earnings', importance: 'medium' }] as never;
    render(<CalendarView signals={signals} events={events} source="live" updatedAt={null} todayIso="2026-12-10" />);
    expect(screen.getByText(/upcoming high or medium importance/)).toBeTruthy();
    expect(screen.queryByText(/upcoming high-importance/)).toBeNull();
  });
});

describe('the latest US session', () => {
  it('is the last weekday that has closed in New York', () => {
    expect(latestClosedSession(new Date('2026-12-10T03:25:00Z'))).toBe('2026-12-09'); // 10:25pm on Wednesday in New York
    expect(latestClosedSession(new Date('2026-12-09T15:00:00Z'))).toBe('2026-12-08'); // 10am: today has not closed
    expect(latestClosedSession(new Date('2026-12-12T15:00:00Z'))).toBe('2026-12-11'); // Saturday
    expect(latestClosedSession(new Date('2026-12-14T15:00:00Z'))).toBe('2026-12-11'); // Monday morning
  });

  it('flags a read that is behind it', () => {
    expect(readMayBeStale('2026-12-08', new Date('2026-12-10T03:25:00Z'))).toBe(true);
    expect(readMayBeStale('2026-12-09', new Date('2026-12-10T03:25:00Z'))).toBe(false);
  });
});

describe('the updates page', () => {
  const read = { kind: 'market_read', session: '2026-12-08', factsHash: 'abc', publishedAt: '2026-12-08T21:40:00Z', figures: [], prose: null, proseNote: null, writer: null } as never;

  it('says when a newer session has closed than the one it shows', () => {
    render(<MarketReadView read={read} available now={new Date('2026-12-10T03:25:00Z')} />);
    expect(screen.getByText(/A newer US session may have closed/)).toBeTruthy();
  });

  it('says nothing extra while the read is the latest', () => {
    render(<MarketReadView read={read} available now={new Date('2026-12-09T15:00:00Z')} />);
    expect(screen.queryByText(/A newer US session may have closed/)).toBeNull();
  });
});

describe('the markets strip', () => {
  it('shows the five figures revision 3 names, each linked to the index it shows, and no fear and greed index', () => {
    render(<MarketContextStrip data={{ ...demoMarketContext, source: 'live', fearGreedIndex: 5, fearGreedLabel: 'Extreme Fear' }} />);
    const still = screen.getByRole('list', { name: 'Markets figures' });
    const names = [...still.querySelectorAll('li')].map((li) => li.querySelector('span')?.textContent);
    expect(names).toEqual(['S&P 500', 'Nasdaq 100', 'Dow', 'ASX 200', 'Gold']);
    const href = (name: string) => [...still.querySelectorAll('li')].find((li) => li.querySelector('span')?.textContent === name)?.querySelector('a')?.getAttribute('href');
    expect(href('Nasdaq 100')).toBe('https://finance.yahoo.com/quote/%5ENDX/');
    expect(href('ASX 200')).toBe('https://finance.yahoo.com/quote/%5EAXJO/');
    expect(screen.queryByText(/Fear & Greed/)).toBeNull();
  });

  it('names the Composite "Nasdaq" on a snapshot taken before the Nasdaq 100 was read', () => {
    render(<MarketContextStrip data={{ ...demoMarketContext, source: 'live', ndxPrice: undefined, ndxChangePct: undefined }} />);
    const still = screen.getByRole('list', { name: 'Markets figures' });
    const names = [...still.querySelectorAll('li')].map((li) => li.querySelector('span')?.textContent);
    expect(names).toContain('Nasdaq');
    expect(names).not.toContain('Nasdaq 100');
  });
});

describe('the finding drawer', () => {
  it('shows NR, not Total 0, for an unrated finding', () => {
    const unrated = { ...DEMO_FINDINGS[0]!, scores: { ...DEMO_FINDINGS[0]!.scores, total: 0 } };
    render(<InvestigationDrawerStack finding={unrated} stack={[{ type: 'finding', id: unrated.id }]} onPush={() => {}} onBack={() => {}} onClose={() => {}} />);
    expect(screen.getByText('Total').nextElementSibling?.textContent).toBe('NR');
  });
});


describe('the Solo updates page (row 408)', () => {
  const read = { kind: 'market_read', session: '2026-12-04', factsHash: 'h', publishedAt: '2026-12-10T01:00:00.000Z', figures: [], prose: null, proseNote: null, writer: null } as never;

  // Solo's own notice: it names the closed session it has no figures for, the one it shows, and why.
  // The kit's notice keeps its last words together with no-break spaces.
  const words = () => (document.body.textContent ?? '').replace(/\u00a0/g, ' ');

  it('names the newer closed session it has no figures for when the read is older than the last close', () => {
    render(<SoloMarketReadView read={read} now={new Date('2026-12-10T03:25:00Z')} />);
    expect(words()).toContain('No figures for Wed 9 Dec yet.');
    expect(words()).toContain('The figures below are from Fri 4 Dec.');
    expect(words()).toContain("Yahoo Finance has not sent Wed 9 Dec's closes for enough of the names yet.");
    expect(words()).toContain('Lyra asks again in a few minutes.');
  });

  it('says nothing when the read is the latest close', () => {
    render(<SoloMarketReadView read={{ ...(read as object), session: '2026-12-09' } as never} now={new Date('2026-12-10T03:25:00Z')} />);
    expect(words()).toContain('Wed 9 Dec');
    expect(words()).not.toMatch(/No figures for|The figures below are from|has not sent|Lyra asks again|A newer US session may have closed/);
  });
});
