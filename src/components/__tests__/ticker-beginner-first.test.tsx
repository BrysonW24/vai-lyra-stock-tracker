// @vitest-environment jsdom
import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, describe, it, expect, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { TickerDetail } from '@/components/TickerDetail';
import { ScoreFiguresPanel, SetupReadPanel } from '@/components/tickers/ScoreDetail';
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
/** More about for the name, with the rows the address names open. */
const drawMore = async (open?: string) => render(await MorePage({ params: Promise.resolve({ symbol: signal.symbol }), searchParams: Promise.resolve(open ? { open } : {}) }));

describe('ticker page is beginner-first', () => {
  it('shows the reading and the reader’s book, and leaves the longer research detail to More about', () => {
    // The page runs the price, the buttons, the score and your book to the source line. The chart, the month of
    // prices, the score in words and the setup read are on More about, one tap away (ticker-v3.html, 24 Dec 2026).
    expect(at('ticker-score')).toBeGreaterThan(-1);
    expect(at('Price')).toBeLessThan(at('ticker-score'));
    expect(at('ticker-score')).toBeLessThan(at('book-slot'));
    expect(at('book-slot')).toBeLessThan(at('ticker-source'));
    // The page ends on its source line, as drawn, with no More detail row above it.
    for (const moved of ['ticker-plain-read', 'ticker-explanation', 'ticker-more', 'More detail']) expect(at(moved)).toBe(-1);
    expect(html).toContain(`href="/tickers/${signal.symbol}/more"`);
  });

  // The founder approved mockups/ticker.html on 13 Dec 2026, after this test pinned the setup read and the lists in
  // front (10 Dec). Lyra-comms ruling 10 (20 Dec 2026) moved them one tap deeper, into More detail on this page.
  // The stock page drawing the founder approved on 24 Dec 2026 (mockups/ticker-v3.html) has no More detail row: the
  // block is on More about, behind its own row, still for the name and never on the general How it works page. What
  // a beginner needs to avoid a mistake is still drawn for the name, reachable by keyboard, its open state announced.
  it('holds the setup read, its factor bars and each list for the name behind its own More about row, keyboard-reachable, its open state announced', async () => {
    const shut = await drawMore();
    const shutLink = within(screen.getByTestId('more-row-read')).getByRole('link');
    // A link is in the tab order and its aria-expanded tells a screen reader whether the row is open; nothing takes that away.
    expect(shutLink.tagName).toBe('A');
    for (const attribute of ['tabindex', 'role', 'aria-hidden']) expect(shutLink.hasAttribute(attribute)).toBe(false);
    expect(shutLink.textContent).toContain('The setup read');
    expect(shutLink.textContent).toContain('What triggered it, what is missing and the risks');
    expect(shutLink.getAttribute('aria-expanded')).toBe('false');
    expect(shutLink.getAttribute('href')).toBe(`/tickers/${signal.symbol}/more?open=read`);
    expect(screen.queryByTestId('ticker-explanation')).toBeNull();
    shut.unmount();

    const { container } = await drawMore('read');
    const row = screen.getByTestId('more-row-read');
    expect(within(row).getAllByRole('link')[0]!.getAttribute('aria-expanded')).toBe('true');
    const inside = within(row);
    expect(inside.getByText('Setup read · oversold-recovery')).toBeTruthy();
    for (const factor of buildScoreBreakdown(signal.scoreBreakdown)) expect(inside.getAllByText(factor.label, { exact: false }).length).toBeGreaterThan(0);
    expect(row.textContent).toContain('A high score means beaten-down and turning up');
    expect(inside.getByRole('link', { name: 'How past signals turned out' }).getAttribute('href')).toBe('/track-record');
    const lists = within(inside.getByTestId('ticker-explanation'));
    for (const title of ['Triggered because', 'Missing confirmation', 'Risk notes']) expect(lists.getByText(title)).toBeTruthy();
    for (const line of [...signal.explanation.triggeredBecause, ...signal.explanation.riskNotes]) expect(lists.getByText(line)).toBeTruthy();
    expect(signal.explanation.missingConfirmation.length).toBeGreaterThan(0);
    // It is drawn once there, and not on the stock page.
    expect(container.querySelectorAll('[data-testid="ticker-explanation"]')).toHaveLength(1);
    expect(at('ticker-explanation')).toBe(-1);
  });

  it('keeps past similar setups for the name on More about, one tap from the who row', async () => {
    expect(html).toContain(`href="/tickers/${signal.symbol}/more"`);
    render(await MorePage({ params: Promise.resolve({ symbol: signal.symbol }), searchParams: Promise.resolve({}) }));
    const row = screen.getByTestId('more-row-outcomes');
    expect(row.textContent).toContain('Past similar setups');
    expect(within(row).getByRole('link').getAttribute('href')).toBe(`/tickers/${signal.symbol}/more?open=outcomes`);
  });

  it('puts the indicator detail behind its own keyboard-reachable More about row, which still holds every number', async () => {
    const shut = await drawMore();
    const shutLink = within(screen.getByTestId('more-row-metrics')).getByRole('link');
    expect(shutLink.textContent).toContain('The figures behind the score');
    expect(shutLink.getAttribute('aria-expanded')).toBe('false');
    expect(shutLink.getAttribute('href')).toBe(`/tickers/${signal.symbol}/more?open=metrics`);
    expect(shut.container.textContent).not.toContain('Current metrics');
    shut.unmount();

    await drawMore('metrics');
    const more = screen.getByTestId('more-row-metrics').textContent ?? '';
    expect(more).toMatch(/Since (last scan|the previous day)/);
    for (const label of ['MACD Hist', 'Volume ratio', '200MA']) expect(more).toContain(label);
  });

  it('labels the low distance by the bars that produced it in the figures behind the score', () => {
    const detail = (scoredOn: 'daily' | undefined) => renderToStaticMarkup(<ScoreFiguresPanel signal={{ ...signal, scoredOn, sample: undefined }} mode="supabase" />);
    expect(detail('daily')).toContain('60D low distance');
    expect(detail('daily')).not.toContain('60-bar low distance');
    expect(detail(undefined)).toContain('60-bar low distance');
    expect(detail(undefined)).not.toContain('60D low distance');
  });

  it('shows an arrow on each of the two rows, so it is clear that they open', async () => {
    await drawMore();
    for (const id of ['read', 'metrics']) {
      const arrow = within(screen.getByTestId(`more-row-${id}`)).getByRole('link').querySelector('svg');
      expect(arrow).not.toBeNull();
      expect(arrow!.getAttribute('aria-hidden')).toBe('true');
    }
  });

  it('places the score in its band, so a low score cannot be read as a high one', () => {
    const read = (status: typeof signal.status, score: number) => {
      const out = renderToStaticMarkup(<SetupReadPanel signal={{ ...signal, status, score }} solo={false} />);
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
