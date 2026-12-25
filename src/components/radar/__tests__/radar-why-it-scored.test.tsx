// @vitest-environment jsdom
/**
 * explore-radar.html's opened name, "why it scored": a row opens its own view with the score and its
 * status, the engine's five parts with the reading behind each, how setups with the same status did over
 * 20 trading days (from the track record, read once on the first opening and never on load), and Open,
 * which goes to the ticker page. Back returns to the list as it was.
 */
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { AnchorHTMLAttributes } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('next/link', () => ({
  default: ({ href, children, prefetch: _prefetch, ...rest }: AnchorHTMLAttributes<HTMLAnchorElement> & { href: string; prefetch?: boolean }) => <a href={href} {...rest}>{children}</a>,
}));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: () => {}, refresh: () => {}, replace: () => {} }),
  usePathname: () => '/radar',
  useSearchParams: () => new URLSearchParams(),
}));

import { RadarList } from '@/components/radar/RadarList';
import { WhyItScored, type StatusRecord } from '@/components/radar/WhyItScored';
import { demoDashboardData } from '@/lib/demo-data';
import type { HorizonStat, TrackRecordGroup } from '@/lib/track-record';
import type { SignalRow } from '@/types/scanner';
import { installMemoryStorage } from '../../../../tests/setup/memory-storage';

const signal: SignalRow = {
  ...demoDashboardData.signals[0]!,
  symbol: 'NVDA',
  companyName: 'Nvidia',
  score: 88,
  scoreDelta: 6,
  status: 'strong_setup',
  scoreBreakdown: { rsiScore: 22, macdScore: 27, priceLocationScore: 14, trendScore: 12, volumeScore: 13 },
  rsi: 44.2,
  macdState: 'Rising',
  histDelta: 0.2,
  distanceFromLow: 4,
  priceVsSma200: 3.2,
  volumeRatio: 1.6,
  sample: false,
  lastUpdated: '2026-12-13T22:05:00Z',
};

const month = (n: number, winRatePct: number | null): HorizonStat => ({ horizon: '20d', n, winRatePct, avgReturnPct: 1, medianReturnPct: 1, bestPct: 5, worstPct: -5 });
const group = (n: number, winRatePct: number | null): TrackRecordGroup => ({ signalStatus: 'strong_setup', totalRows: n, newest: '2026-12-10', horizons: [month(n, winRatePct)] });
const words = (el: Element | null | undefined) => (el?.textContent ?? '').replace(/\s+/g, ' ').trim();
/** The line under the opened name's score. */
const scoreLine = () => words(screen.getByRole('region', { name: 'Why it scored' }).querySelector('p'));
const partLines = () => [...screen.getByRole('region', { name: 'Why it scored' }).querySelectorAll('li')].map(words);
/** A row on the list, which is one button. */
const rowOf = (symbol: string) => screen.getAllByRole('button').find((button) => button.closest('li') && button.textContent?.includes(symbol))!;
const ready = (groups: TrackRecordGroup[], measured = true): StatusRecord => ({ kind: 'ready', measured, groups, to: '2026-12-10' });

let calls: string[] = [];
beforeEach(() => {
  installMemoryStorage();
  calls = [];
  window.history.replaceState(null, '', '/radar');
  vi.stubGlobal('fetch', async (url: string) => {
    calls.push(url);
    return new Response(JSON.stringify({ ok: true, provenance: 'measured', groups: [group(100, 61)], window: { from: '2026-01-02', to: '2026-12-10' } }));
  });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('a name opened on the radar', () => {
  it('shows the score with its status and change, and the five engine parts in order with their readings', () => {
    render(<WhyItScored signal={signal} group="Semiconductors" record={ready([group(100, 61)])} />);
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('NVDA');
    expect(screen.getByText('Nvidia · Semiconductors')).toBeTruthy();
    expect(scoreLine()).toBe('88Strong · up 6 since the last scan');
    // Each bar is the part's own points out of its maximum, said to a screen reader.
    expect(partLines()).toEqual([
      'Selling has easedRSI 44, 88 of 100',
      'Momentum turning upMACD rising, 90 of 100',
      'Near its 60-day low4% above, 93 of 100',
      'Volume against usual1.6 times, 87 of 100',
      'Long-term trendAbove 200-day, 80 of 100',
    ]);
    // The score it is measured against is this one less its change.
    expect(words(screen.getByText('Last scan').closest('li'))).toBe('Last scan82');
    expect(screen.getByRole('link', { name: 'Open NVDA' }).getAttribute('href')).toBe('/tickers/NVDA');
    expect([...document.querySelectorAll('[class*="lyra-brand-gradient"]')].map(words)).toEqual(['Open NVDA']);
    expect(screen.getByText('See the Track Record').closest('a')?.getAttribute('href')).toBe('/track-record');
  });

  it('claims a turn only where the reading shows one, and says when a part was not measured', () => {
    render(<WhyItScored signal={{ ...signal, rsi: 72, histDelta: -0.2, distanceFromLow: 31, priceVsSma200: -4, volumeRatio: Number.NaN }} record={null} />);
    expect(partLines().map((line) => line.replace(/, \d+ of 100$/, ''))).toEqual([
      'Selling pressureRSI 72',
      'MomentumMACD falling',
      'Against its 60-day low31% above',
      'Volume against usualNot measured',
      'Long-term trendBelow 200-day',
    ]);
    expect(partLines()[3]).toBe('Volume against usualNot measured');
  });

  it('says the long-term trend was not measured for a name with no 200-day average, never above or below', () => {
    render(<WhyItScored signal={{ ...signal, priceVsSma200: Number.NaN }} record={null} />);
    expect(partLines()[4]).toBe('Long-term trendNot measured');
    cleanup();
    // The same for a name with under 60 bars: no 60-day low, so it is not "near" it.
    render(<WhyItScored signal={{ ...signal, distanceFromLow: Number.NaN }} record={null} />);
    expect(partLines()[2]).toBe('Against its 60-day lowNot measured');
    cleanup();
    // Level with the average is a reading, and it is not below.
    render(<WhyItScored signal={{ ...signal, priceVsSma200: 0 }} record={null} />);
    expect(partLines()[4]!.replace(/, \d+ of 100$/, '')).toBe('Long-term trendAbove 200-day');
  });

  it('dates a daily score by its close, and says when prices were read', () => {
    render(<WhyItScored signal={{ ...signal, scoredOn: 'daily', scoredDay: '2026-12-11' }} record={null} />);
    expect(words(screen.getByRole('link', { name: 'How it works' }).closest('p'))).toBe('Scored at the Fri 11 Dec close, Yahoo Finance prices read 9:05am, 14 Dec · How it works');
    expect(screen.getByText('The trading day before')).toBeTruthy();
    cleanup();
    render(<WhyItScored signal={signal} record={null} />);
    expect(words(screen.getByRole('link', { name: 'How it works' }).closest('p'))).toBe('Scanned 9:05am, 14 Dec · How it works');
  });

  it('says how setups with the same status did over 20 trading days, with the count and the date', () => {
    render(<WhyItScored signal={signal} record={ready([group(6558, 61)])} />);
    expect(words(screen.getByText('Setups like this before').closest('li'))).toBe('Setups like this before61 of 100 roseOver 20 days · Track Record');
    // The count is one tap deeper, in the sentence that says how the rate is counted.
    expect(screen.getByText('61% of 6,558 strong setups rose more than 0.3% within 20 trading days.')).toBeTruthy();
    expect(screen.getByText('A stock counts once in four weeks.')).toBeTruthy();
    expect(screen.getByText(/^Signals to 10 Dec 2026/)).toBeTruthy();
  });

  it('says its past results are for the hourly score, and names the daily one only above a daily score', () => {
    const { rerender } = render(<WhyItScored signal={{ ...signal, scoredOn: 'daily', scoredDay: '2026-12-11' }} record={ready([group(6558, 61)])} />);
    expect(screen.getByText('These results are for scores from hourly prices.')).toBeTruthy();
    expect(screen.getByText('The score above is from daily prices.')).toBeTruthy();
    rerender(<WhyItScored signal={signal} record={ready([group(6558, 61)])} />);
    expect(screen.queryByText('The score above is from daily prices.')).toBeNull();
  });

  it('shows the count and no rate under 20 results, and says so when there are none', () => {
    const few = render(<WhyItScored signal={signal} record={ready([group(12, 75)])} />);
    // Nine of twelve is said as that, here and one tap down, and never as 75 of 100 or 75%.
    expect(words(screen.getByText('Setups like this before').closest('li'))).toBe('Setups like this before9 of 12 roseOver 20 days · Track Record');
    expect(screen.getByText('9 of the 12 with a 20-day result rose more than 0.3%.')).toBeTruthy();
    expect(screen.queryByText(/75/)).toBeNull();
    few.unmount();
    render(<WhyItScored signal={signal} record={ready([], false)} />);
    expect(screen.getByText('No strong setups have a 20-day result yet.')).toBeTruthy();
  });

  it('says plainly when the track record could not be read', () => {
    render(<WhyItScored signal={signal} record={{ kind: 'error' }} />);
    expect(screen.getByText('Lyra could not read the track record.')).toBeTruthy();
  });

  it('opens its own view, Back returns to the list as it was, and the track record is read once, only when opened', async () => {
    render(
      <RadarList signals={[signal, { ...signal, symbol: 'AMD', score: 64 }]} groups={{}} portfolioSymbols={[]} watchlistSymbols={[]} solo={false} readAt="2026-12-13T22:05:00Z" readToday />,
    );
    expect(calls).toEqual([]);
    fireEvent.click(within(screen.getByRole('group', { name: 'Which names' })).getByRole('button', { name: 'Strong' }));
    fireEvent.click(rowOf('NVDA'));
    // The list is gone and the reader is at the opened name, by keyboard too.
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('NVDA');
    expect(screen.queryByRole('group', { name: 'Which names' })).toBeNull();
    expect(document.activeElement?.getAttribute('aria-label')).toBe('Why NVDA scored 88');
    await waitFor(() => expect(screen.getByText('61 of 100 rose')).toBeTruthy());

    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    await waitFor(() => expect(screen.getByRole('heading', { level: 1 }).textContent).toBe("Today's scan"));
    expect(within(screen.getByRole('group', { name: 'Which names' })).getByRole('button', { name: 'Strong' }).getAttribute('aria-pressed')).toBe('true');
    // Focus goes back to the row once the list is drawn again.
    await waitFor(() => expect(document.activeElement).toBe(rowOf('NVDA')));

    fireEvent.click(rowOf('AMD'));
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('AMD');
    expect(calls).toEqual(['/api/track-record']);
    // The phone's own Back does the same as the button.
    window.history.back();
    await waitFor(() => expect(screen.getByRole('heading', { level: 1 }).textContent).toBe("Today's scan"));
  });

  // Drawn anew each time, as a page is: the same element given twice would not be drawn again.
  const twoNames = () => <RadarList signals={[signal, { ...signal, symbol: 'AMD', score: 64 }]} groups={{}} portfolioSymbols={[]} watchlistSymbols={[]} solo={false} readAt="2026-12-13T22:05:00Z" readToday />;
  const chip = (name: string) => within(screen.getByRole('group', { name: 'Which names' })).getByRole('button', { name });

  it('puts the opened name in the address, and keeps the list\'s choices on that history entry', () => {
    render(twoNames());
    fireEvent.click(chip('Strong'));
    fireEvent.click(rowOf('NVDA'));
    expect(new URLSearchParams(window.location.search).get('name')).toBe('NVDA');
    expect(window.history.state).toMatchObject({ radarName: 'NVDA', radarList: { show: 'strong', only: 'any', sort: 'score' }, radarFrom: { row: 0, top: 0 } });
  });

  it('comes back to the opened name from its ticker page, with the list under it as the reader left it', async () => {
    // Back from /tickers/NVDA draws the page afresh on the entry the opened name pushed.
    window.history.replaceState(null, '', '/radar');
    window.history.pushState({ radarName: 'AMD', radarList: { show: 'strong', only: 'any', prime: false, setupsFromHome: false, sort: 'score', band: null, all: false }, radarFrom: { row: 1, top: 0 } }, '', '/radar?name=AMD');
    render(twoNames());
    await waitFor(() => expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('AMD'));
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    await waitFor(() => expect(screen.getByRole('heading', { level: 1 }).textContent).toBe("Today's scan"));
    expect(chip('Strong').getAttribute('aria-pressed')).toBe('true');
    expect(chip('All').getAttribute('aria-pressed')).toBe('false');
    expect(window.location.search).toBe('');
    // The row the name was opened from, the second, has the focus again.
    await waitFor(() => expect(document.activeElement).toBe(rowOf('AMD')));
  });

  it('ignores choices on a history entry that this list does not offer', async () => {
    window.history.replaceState({ radarName: 'NVDA', radarList: { show: 'everything', only: 'any', sort: 'score' } }, '', '/radar?name=NVDA');
    render(twoNames());
    await waitFor(() => expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('NVDA'));
    window.history.replaceState(null, '', '/radar');
    fireEvent(window, new PopStateEvent('popstate'));
    await waitFor(() => expect(screen.getByRole('heading', { level: 1 }).textContent).toBe("Today's scan"));
    expect(chip('All').getAttribute('aria-pressed')).toBe('true');
  });

  /** The list beside two links of the kind the menu holds: one to the list itself, one to another page. */
  const withLinks = () => (
    <>
      <a href="/radar">Today&apos;s scan</a>
      <a href="/wire">Updates</a>
      {twoNames()}
    </>
  );

  it("leaves the opened name when a link to the list itself is tapped, as the menu's Today's scan is, with no page drawn again", async () => {
    render(withLinks());
    fireEvent.click(rowOf('NVDA'));
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('NVDA');
    const entries = window.history.length;
    // fireEvent says false when the tap was taken: the router is not asked, so nothing waits on the server.
    expect(fireEvent.click(screen.getByRole('link', { name: "Today's scan" }))).toBe(false);
    expect(window.location.pathname + window.location.search).toBe('/radar');
    expect(window.history.length).toBe(entries + 1);
    await waitFor(() => expect(screen.getByRole('heading', { level: 1 }).textContent).toBe("Today's scan"));
    expect(screen.getByRole('group', { name: 'Which names' })).toBeTruthy();
  });

  it('leaves every other link to the router: another page, a new tab, and the list link when no name is open', () => {
    render(withLinks());
    // The test itself ends each tap it expects to be left alone, so the test page goes nowhere.
    const left: boolean[] = [];
    const end = (event: MouseEvent) => {
      left.push(!event.defaultPrevented);
      event.preventDefault();
    };
    document.addEventListener('click', end);
    try {
      // No name open: the link to the list is an ordinary link.
      fireEvent.click(screen.getByRole('link', { name: "Today's scan" }));
      fireEvent.click(rowOf('NVDA'));
      expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('NVDA');
      fireEvent.click(screen.getByRole('link', { name: 'Updates' }));
      fireEvent.click(screen.getByRole('link', { name: "Today's scan" }), { metaKey: true });
      expect(window.location.pathname + window.location.search).toBe('/radar?name=NVDA');
      expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('NVDA');
    } finally {
      document.removeEventListener('click', end);
    }
    // Four taps reached the page untouched: the list link with no name open, the row, Updates, and the new-tab tap.
    expect(left).toEqual([true, true, true, true]);
  });

  it('leaves the opened name when the page is drawn again at the list address, as a router move does', async () => {
    const { rerender } = render(twoNames());
    fireEvent.click(rowOf('NVDA'));
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('NVDA');
    // The address moves to /radar with no Back involved, and the page is drawn again with it.
    window.history.pushState(null, '', '/radar');
    rerender(twoNames());
    await waitFor(() => expect(screen.getByRole('heading', { level: 1 }).textContent).toBe("Today's scan"));
    expect(screen.getByRole('group', { name: 'Which names' })).toBeTruthy();
  });

  it('puts the list in the place of a name reached by its address alone', async () => {
    // A shared or reloaded address: no entry of this page's own to go back to.
    window.history.replaceState(null, '', '/radar?name=NVDA');
    render(twoNames());
    await waitFor(() => expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('NVDA'));
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    await waitFor(() => expect(screen.getByRole('heading', { level: 1 }).textContent).toBe("Today's scan"));
    expect(window.location.pathname + window.location.search).toBe('/radar');
  });

  it('shows the list for a name in the address that the scan does not carry', async () => {
    window.history.replaceState(null, '', '/radar?name=NOSUCH');
    render(twoNames());
    await waitFor(() => expect(rowOf('NVDA')).toBeTruthy());
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe("Today's scan");
  });

  it('keeps every line at 12px or more', () => {
    const { container } = render(<WhyItScored signal={signal} record={ready([group(100, 61)])} />);
    const small = [...container.querySelectorAll('*')].filter((el) => /(^|\s)text-\[(9|10|10\.5|11)px\]/.test(el.getAttribute('class') ?? ''));
    expect(small.map((el) => el.textContent)).toEqual([]);
  });
});

describe('guards on the opened name (#1107)', () => {
  it('shows "No score yet" with no bars for a missing score, never a 0', () => {
    const { container } = render(<WhyItScored signal={{ ...signal, score: null, scoreDelta: null }} record={null} />);
    expect(scoreLine()).toBe('-No score yet');
    expect(partLines()).toEqual([]);
    expect(container.textContent).not.toMatch(/\b0 of 100|since the last scan|Last scan/);
  });

  it('names a missing score on the opened name, not "scored 0", and puts no 0 in a score\'s place on the row', () => {
    render(<RadarList signals={[{ ...signal, score: null, scoreDelta: null }]} groups={{}} portfolioSymbols={[]} watchlistSymbols={[]} solo={false} readAt="2026-12-13T22:05:00Z" readToday />);
    // A row carries no score since rows lead with the price: it ends on its price and the day's move.
    expect(words(rowOf('NVDA'))).toMatch(/\$[\d,.]+[+-][\d.]+% \w+$/);
    fireEvent.click(rowOf('NVDA'));
    expect(screen.getByRole('group', { name: 'Why NVDA has no score yet' })).toBeTruthy();
    expect(screen.queryByRole('group', { name: /scored 0/ })).toBeNull();
  });

  it('shows the parts only when they add up to the score', () => {
    const off = render(<WhyItScored signal={{ ...signal, score: 70 }} record={null} />);
    expect(screen.getByText('The breakdown of this score is not available.')).toBeTruthy();
    expect(partLines()).toEqual([]);
    off.unmount();
    const missing = render(<WhyItScored signal={{ ...signal, scoreBreakdown: { ...signal.scoreBreakdown, volumeScore: null } }} record={null} />);
    expect(screen.getByText('The breakdown of this score is not available.')).toBeTruthy();
    expect(partLines()).toEqual([]);
    missing.unmount();
    // Parts of 110 capped at 100 are the engine's own sum.
    render(<WhyItScored signal={{ ...signal, score: 100, scoreBreakdown: { rsiScore: 25, macdScore: 30, priceLocationScore: 15, trendScore: 15, volumeScore: 25 } }} record={null} />);
    expect(partLines()).toHaveLength(5);
    expect(screen.queryByText('The breakdown of this score is not available.')).toBeNull();
  });

  it('sorts a first scan after every real change, falls included, on Biggest score change', () => {
    const rows: SignalRow[] = [
      { ...signal, symbol: 'FRST', score: 90, scoreDelta: null },
      { ...signal, symbol: 'DOWN', score: 50, scoreDelta: -4 },
      { ...signal, symbol: 'UPUP', score: 40, scoreDelta: 5 },
    ];
    render(<RadarList signals={rows} groups={{}} portfolioSymbols={[]} watchlistSymbols={[]} solo={false} readAt="2026-12-13T22:05:00Z" readToday />);
    fireEvent.click(screen.getByRole('button', { name: 'Filter and sort' }));
    // Sort by is one choice of six, radio lines with a check as the render draws it.
    fireEvent.click(within(screen.getByRole('group', { name: 'Sort by' })).getByRole('radio', { name: 'Biggest score change' }));
    const up = rowOf('UPUP');
    const down = rowOf('DOWN');
    const first = rowOf('FRST');
    // Each one comes before the next in the list.
    expect(up.compareDocumentPosition(down) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(down.compareDocumentPosition(first) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('says first scan when there is no previous score, never "no change"', () => {
    const first = render(<WhyItScored signal={{ ...signal, scoreDelta: null }} record={null} />);
    expect(screen.getByText('Strong · first scan')).toBeTruthy();
    expect(screen.queryByText(/no change/)).toBeNull();
    first.unmount();
    render(<WhyItScored signal={{ ...signal, scoreDelta: 0 }} record={null} />);
    expect(screen.getByText('Strong · no change since the last scan')).toBeTruthy();
  });

  it('marks an example row and shows no real past-results rate beside its made-up score', () => {
    const { container } = render(<WhyItScored signal={signal} record={ready([group(100, 61)])} example />);
    expect(container.querySelector('[data-label="example"]')?.textContent).toContain("Made-up figures, not today's scan.");
    expect(container.querySelector('[data-mark="example"]')?.textContent).toBe('Example');
    expect(container.textContent).not.toMatch(/61% of|61 of 100 rose/);
    expect(screen.getByText('Past results are not shown beside example scores.')).toBeTruthy();
  });

  it('marks a sample row on the radar when it is opened', () => {
    const { container } = render(<RadarList signals={[{ ...signal, sample: true }, { ...signal, symbol: 'AMD' }]} groups={{}} portfolioSymbols={[]} watchlistSymbols={[]} solo={false} readAt="2026-12-13T22:05:00Z" readToday />);
    fireEvent.click(rowOf('NVDA'));
    expect(container.querySelector('[data-label="example"]')).toBeTruthy();
  });

  it('on Solo says the change is since the previous trading day, since Solo reads daily prices and keeps no scan', () => {
    render(<WhyItScored signal={{ ...signal, scoreDelta: 37 }} record={null} solo />);
    expect(screen.getByText('Strong · up 37 since the previous trading day')).toBeTruthy();
    expect(screen.queryByText('Last scan')).toBeNull();
    expect(screen.queryByText(/since the last scan/)).toBeNull();
  });

  it('says no change for a sample row, whose figures compare nothing', () => {
    render(<WhyItScored signal={{ ...signal, sample: true }} record={null} example />);
    expect(screen.getByText('Strong')).toBeTruthy();
    expect(screen.queryByText(/up 6/)).toBeNull();
    expect(screen.queryByText('Last scan')).toBeNull();
  });

  it('says Solo keeps no results, and reads nothing', () => {
    render(<RadarList signals={[signal]} groups={{}} portfolioSymbols={[]} watchlistSymbols={[]} solo readAt="2026-12-13T22:05:00Z" readToday />);
    fireEvent.click(rowOf('NVDA'));
    expect(screen.getByText('Solo keeps no results.')).toBeTruthy();
    expect(calls).toEqual([]);
  });

  it('says the results are past setups, not a forecast for the name', () => {
    const many = render(<WhyItScored signal={signal} record={ready([group(100, 61)])} />);
    expect(screen.getByText('Past results for setups like this, not a forecast for NVDA.')).toBeTruthy();
    many.unmount();
    render(<WhyItScored signal={signal} record={ready([group(12, 75)])} />);
    expect(screen.getByText('Past results for setups like this, not a forecast for NVDA.')).toBeTruthy();
  });

  it('lets the reader try again after a failed read', async () => {
    let fail = true;
    vi.stubGlobal('fetch', async (url: string) => {
      calls.push(url);
      if (fail) return new Response('down', { status: 503 });
      return new Response(JSON.stringify({ ok: true, provenance: 'measured', groups: [group(100, 61)], window: { from: '2026-01-02', to: '2026-12-10' } }));
    });
    render(<RadarList signals={[signal]} groups={{}} portfolioSymbols={[]} watchlistSymbols={[]} solo={false} readAt="2026-12-13T22:05:00Z" readToday />);
    fireEvent.click(rowOf('NVDA'));
    const again = await screen.findByRole('button', { name: 'Try again' });
    expect(screen.getByText('Lyra could not read the track record.')).toBeTruthy();
    fail = false;
    fireEvent.click(again);
    await screen.findByText('61 of 100 rose');
    expect(calls).toEqual(['/api/track-record', '/api/track-record']);
  });
});

describe('the day the track record is measured to', () => {
  const dated = () => words(screen.getByText(/^Signals to /).closest('li'));

  it('is on the view beside the figure, not behind a tap, for a rate and for a count', () => {
    const rate = render(<WhyItScored signal={signal} record={ready([group(6558, 61)])} />);
    expect(screen.getByText('61 of 100 rose')).toBeTruthy();
    // A row of its own: the row that opens holds none of it.
    expect(dated()).toMatch(/^Signals to 10 Dec 2026, (today|yesterday|\d+ days ago)$/);
    rate.unmount();
    render(<WhyItScored signal={signal} record={ready([group(12, 75)])} />);
    expect(screen.getByText('9 of 12 rose')).toBeTruthy();
    expect(dated()).toMatch(/^Signals to 10 Dec 2026, /);
  });

  it('shows no figure when the record has no day to it', () => {
    render(<WhyItScored signal={signal} record={{ ...ready([group(6558, 61)]), to: null } as StatusRecord} />);
    expect(screen.queryByText(/of 100 rose/)).toBeNull();
    expect(screen.queryByText(/^Signals to /)).toBeNull();
    // Nor one tap down: the row that says how it is counted is not there to open.
    expect(screen.queryByText(/61%/)).toBeNull();
    expect(screen.queryByText('How this is counted')).toBeNull();
    expect(screen.getByText('Data unavailable')).toBeTruthy();
  });

  it('is not shown where no figure is', () => {
    render(<WhyItScored signal={signal} record={ready([group(6558, 61)])} solo />);
    expect(screen.queryByText(/^Signals to /)).toBeNull();
  });
});

describe('the price feed on the source line', () => {
  const line = () => words(screen.getByRole('link', { name: 'How it works' }).closest('p'));

  it('is named for a daily score even where its close could not be dated', () => {
    render(<WhyItScored signal={{ ...signal, scoredOn: 'daily', scoredDay: null }} record={null} />);
    expect(line()).toBe('Prices from Yahoo Finance, read 9:05am, 14 Dec · How it works');
  });

  it('is not named for a row kept from the stored scan, whose feed the row does not carry', () => {
    for (const scoredOn of [undefined, 'hourly'] as const) {
      const view = render(<WhyItScored signal={{ ...signal, scoredOn, scoredDay: '2026-12-11' }} record={null} />);
      expect(line()).toBe('Scanned 9:05am, 14 Dec · How it works');
      expect(view.container.textContent).not.toMatch(/Yahoo|Stooq/);
      view.unmount();
    }
  });
});
