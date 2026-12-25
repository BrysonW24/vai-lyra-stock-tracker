// @vitest-environment jsdom
/**
 * The score's one label (src/lib/score-label.ts) is on every screen that shows the score, the Strong list or a
 * rise rate. The founder's ruling, 24 December 2026: until the score passes its market test, the Strong list is
 * a reading list, not a reason to buy. A screen that shows the score without saying so reads as a proven signal.
 *
 * Two halves:
 * - Every screen in LABELLED is drawn, and must show the label, with the words the test's verdict gives and a
 *   link to Track Record. That is judged from what is drawn, not from the screen's source.
 * - Every file under src/components and src/app that draws the score must be in LABELLED, sit inside a labelled
 *   screen (INSIDE), or be named in NOT_YET with why. A new screen that shows the score fails here until it is
 *   drawn in the first half. The files are found by how the score reaches a screen; that only finds them.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { cleanup, render, waitFor } from '@testing-library/react';
import type { ReactElement } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { installMemoryStorage } from '../../../../tests/setup/memory-storage';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: () => {}, refresh: () => {}, replace: () => {} }),
  usePathname: () => '/',
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock('@/components/TickerLogo', () => ({ TickerLogo: () => null }));
vi.mock('@/components/TradingViewChart', async (original) => ({ ...(await original<typeof import('@/components/TradingViewChart')>()), TradingViewChart: () => null }));
vi.mock('@/components/HoldingIntelSlide', () => ({ HoldingIntelSlide: () => null }));

import { GoalCockpit } from '@/components/GoalCockpit';
import { HoldingSetupSlide } from '@/components/HoldingSetupSlide';
import { PrimeSetupsBoard } from '@/components/PrimeSetupsBoard';
import { RadarList } from '@/components/radar/RadarList';
import { WhyItScored } from '@/components/radar/WhyItScored';
import { SimpleHoldings } from '@/components/simple/SimpleHoldings';
import { SimpleScores } from '@/components/simple/SimpleScores';
import { SimpleSetups } from '@/components/simple/SimpleSetups';
import { SetupReadPanel } from '@/components/tickers/ScoreDetail';
import { SetupScorecard } from '@/components/tickers/SetupScorecard';
import { WhyOneToWatch } from '@/components/tickers/WhyOneToWatch';
import { forgetMarkRead, MARK_URL, ScoreLabel } from '@/components/track-record/ScoreLabel';
import { WatchTriggers } from '@/components/watchlist/WatchTriggers';
import { WatchlistCounts } from '@/components/watchlist/WatchlistCounts';
import { demoDashboardData } from '@/lib/demo-data';
import { computeGoalProgress } from '@/lib/goal';
import { SCORE_NOT_PROVEN, SCORE_PASSED, scoreLabel } from '@/lib/score-label';
import { STRONG_LIST_UNTESTED } from '@/lib/score-words';
import type { PassMark } from '@/lib/score-test';
import type { DashboardData, PortfolioHolding, SignalRow, WatchlistRow } from '@/types/scanner';

const base = demoDashboardData.signals[0]!;
const strong = (symbol: string, extra: Partial<SignalRow> = {}): SignalRow => ({
  ...base, symbol, companyName: `${symbol} Inc`, score: 91, status: 'strong_setup', sample: false, close: 182.4, priceChange1d: 1.2,
  priceFinal: true, priceDay: '2026-12-11', scoredDay: '2026-12-11', scoredOn: 'daily', volumeRatio: 2, distanceFromLow: 30, priceVsSma50: -4, ...extra,
});
const SIGNALS = [strong('AAA'), strong('BBB', { score: 84 }), strong('CCC', { score: 62, status: 'watchlist_setup' })];
const account: DashboardData = { ...demoDashboardData, mode: 'supabase', generatedFrom: 'supabase', signals: SIGNALS, watchlist: [], portfolio: [] } as DashboardData;
const holding: PortfolioHolding = { ...demoDashboardData.portfolio[0]!, symbol: 'AAA' };
const watched = {
  symbol: 'AAA', companyName: 'AAA Inc', currentPrice: 120, targetBuyZone: null, targetSignalScore: 75, signalScore: 91, scoreDelta: 2,
  triggerState: 'triggered', signalStatus: 'strong_setup', scanned: true,
} as unknown as WatchlistRow;

/** Every screen that carries the label, by the file that draws the score, each as a person would meet it. */
const LABELLED: Record<string, () => ReactElement> = {
  'src/components/simple/SimpleSetups.tsx': () => <SimpleSetups data={account} />,
  'src/components/simple/SimpleScores.tsx': () => <SimpleScores data={account} />,
  'src/components/PrimeSetupsBoard.tsx': () => <PrimeSetupsBoard signals={[strong('AAA', { rsi: 42, macdState: 'improving', histDelta: 0.3, distanceFromLow: 4, volumeRatio: 1.6, priceVsSma200: 3 })]} />,
  'src/components/simple/SimpleHoldings.tsx': () => <SimpleHoldings holdings={[holding]} signals={SIGNALS} tickers={demoDashboardData.tickers} />,
  'src/components/HoldingSetupSlide.tsx': () => <HoldingSetupSlide signal={SIGNALS[0]!} holding={holding} />,
  'src/components/GoalCockpit.tsx': () => (
    <GoalCockpit
      goal={computeGoalProgress({ equity: 10_000, investedBasis: 9_000, currency: 'USD', cashAvailable: 500, monthlyContribution: 200, targetAmount: 50_000, primaryGoal: null } as Parameters<typeof computeGoalProgress>[0])}
      actions={[{ id: 'add-AAA', kind: 'add_opportunity', urgency: 'opportunity', priority: 40, symbol: 'AAA', title: 'AAA has a setup open', detail: 'A name you already hold. Score 91.', href: '/tickers/AAA' }] as Parameters<typeof GoalCockpit>[0]['actions']}
    />
  ),
  'src/components/radar/RadarList.tsx': () => <RadarList signals={SIGNALS} groups={{}} portfolioSymbols={[]} watchlistSymbols={[]} solo={false} readAt="2026-12-13T22:05:00Z" readToday />,
  'src/components/radar/WhyItScored.tsx': () => <WhyItScored signal={SIGNALS[0]!} record={null} />,
  'src/components/tickers/WhyOneToWatch.tsx': () => <WhyOneToWatch signal={SIGNALS[0]!} mode="supabase" />,
  'src/components/tickers/ScoreDetail.tsx': () => <SetupReadPanel signal={SIGNALS[0]!} solo={false} />,
  'src/components/tickers/SetupScorecard.tsx': () => <SetupScorecard signal={SIGNALS[0]!} />,
  'src/components/watchlist/WatchTriggers.tsx': () => <WatchTriggers rows={[watched]} signals={SIGNALS} soloMode={false} />,
  'src/components/watchlist/WatchlistCounts.tsx': () => <WatchlistCounts rows={[watched]} />,
};

/** Labelled screens where the score arrives as a sentence made elsewhere, so the search below does not find them. */
const SCORE_IN_WORDS = new Set(['src/components/GoalCockpit.tsx']);

/** Drawn only inside a labelled screen, which is where its label is. */
const INSIDE: Record<string, string> = {
  'src/app/tickers/[symbol]/more/page.tsx': 'draws SetupReadPanel (ScoreDetail), which carries the label',
  'src/components/TickerDetail.tsx': 'draws WhyOneToWatch, which carries the label',
  'src/components/simple/SimpleHome.tsx': 'draws SimpleSetups, which carries the label',
  'src/components/watchlist/LocalWatchRules.tsx': 'draws CountLine (WatchlistCounts), which carries the label',
  'src/components/tickers/ScanDeltaPanel.tsx': 'on the stock page More view, under SetupReadPanel',
};

/**
 * Screens that show the score and do not carry the label yet. Each is a gap, named so it cannot be forgotten;
 * a screen leaves this list by being drawn in LABELLED. Nothing may be added here to make a new screen pass.
 */
const NOT_YET: Record<string, string> = {
  'src/components/ScreenKit.tsx': 'the kit: the score chip itself; the screen that draws a row carries the label',
  'src/components/ScreenKitCards.tsx': 'the kit, as above',
  'src/components/ScreenKitForms.tsx': 'the kit, as above',
  'src/components/chat/ChatWidget.tsx': 'Ask: the cards under an answer. With Lyra-open-app.',
  'src/components/simple/SimpleWatching.tsx': 'Home, Watching: a score chip on each row',
  'src/components/simple/SimpleCheckNext.tsx': 'Home, Check next: a score chip on a row',
  'src/components/simple/SimpleSignals.tsx': 'Home, signals: a score chip on each row',
  'src/components/updates/SessionRows.tsx': 'Updates: a score chip on each row',
  'src/components/calendar/CalendarEventDrawer.tsx': 'Calendar: "Score at last scan"',
  'src/components/charts/ChartsTabs.tsx': 'Charts: names counted by status',
  'src/components/LiveWire.tsx': 'Wire: a status row',
  'src/components/education/EducationHub.tsx': 'Learn: an example row with its score',
  'src/components/portfolio/PortfolioView.tsx': 'Portfolio: a status badge and a sort by score',
  'src/components/research/ResearchQueueView.tsx': 'Saved: the score when saved and now',
  'src/components/smallcaps/SmallCapsList.tsx': 'Small caps: a score chip on each row',
  'src/components/strategy/StrategyLab.tsx': 'Strategy lab: a status badge and a score',
  'src/components/trades/TradeJournal.tsx': 'Trades: the score when a trade was written down',
  'src/components/SignalTable.tsx': 'drawn by no screen today',
  'src/components/SignalDrawer.tsx': 'drawn by no screen today',
  'src/components/HoldingsMomentumBoard.tsx': 'drawn by no screen today',
  'src/components/WatchlistTriggerBoard.tsx': 'drawn by no screen today',
};

/** How the score reaches a screen: the kit's score chip and row, the shared words, a status badge, the field itself. */
const DRAWS_SCORE = /scoreText\(|scorePhrase\(|STATUS_WORD\[|SCORE_TAG\[|<StatusBadge|<ScoreChip|signal\.score\b|\.signalScore\b|strongCount\(|onesToWatch\(|\bscore=\{/;
/** Not the setup score: a theme's, a model's or a made-up one, and pages that are not the app. */
const OTHER_SCORE = [/\/models\/lab\//, /\/themes\//, /\/emerging-winner\//, /\/landing\//, /\/visual-library\//, /VisualShowcase/, /\/activation\//, /\/comparison\//, /\/app\/api\//, /\/app\/smart-money\//, /\/app\/saved\//, /\/app\/plan\//, /\/smallcaps\/SmallCapName/, /\/charts\/ChartsView/, /StatusBadge\.tsx$/];

const ROOT = process.cwd();
function screens(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return name === '__tests__' ? [] : screens(path);
    return /\.tsx$/.test(name) && !/\.test\./.test(name) ? [path] : [];
  });
}
const drawing = [...screens(join(ROOT, 'src/components')), ...screens(join(ROOT, 'src/app'))]
  .filter((path) => !OTHER_SCORE.some((other) => other.test(path)) && DRAWS_SCORE.test(readFileSync(path, 'utf8')))
  .map((path) => relative(ROOT, path));

const verdict = (mark: PassMark | null) =>
  vi.stubGlobal('fetch', vi.fn(async (url: unknown) => ({
    ok: true,
    // The verdict comes only from the light read. The whole record, which other parts of a screen may ask for, gives none.
    json: async () => (String(url) === MARK_URL ? { ok: true, mark } : String(url).includes('/api/track-record') ? { ok: true, window: null, groups: [], scoreTest: null } : {}),
  })));
const asked = () => vi.mocked(fetch).mock.calls.map(([url]) => String(url));
const labels = (container: HTMLElement) => [...container.querySelectorAll<HTMLElement>('[data-score-label]')];

beforeEach(() => {
  installMemoryStorage();
  forgetMarkRead();
  vi.useFakeTimers({ now: new Date('2026-12-14T02:00:00Z'), toFake: ['Date'] });
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('the one label', () => {
  it('says the same caution while the test is too early, not passed or unread, and only a pass changes it', () => {
    expect(scoreLabel('too_early')).toEqual({ words: SCORE_NOT_PROVEN, passed: false });
    expect(scoreLabel('not_passed')).toEqual({ words: SCORE_NOT_PROVEN, passed: false });
    expect(scoreLabel(null)).toEqual({ words: SCORE_NOT_PROVEN, passed: false });
    expect(scoreLabel(undefined)).toEqual({ words: SCORE_NOT_PROVEN, passed: false });
    expect(scoreLabel('passed')).toEqual({ words: SCORE_PASSED, passed: true });
  });

  it('fits its box at 320 wide: two lines at most', () => {
    // 288 of the 320 are left inside a card; 12px words run about 6.5px a letter; the 44px box holds two 16px lines.
    for (const words of [SCORE_NOT_PROVEN, SCORE_PASSED]) expect(words.length * 6.5).toBeLessThan(2 * 288);
  });

  it('never says buy, sell, add, trim, should or review, as the alert card never does', () => {
    for (const words of [SCORE_NOT_PROVEN, SCORE_PASSED]) expect(words).not.toMatch(/\b(buy|sell|add|trim|should|review)/i);
  });

  it('says the caution in the words the messages use', () => {
    expect(SCORE_NOT_PROVEN).toBe(STRONG_LIST_UNTESTED);
    expect(SCORE_NOT_PROVEN).toMatch(/reading list/i);
  });

  it('is drawn at once as the caution, on one line, and keeps it when the verdict cannot be read', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => Promise.reject(new Error('offline'))));
    const { container } = render(<ScoreLabel />);
    const [label] = labels(container);
    expect(label?.textContent).toBe(SCORE_NOT_PROVEN);
    expect(label?.querySelector('a')?.getAttribute('href')).toBe('/track-record');
    // A fixed box, not a least height: two lines of words cannot make it taller.
    expect(label?.className).toMatch(/(^| )h-11( |$)/);
    await waitFor(() => expect(fetch).toHaveBeenCalled());
    expect(labels(container)[0]?.textContent).toBe(SCORE_NOT_PROVEN);
  });

  it('asks for the verdict alone, once for a page, and never for the whole record', async () => {
    verdict('too_early');
    render(<><ScoreLabel /><ScoreLabel /><ScoreLabel /></>);
    await waitFor(() => expect(asked()).toContain(MARK_URL));
    expect(asked()).toEqual([MARK_URL]);
  });

  it('is named for a screen reader with one full stop between the words and where it opens', () => {
    for (const mark of ['too_early', 'passed'] as const) {
      const { container, unmount } = render(<ScoreLabel mark={mark} />);
      const name = container.querySelector('[data-score-label] a')?.getAttribute('aria-label') ?? '';
      expect(name).toMatch(/[^.]\. Open Track Record$/);
      expect(name).not.toContain('..');
      unmount();
    }
  });

  it('is the same box in every state, so nothing under it moves', async () => {
    verdict('passed');
    const { container } = render(<ScoreLabel />);
    const before = labels(container)[0]!.className;
    await waitFor(() => expect(labels(container)[0]?.textContent).toBe(SCORE_PASSED));
    expect(labels(container)[0]!.className).toBe(before);
  });
});

describe('every screen that shows the score carries the label', () => {
  for (const [file, draw] of Object.entries(LABELLED)) {
    it(`${file}: the caution, linking to Track Record, while the test has not passed`, async () => {
      verdict('too_early');
      const { container } = render(draw());
      const found = labels(container);
      expect(found.length, `${file} draws no score label`).toBeGreaterThan(0);
      for (const label of found) {
        expect(label.textContent).toBe(SCORE_NOT_PROVEN);
        expect(label.querySelector('a')?.getAttribute('href')).toBe('/track-record');
      }
      await waitFor(() => expect(asked()).toContain(MARK_URL));
      expect(labels(container).every((label) => label.textContent === SCORE_NOT_PROVEN)).toBe(true);
    });

    it(`${file}: the label is never a link inside a link`, () => {
      verdict('too_early');
      const { container } = render(draw());
      expect(container.querySelectorAll('a a').length).toBe(0);
      for (const label of labels(container)) expect(label.closest('a'), `${file} draws the label inside a link`).toBeNull();
    });

    it(`${file}: changes by itself once the test passes`, async () => {
      verdict('passed');
      const { container } = render(draw());
      await waitFor(() => expect(labels(container).map((label) => label.textContent)).toContain(SCORE_PASSED));
      expect(labels(container).every((label) => label.textContent === SCORE_PASSED)).toBe(true);
    });
  }
});

describe('no screen shows the score unlisted', () => {
  it('finds the screens that draw the score', () => {
    expect(drawing.length).toBeGreaterThan(20);
    for (const file of Object.keys(LABELLED).filter((name) => !SCORE_IN_WORDS.has(name))) expect(drawing, `${file} no longer draws the score: take it off the list`).toContain(file);
  });

  it('every one is labelled, inside a labelled screen, or named as a gap', () => {
    const known = new Set([...Object.keys(LABELLED), ...Object.keys(INSIDE), ...Object.keys(NOT_YET)]);
    expect(drawing.filter((file) => !known.has(file)), 'a screen shows the score with no label: draw it in LABELLED').toEqual([]);
  });

  it('a gap or an inside screen that no longer draws the score comes off its list', () => {
    const stale = [...Object.keys(INSIDE), ...Object.keys(NOT_YET)].filter((file) => !drawing.includes(file));
    expect(stale).toEqual([]);
  });

  it('no file is on two lists', () => {
    const all = [...Object.keys(LABELLED), ...Object.keys(INSIDE), ...Object.keys(NOT_YET)];
    expect(new Set(all).size).toBe(all.length);
  });
});
