// @vitest-environment jsdom
/**
 * The score's one label (src/lib/score-label.ts) is on every screen that shows the score, the Strong list or a
 * rise rate. The founder's ruling, 24 December 2026: until the score passes its market test, the Strong list is
 * a reading list, not a reason to buy. A screen that shows the score without saying so reads as a proven signal.
 *
 * Every screen in LABELLED is drawn, and must show the label, with the words the test's verdict gives and a link
 * to Track Record. That is judged from what is drawn, never from a screen's source.
 *
 * INSIDE and NOT_YET are plain lists kept by hand: the screens whose label is on the screen they sit in, and the
 * screens that show the score with no label yet. Nothing here reads a file, so a new screen that shows the score
 * is not found by this test: whoever adds one draws it in LABELLED.
 */
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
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

import { CalendarEventDrawer } from '@/components/calendar/CalendarEventDrawer';
import { ChartsTabs } from '@/components/charts/ChartsTabs';
import { TopicView } from '@/components/education/EducationHub';
import { GoalCockpit } from '@/components/GoalCockpit';
import { HoldingSetupSlide } from '@/components/HoldingSetupSlide';
import { LiveWire } from '@/components/LiveWire';
import { PortfolioView } from '@/components/portfolio/PortfolioView';
import { PrimeSetupsBoard } from '@/components/PrimeSetupsBoard';
import { RadarList } from '@/components/radar/RadarList';
import { WhyItScored } from '@/components/radar/WhyItScored';
import { ResearchQueueView } from '@/components/research/ResearchQueueView';
import { SimpleCheckNext } from '@/components/simple/SimpleCheckNext';
import { SimpleHoldings } from '@/components/simple/SimpleHoldings';
import { SimpleScores } from '@/components/simple/SimpleScores';
import { SimpleSetups } from '@/components/simple/SimpleSetups';
import { SimpleSignals } from '@/components/simple/SimpleSignals';
import { SimpleWatching } from '@/components/simple/SimpleWatching';
import { StrategyLab } from '@/components/strategy/StrategyLab';
import { SetupReadPanel } from '@/components/tickers/ScoreDetail';
import { SetupScorecard } from '@/components/tickers/SetupScorecard';
import { WhyOneToWatch } from '@/components/tickers/WhyOneToWatch';
import { forgetMarkRead, MARK_URL, ScoreLabel } from '@/components/track-record/ScoreLabel';
import { TradeJournal } from '@/components/trades/TradeJournal';
import { SessionRows } from '@/components/updates/SessionRows';
import { WatchTriggers } from '@/components/watchlist/WatchTriggers';
import { WatchlistCounts } from '@/components/watchlist/WatchlistCounts';
import { demoDashboardData } from '@/lib/demo-data';
import { getModule } from '@/lib/education';
import { toggleSave } from '@/lib/research-queue';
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

/** A screen to draw. Some show the score only once opened, saved to, or answered by the server. */
interface Shown {
  draw: () => ReactElement;
  /** Done before drawing, such as saving a name on this device. */
  before?: () => void;
  /** Done after drawing, such as opening a row. */
  open?: () => unknown;
  /** What the server answers for an address the screen asks. */
  answers?: Record<string, unknown>;
}

/** Every screen that carries the label, by the file that draws the score, each as a person would meet it. */
const LABELLED: Record<string, (() => ReactElement) | Shown> = {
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
  'src/components/simple/SimpleWatching.tsx': () => <SimpleWatching data={{ ...account, watchlist: [watched] } as DashboardData} />,
  'src/components/simple/SimpleCheckNext.tsx': () => <SimpleCheckNext signals={SIGNALS} portfolio={[]} watchlist={[]} />,
  'src/components/simple/SimpleSignals.tsx': () => <SimpleSignals data={{ ...account, signals: [strong('AAA', { score: 91, scoreDelta: 20 }), strong('BBB', { score: 84, scoreDelta: 12 })] } as DashboardData} />,
  'src/components/updates/SessionRows.tsx': () => (
    <SessionRows closed={false} view={{ names: 3, up: 2, down: 1, flat: 0, middle: 0.4, strong: [{ symbol: 'AAA', company: 'Triple A', group: 'Chips', score: 91, isNew: true }], left: [], rises: [], falls: [], groups: [] }} />
  ),
  'src/components/calendar/CalendarEventDrawer.tsx': () => (
    <CalendarEventDrawer
      event={{ id: 'aaa-earnings', type: 'earnings', ticker: 'AAA', title: 'AAA earnings', date: '2026-12-30', importance: 'high' }}
      signals={[strong('AAA', { sample: false, scoredDay: '2026-12-11' })]} source="live" todayIso="2026-12-14" held={false} watched={false} onClose={() => {}}
    />
  ),
  'src/components/charts/ChartsTabs.tsx': () => <ChartsTabs portfolio={null} pageMode="supabase" defaultTab="Markets" signals={SIGNALS.map((signal) => ({ ...signal, sample: false }))} />,
  'src/components/LiveWire.tsx': {
    draw: () => (
      <LiveWire items={[{ id: 's-AAA', kind: 'signal', tone: 'pos', ticker: 'AAA', text: 'AAA moved to Strong', time: '2026-12-13T10:00:00Z', source: 'Signal engine', change: 27, status: 'improving', read: { score: 91, was: 64, basis: 'daily', status: 'strong_setup', wasStatus: 'watchlist_setup' } }]} />
    ),
    open: () => fireEvent.click(screen.getByRole('button', { name: /AAA moved to Strong/ })),
  },
  'src/components/education/EducationHub.tsx': () => <TopicView module={getModule('rsi')!} example={strong('AAA', { rsi: 70 })} />,
  'src/components/portfolio/PortfolioView.tsx': () => <PortfolioView data={{ ...account, portfolio: [holding] } as DashboardData} />,
  'src/components/research/ResearchQueueView.tsx': {
    before: () => void toggleSave({ symbol: 'AAA', kind: 'ticker', savedScore: 60, savedPrice: 100, savedAt: '2026-12-13T01:00:00Z' }),
    draw: () => <ResearchQueueView current={{ AAA: { score: 72, scoreDelta: 1, close: 110, closeAt: '2026-12-11T21:30:00Z', priceDay: '2026-12-11', priceFinal: true, companyName: 'Triple A', status: 'watch' } }} watchlist={[]} mode="solo" />,
    open: () => fireEvent.click(screen.getByText('Triple A')),
  },
  'src/components/strategy/StrategyLab.tsx': () => <StrategyLab signals={demoDashboardData.signals} />,
  'src/components/trades/TradeJournal.tsx': {
    draw: () => <TradeJournal trades={[{ id: 'trade-1', symbol: 'AAA', created_at: '2026-12-13T01:00:00Z' }]} />,
    answers: { '/api/trades/reasons': { ok: true, account: true, owner: 'reader-1', reasons: [{ tradeLogId: 'trade-1', reason: 'It set up again.', engineScore: 64, engineStatus: 'watchlist_setup', createdAt: '2026-12-13T01:05:00Z' }] } },
    open: async () => void (await screen.findByText('It set up again.')),
  },
};

/** Draw a screen with the verdict the server holds, then do what brings its score into view. */
async function show(file: string, mark: PassMark | null): Promise<HTMLElement> {
  const entry = LABELLED[file]!;
  const shown: Shown = typeof entry === 'function' ? { draw: entry } : entry;
  verdict(mark, shown.answers);
  shown.before?.();
  render(shown.draw());
  await shown.open?.();
  // A drawer is drawn outside the screen's own box, so the whole page is searched.
  return document.body;
}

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
  'src/components/SignalTable.tsx': 'drawn by no screen today',
  'src/components/SignalDrawer.tsx': 'drawn by no screen today',
  'src/components/HoldingsMomentumBoard.tsx': 'drawn by no screen today',
  'src/components/WatchlistTriggerBoard.tsx': 'drawn by no screen today',
};

/**
 * A different score: not the setup score the market test is about, so the label would say something untrue of it.
 * These carry no label and are not gaps.
 */
const ANOTHER_SCORE: Record<string, string> = {
  'src/components/smallcaps/SmallCapsList.tsx': 'Small caps: the research score of a theme, from written research, not the setup score',
};

const verdict = (mark: PassMark | null, answers: Record<string, unknown> = {}) =>
  vi.stubGlobal('fetch', vi.fn(async (url: unknown) => {
    // The verdict comes only from the light read. The whole record, which other parts of a screen may ask for, gives none.
    const body = String(url) in answers ? answers[String(url)] : String(url) === MARK_URL ? { ok: true, mark } : String(url).includes('/api/track-record') ? { ok: true, window: null, groups: [], scoreTest: null } : {};
    return { ok: true, status: 200, json: async () => body, text: async () => JSON.stringify(body) };
  }));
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
  for (const file of Object.keys(LABELLED)) {
    it(`${file}: the caution, linking to Track Record, while the test has not passed`, async () => {
      const page = await show(file, 'too_early');
      const found = labels(page);
      expect(found.length, `${file} draws no score label`).toBeGreaterThan(0);
      for (const label of found) {
        expect(label.textContent).toBe(SCORE_NOT_PROVEN);
        expect(label.querySelector('a')?.getAttribute('href')).toBe('/track-record');
      }
      await waitFor(() => expect(asked()).toContain(MARK_URL));
      expect(labels(page).every((label) => label.textContent === SCORE_NOT_PROVEN)).toBe(true);
    });

    it(`${file}: the label is never a link inside a link`, async () => {
      const page = await show(file, 'too_early');
      expect(page.querySelectorAll('a a').length).toBe(0);
      for (const label of labels(page)) expect(label.closest('a'), `${file} draws the label inside a link`).toBeNull();
    });

    it(`${file}: changes by itself once the test passes`, async () => {
      const page = await show(file, 'passed');
      await waitFor(() => expect(labels(page).map((label) => label.textContent)).toContain(SCORE_PASSED));
      expect(labels(page).every((label) => label.textContent === SCORE_PASSED)).toBe(true);
    });
  }
});

describe('What to check next on Home', () => {
  const loss = (symbol: string) => ({ symbol, unrealisedPnl: -900, marketValue: 2100, riskState: 'elevated' });
  const strongName = [{ symbol: 'ZZZ', companyName: 'Zed', score: 91, status: 'strong_setup' as const }];
  const card = (losses: string[]) => {
    verdict('too_early');
    return render(<SimpleCheckNext signals={strongName} portfolio={losses.map(loss)} watchlist={[]} />).container;
  };

  it('has no line when the rows are all the reader\'s own losses and the strong name is off the card', () => {
    const page = card(['AAA', 'BBB', 'CCC']);
    expect(page.textContent).toContain('Against cost');
    expect(page.textContent).not.toContain('ZZZ');
    expect(labels(page)).toEqual([]);
  });

  it('has the line when a strong name is on the card with a loss', () => {
    const page = card(['AAA']);
    expect(page.textContent).toContain('ZZZ');
    expect(labels(page).length).toBe(1);
  });
});

describe('the lists of screens', () => {
  it('no screen is on two lists', () => {
    const all = [...Object.keys(LABELLED), ...Object.keys(INSIDE), ...Object.keys(NOT_YET), ...Object.keys(ANOTHER_SCORE)];
    expect(new Set(all).size).toBe(all.length);
  });

  it('every gap and every inside screen says why', () => {
    for (const why of [...Object.values(INSIDE), ...Object.values(NOT_YET), ...Object.values(ANOTHER_SCORE)]) expect(why.length).toBeGreaterThan(10);
  });
});
