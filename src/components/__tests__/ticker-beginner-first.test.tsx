// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, it, expect, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { TickerDetail } from '@/components/TickerDetail';
import { demoDashboardData } from '@/lib/demo-data';
import { buildScoreBreakdown } from '@/lib/score-breakdown';
import MorePage from '@/app/tickers/[symbol]/more/page';

// Only for drawing More about below: the demo's data, no calendar database, and its heavier panels left out.
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: () => {}, push: () => {} }), usePathname: () => '/tickers' }));
vi.mock('@/lib/data', async () => {
  const { demoDashboardData: data } = await import('@/lib/demo-data');
  return { getDashboardData: async () => data };
});
vi.mock('@/lib/calendar-live', () => ({ getCalendarEventsLive: async () => ({ events: [], source: 'live', unavailable: false }) }));
vi.mock('@/lib/retired-symbols', () => ({ isRetired: async () => false }));
vi.mock('@/components/AppShell', () => ({ AppShell: ({ children }: { children: React.ReactNode }) => children }));
vi.mock('@/components/research/SaveButton', () => ({ SaveButton: () => null }));
vi.mock('@/components/TickerChartView', () => ({ TickerChartView: () => null }));
vi.mock('@/components/tickers/ResearchSummary', () => ({ ResearchSummary: () => null }));
vi.mock('@/components/tickers/OutcomeHistoryPanel', () => ({ OutcomeHistoryPanel: () => null }));
vi.mock('@/components/tickers/TickerMonthPrice', () => ({ TickerMonthPrice: () => null }));

afterEach(cleanup);

const signal = demoDashboardData.signals[0];
const intel = { news: [], newsSource: 'sample' as const, pageMode: 'supabase' as const };
const html = renderToStaticMarkup(
  <TickerDetail
    signal={signal}
    intel={intel}
    book={<div data-testid="book-slot">YOUR BOOK</div>}
  />,
);
const at = (needle: string) => html.indexOf(needle);

describe('ticker page is beginner-first', () => {
  it('shows the reading, chart and reader’s book before the longer research detail', () => {
    // The render (mockups/ticker.html) runs the price, the buttons, the score and your book to the source line.
    // The chart and the month of prices moved to More about; the score in words is in More detail.
    expect(at('ticker-plain-read')).toBeGreaterThan(-1);
    expect(at('ticker-score')).toBeGreaterThan(-1);
    expect(at('ticker-more')).toBeLessThan(at('ticker-plain-read'));
    expect(at('Price')).toBeLessThan(at('ticker-score'));
    expect(at('ticker-score')).toBeLessThan(at('book-slot'));
    expect(at('book-slot')).toBeLessThan(at('ticker-source'));
    expect(at('book-slot')).toBeLessThan(at('ticker-more'));
    // The page ends on its source line, as drawn: More detail is the last row above it.
    expect(at('ticker-more')).toBeLessThan(at('ticker-source'));
  });

  // The founder approved mockups/ticker.html on 13 Dec 2026, after this test pinned the setup read and the lists in
  // front (10 Dec). Lyra-comms ruling 10 (20 Dec 2026): they move one tap deeper, into More detail on this page,
  // never to the general How it works page. What a beginner needs to avoid a mistake is still drawn for the name,
  // and reachable by keyboard, with its open state announced.
  it('holds the setup read, its factor bars and each list for the name inside More detail, keyboard-reachable, its open state announced', () => {
    const { container } = render(<TickerDetail signal={signal} intel={intel} book={<div data-testid="book-slot" />} />);
    const details = container.querySelector('details[data-testid="ticker-more"]') as HTMLDetailsElement;
    const summary = details.firstElementChild as HTMLElement;
    // A native summary is in the tab order and tells a screen reader whether it is open; nothing here takes that away.
    expect(summary.tagName).toBe('SUMMARY');
    for (const attribute of ['tabindex', 'role', 'aria-hidden']) expect(summary.hasAttribute(attribute)).toBe(false);
    expect(summary.textContent).toContain('the setup read, what is missing, risks');
    expect(details.open).toBe(false);
    fireEvent.click(summary);
    expect(details.open).toBe(true);

    const inside = within(details);
    expect(inside.getByText('Setup read · oversold-recovery')).toBeTruthy();
    for (const factor of buildScoreBreakdown(signal.scoreBreakdown)) expect(inside.getAllByText(factor.label, { exact: false }).length).toBeGreaterThan(0);
    expect(details.textContent).toContain('A high score means beaten-down and turning up');
    expect(inside.getByRole('link', { name: 'How past signals turned out' }).getAttribute('href')).toBe('/track-record');
    const lists = within(inside.getByTestId('ticker-explanation'));
    for (const title of ['Triggered because', 'Missing confirmation', 'Risk notes']) expect(lists.getByText(title)).toBeTruthy();
    for (const line of [...signal.explanation.triggeredBecause, ...signal.explanation.riskNotes]) expect(lists.getByText(line)).toBeTruthy();
    expect(signal.explanation.missingConfirmation.length).toBeGreaterThan(0);
    // None of it is also drawn in the page body above More detail.
    expect(container.querySelectorAll('[data-testid="ticker-explanation"]')).toHaveLength(1);
  });

  it('keeps past similar setups for the name on More about, one tap from the who row', async () => {
    expect(html).toContain(`href="/tickers/${signal.symbol}/more"`);
    render(await MorePage({ params: Promise.resolve({ symbol: signal.symbol }), searchParams: Promise.resolve({}) }));
    const row = screen.getByTestId('more-row-outcomes');
    expect(row.textContent).toContain('Past similar setups');
    expect(within(row).getByRole('link').getAttribute('href')).toBe(`/tickers/${signal.symbol}/more?open=outcomes`);
  });

  it('puts the indicator detail behind a native, keyboard-reachable disclosure that still holds every number', () => {
    const more = html.slice(at('ticker-more'));
    expect(html).toMatch(/<details[^>]*data-testid="ticker-more"/);
    expect(more).toMatch(/<summary[^>]*><span>More detail/);
    expect(more).toMatch(/Since (last scan|the previous day)/);
    for (const label of ['MACD Hist', 'Volume ratio', '200MA']) expect(more).toContain(label);
  });

  it('labels the low distance by the bars that produced it inside More detail', () => {
    const detail = (scoredOn: 'daily' | undefined) => {
      const out = renderToStaticMarkup(<TickerDetail signal={{ ...signal, scoredOn, sample: undefined }} intel={intel} />);
      return out.slice(out.indexOf('ticker-more'));
    };
    expect(detail('daily')).toContain('60D low distance');
    expect(detail('daily')).not.toContain('60-bar low distance');
    expect(detail(undefined)).toContain('60-bar low distance');
    expect(detail(undefined)).not.toContain('60D low distance');
  });

  it('shows an arrow on the More detail summary, so it is clear that it opens', () => {
    const summary = html.slice(at('ticker-more')).match(/<summary[\s\S]*?<\/summary>/)?.[0] ?? '';
    expect(summary).toContain('<svg');
    expect(summary).toContain('aria-hidden="true"');
  });

  it('places the score in its band, so a low score cannot be read as a high one', () => {
    const read = (status: typeof signal.status, score: number) => {
      const out = renderToStaticMarkup(<TickerDetail signal={{ ...signal, status, score }} intel={intel} />);
      return out.match(/data-testid="ticker-plain-read"[^>]*>([\s\S]*?)<\/p>/)?.[1].replace(/<!-- -->/g, '') ?? '';
    };
    expect(read('no_signal', 12)).toContain('Score 12 out of 100, below the watchlist band, so Lyra reads no setup here.');
    expect(read('strong_setup', 82)).toContain('Score 82 out of 100, in the strong setup band, the top of the scale.');
    expect(read('watchlist_setup', 64)).toContain('in the watchlist band');
    expect(read('no_signal', 12)).not.toContain('strong setup band');
    expect(read('no_signal', 12)).toContain('research, not a call to buy or sell');
  });

  it('shows the band on the score card as the tag the engine decided, with the strong line under it', () => {
    // The render's score card: the score, the band the engine decided as a tag, and the strong line under it.
    const card = (status: typeof signal.status, score: number) => {
      const out = renderToStaticMarkup(<TickerDetail signal={{ ...signal, status, score, sample: undefined }} intel={intel} />);
      return out.match(/data-testid="ticker-score"[^>]*>([\s\S]*?)<\/section>/)?.[1] ?? '';
    };
    expect(card('no_signal', 12)).toMatch(/>12<\/span>/);
    expect(card('no_signal', 12)).toContain('Strong setups start at 75');
    expect(card('no_signal', 12)).not.toMatch(/>(Strong|Watch)</);
    expect(card('strong_setup', 82)).toContain('>Strong<');
    expect(card('watchlist_setup', 64)).toContain('>Watch<');
    expect(html).toContain('Research,\u00a0not\u00a0advice');
  });
});
