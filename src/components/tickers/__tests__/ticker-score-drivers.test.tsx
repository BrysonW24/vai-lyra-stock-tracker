// @vitest-environment jsdom
/**
 * ticker.html's score card and "What moves the score": the read under the score and four rows, each the
 * engine's own figure or state in plain words. Lyra-check-b found neither in the code (17 Dec).
 */
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { TickerDetail } from '@/components/TickerDetail';
import { ScoreFiguresPanel } from '@/components/tickers/ScoreDetail';
import { demoDashboardData } from '@/lib/demo-data';
import { scoreDrivers, scoreRead } from '@/lib/ticker-screen';
import type { SignalRow } from '@/types/scanner';

vi.mock('@/lib/account-save', () => ({ accountSave: vi.fn() }));

const NOW = new Date('2026-12-14T10:41:00Z');
const nvda: SignalRow = {
  ...demoDashboardData.signals[0]!,
  symbol: 'NVDA',
  companyName: 'NVIDIA Corporation',
  score: 61,
  status: 'watchlist_setup',
  rsi: 41.3,
  macdState: 'bearish_but_improving',
  distanceFromLow: 6.2,
  priceVsSma200: -3.4,
  scoredOn: 'daily',
  priceDay: '2026-12-11',
  scoredDay: '2026-12-11',
  priceFinal: true,
  sample: undefined,
  lastUpdated: '2026-12-14T10:41:00Z',
};
const intel = { news: [], newsSource: 'live' as const, pageMode: 'supabase' as const };
/** The figures behind the score, as More about draws them once their row is open. */
const figures = (signal: SignalRow) => renderToStaticMarkup(<ScoreFiguresPanel signal={signal} mode="supabase" />).replace(/<!-- -->/g, '');
const page = (signal: SignalRow) =>
  renderToStaticMarkup(<TickerDetail signal={signal} intel={intel} now={NOW} book={<div data-testid="book-slot" />} />)
    .replace(/<!-- -->/g, '')
    .replace(/ /g, ' ');

describe('the read under the score', () => {
  it('says the band, the momentum and where it sits against its low, as the mockup does', () => {
    expect(scoreRead(nvda)).toEqual(['Beaten down and starting to turn.', 'Momentum is improving but has not confirmed.', 'It sits 6% above its 60-day low.']);
  });

  it('reads the live daily phrase the same way, and says 60-bar on a stored hourly scan', () => {
    expect(scoreRead({ ...nvda, macdState: 'Below signal, improving' })[1]).toBe('Momentum is improving but has not confirmed.');
    expect(scoreRead({ ...nvda, scoredOn: undefined })[2]).toBe('It sits 6% above its 60-bar low.');
  });

  it('leaves out what it does not know rather than guessing', () => {
    expect(scoreRead({ ...nvda, macdState: 'neutral', distanceFromLow: Number.NaN })).toEqual(['Beaten down and starting to turn.']);
  });
});

describe('the engine\'s own read and trend state, where the row carries them', () => {
  it('shows the read the engine wrote, word for word, instead of composing one', () => {
    const plainRead = ['No setup here right now.', 'Momentum has just turned up.', 'It sits 2% above its 60-day low.'];
    expect(scoreRead({ ...nvda, explanation: { ...nvda.explanation, plainRead } })).toEqual(plainRead);
    expect(page({ ...nvda, explanation: { ...nvda.explanation, plainRead } })).toContain('Momentum has just turned up.');
  });

  it.each([
    ['short_term_recovery', 'Recovering', 'up'],
    ['above_long_trend', 'Strong', 'up'],
    ['near_long_trend', 'Near average', 'flat'],
    ['below_long_trend', 'Weak', 'down'],
    ['broken_trend', 'Very weak', 'down'],
  ] as const)('names the trend state %s as "%s"', (trendState, word, tone) => {
    const trend = scoreDrivers({ ...nvda, trendState })[3]!;
    expect([trend.name, trend.value, trend.tone]).toEqual(['Trend', word, tone]);
  });

  it('shows "-" for the trend when no 200 average was measured, whatever the state', () => {
    expect(scoreDrivers({ ...nvda, trendState: 'broken_trend', priceVsSma200: Number.NaN })[3]!.value).toBe('-');
  });
});

describe('What moves the score', () => {
  it('has the four rows of the mockup, each from the engine', () => {
    expect(scoreDrivers(nvda).map((row) => [row.name, row.value])).toEqual([
      ['RSI', '41'],
      ['MACD', 'Improving'],
      ['Against its 60-day low', '+6.2%'],
      ['Trend', 'Below its 200-day average'],
    ]);
  });

  it('shows a state it has no word for as the engine wrote it, and a missing figure as "-"', () => {
    const rows = scoreDrivers({ ...nvda, macdState: 'something_new', rsi: Number.NaN, priceVsSma200: Number.NaN });
    expect(rows[0]!.value).toBe('-');
    expect(rows[1]!.value).toBe('something_new');
    expect(rows[3]!.value).toBe('-');
  });

  it.each([
    ['Recovering', 'Improving', 'Momentum is improving but has not confirmed.'],
    ['Weakening', 'Weakening', 'Momentum is fading.'],
    ['Flat', 'Flat', undefined],
  ])('reads the demo word %s as %s', (state, word, sentence) => {
    expect(scoreDrivers({ ...nvda, macdState: state })[1]!.value).toBe(word);
    expect(scoreRead({ ...nvda, macdState: state })[1]).toBe(sentence ?? 'It sits 6% above its 60-day low.');
  });

  it.each(['Tracked', 'Not scanned', ''])('treats "%s" (no MACD state in data.ts) as missing: a dash, and no momentum sentence', (state) => {
    expect(scoreDrivers({ ...nvda, macdState: state })[1]!.value).toBe('-');
    expect(scoreRead({ ...nvda, macdState: state })).toEqual(['Beaten down and starting to turn.', 'It sits 6% above its 60-day low.']);
  });

  it('sits after your book and before the source line, with the read inside the score card', () => {
    const html = page(nvda);
    const at = (needle: string) => html.indexOf(needle);
    expect(at('data-testid="ticker-score-read"')).toBeGreaterThan(at('data-testid="ticker-score"'));
    expect(at('data-testid="ticker-score-read"')).toBeLessThan(at('book-slot'));
    expect(at('book-slot')).toBeLessThan(at('What moves the score'));
    expect(at('What moves the score')).toBeLessThan(at('data-testid="ticker-source"'));
    expect(html).toContain('It sits 6% above its 60-day low.');
  });

  it('is not drawn, nor the read, when the page shows no figures (a sample row on a signed-in page)', () => {
    const html = renderToStaticMarkup(<TickerDetail signal={{ ...nvda, sample: true }} intel={intel} now={NOW} book={null} />);
    expect(html).not.toContain('What moves the score');
    expect(html).not.toContain('ticker-score-read');
  });

  it('gives each row of the figures behind the score 44px, so a source mark stays inside its own row', () => {
    expect(figures(nvda)).toContain('[&amp;&gt;*]:min-h-[44px]');
  });

  it('marks every value in the figures behind the score as right-aligned, so alignment never depends on position', () => {
    const html = figures(nvda);
    const start = html.indexOf('[&amp;&gt;.text-right]:justify-end');
    expect(start).toBeGreaterThan(-1);
    const grid = new DOMParser().parseFromString(html, 'text/html').querySelector('[class*="text-right]:justify-end"]')!;
    const cells = [...grid.children];
    expect(cells.length % 2).toBe(0);
    cells.forEach((cell, index) => expect(cell.classList.contains('text-right')).toBe(index % 2 === 1));
  });

  it('keeps the moving averages "?" and its source mark 28px apart, so their 44px taps do not overlap', () => {
    const doc = new DOMParser().parseFromString(figures(nvda), 'text/html');
    const help = doc.querySelector('[data-testid="more-score-figures"] button[aria-label^="What is Moving Averages"]')!;
    // The "?" sits inside its own help wrapper, so climb to the element that holds both marks.
    let pair: Element | null = help.parentElement;
    while (pair && !pair.querySelector('button[aria-label^="Where "]')) pair = pair.parentElement;
    expect(pair).not.toBeNull();
    expect(pair!.contains(help)).toBe(true);
    expect(pair!.className).toContain('gap-[28px]');
  });

  it.each([
    ['Not scanned', '-'],
    ['Tracked', '-'],
    ['bearish_but_improving', 'Improving'],
  ])('shows the MACD state %s as %s in the figures behind the score, the same word as the score card', (state, shown) => {
    const doc = new DOMParser().parseFromString(figures({ ...nvda, macdState: state }), 'text/html');
    const grid = doc.querySelector('[data-testid="more-score-figures"] [class*="text-right]:justify-end"]')!;
    const cells = [...grid.children];
    const label = cells.findIndex((cell) => cell.textContent?.trim().startsWith('MACD state'));
    expect(cells[label + 1]!.textContent?.trim()).toBe(shown);
  });
});
