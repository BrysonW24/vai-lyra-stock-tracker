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
import { ChartsView } from '@/components/charts/ChartsView';
import { ChatWidget } from '@/components/chat/ChatWidget';
import { ComparisonLab } from '@/components/comparison/ComparisonLab';
import { PracticeView } from '@/components/education/PracticeView';
import { InvestigationDrawerStack } from '@/components/findings/InvestigationDrawerStack';
import { GoalNextIdea } from '@/components/goal/GoalNextIdea';
import { GoalCockpit } from '@/components/GoalCockpit';
import { HoldingSetupSlide } from '@/components/HoldingSetupSlide';
import { LiveWire } from '@/components/LiveWire';
import { MarketStoryCard } from '@/components/market-story/MarketStoryCard';
import { PortfolioView } from '@/components/portfolio/PortfolioView';
import { PrimeSetupsBoard } from '@/components/PrimeSetupsBoard';
import { RadarList } from '@/components/radar/RadarList';
import { WhyItScored } from '@/components/radar/WhyItScored';
import { ResearchQueueView } from '@/components/research/ResearchQueueView';
import { SimpleCheckNext } from '@/components/simple/SimpleCheckNext';
import { SimpleHoldings } from '@/components/simple/SimpleHoldings';
import { SimpleScores } from '@/components/simple/SimpleScores';
import { HomeFootLink } from '@/components/simple/SimpleHome';
import { SimpleSetups } from '@/components/simple/SimpleSetups';
import { SimpleSignals } from '@/components/simple/SimpleSignals';
import { SimpleWatching } from '@/components/simple/SimpleWatching';
import { SmartMoneyCard } from '@/components/SmartMoneyCard';
import { StrategyLab } from '@/components/strategy/StrategyLab';
import { ThemeDossier } from '@/components/themes/ThemeDossier';
import { ScoreFiguresPanel, SetupReadPanel } from '@/components/tickers/ScoreDetail';
import { TickerNotScanned } from '@/components/TickerNotScanned';
import { SetupScorecard } from '@/components/tickers/SetupScorecard';
import { WhyOneToWatch } from '@/components/tickers/WhyOneToWatch';
import { forgetMarkRead, MARK_URL, ScoreLabel, ScoreTag } from '@/components/track-record/ScoreLabel';
import { TradeJournal } from '@/components/trades/TradeJournal';
import { FullReadView } from '@/components/updates/FullReadView';
import { WorthALook } from '@/components/updates/OneRead';
import { WatchlistCounts } from '@/components/watchlist/WatchlistCounts';
import { HOURLY_SCREEN_LINES } from '@/lib/bar-basis';
import type { FullSection } from '@/lib/circle/full-read';
import { demoDashboardData } from '@/lib/demo-data';
import { DEMO_FINDINGS } from '@/lib/findings/demo-findings';
import { findingFromEvent } from '@/lib/findings/from-events';
import { toggleSave } from '@/lib/research-queue';
import { computeGoalProgress } from '@/lib/goal';
import { SCORE_NOT_PROVEN, SCORE_PASSED, SCORE_TAG_NOT_PROVEN, SCORE_TAG_PASSED, scoreLabel } from '@/lib/score-label';
import { STRONG_LIST_UNTESTED } from '@/lib/score-words';
import type { PassMark } from '@/lib/score-test';
import { SMART_MONEY } from '@/lib/smart-money';
import { getCapitalEvents, getNodesForTheme, getTheme, scoreThemeCompanies } from '@/lib/world-radar';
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

/** Names kept on this device, which Compare and Charts read. */
const holds = (...symbols: string[]) =>
  window.localStorage.setItem('lyra.portfolio.holdings', JSON.stringify(symbols.map((symbol) => ({ symbol, quantity: 1, averageBuyPrice: 10 }))));

/** A theme with one of its companies opened. Without a scan score its momentum is not measured. */
const THEME = 'power-grid';
const COMPANY = scoreThemeCompanies(THEME, {})[0]!.symbol;
const theme = (scores: Record<string, number>) => (
  <ThemeDossier
    theme={getTheme(THEME)!} nodes={getNodesForTheme(THEME)} events={getCapitalEvents(THEME)} investors={[]}
    companies={scoreThemeCompanies(THEME, scores).filter((company) => company.symbol === COMPANY)}
  />
);
const openCompany = () => void fireEvent.click(screen.getAllByRole('button', { expanded: false }).find((button) => button.textContent?.includes(COMPANY))!);

const FINDING = findingFromEvent({ id: 'evt-1', type: 'signal_alert', title: 'AAA setup firming', body: 'Volume confirming.', symbol: 'AAA', created_at: '2026-12-10T02:00:00Z', payload: { signal_score: 82 } });
const finding = (one: typeof FINDING, example = false) => (
  <InvestigationDrawerStack finding={one} stack={[{ type: 'finding', id: one.id }]} example={example} onPush={() => {}} onBack={() => {}} onClose={() => {}} />
);

const BACKED = SMART_MONEY[0]!;
const smartMoney = (scores: Record<string, number>) => <SmartMoneyCard items={[BACKED]} live scores={scores} />;
const openBacked = () => void fireEvent.click(screen.getByText(BACKED.catalyst));

const yours = (foot?: string[]): FullSection[] => [{ id: 'your-names', title: 'Your names', foot, rows: [{ kind: 'company', symbol: 'AAA', company: 'AAA Inc', value: '+4.0%', tone: 'up', note: foot ? 'Score 70 to 81' : 'Not in the scan' }] }];
const fullRead = (sections: FullSection[]) => <FullReadView market={[]} boardRead yours={{ kind: 'account', sections }} readAt="2026-12-13T21:04:00Z" />;

/** What the server answers for the market story, for a reader who holds AAA. */
const story = (score: number | null) => ({
  now: '2026-12-14T02:00:00Z', mode: 'supabase', held: ['AAA'], watched: [], catalysts: [], headlines: [], official: [], crossovers: [],
  previousCloseAt: '2026-12-11T21:00:00.000Z',
  snapshot: { capturedAt: '2026-12-11T21:05:00Z', source: 'live', regime: 'risk_on', sp500ChangePct: 1.2, nasdaqChangePct: 1.8, dowChangePct: 0.6, vixPrice: 14, vixChangePct: -3, oilChangePct: null, yield10yChangePct: null, goldChangePct: null },
  signals: [{ symbol: 'AAA', companyName: 'AAA Inc', score, scoreDelta: null, status: 'strong_setup', priceChange1d: 1.2, lastUpdated: '2026-12-11T21:00:00Z', dataSource: 'live' }],
});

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
  // Home says it once, in its foot, with its sources.
  'src/components/simple/SimpleHome.tsx': () => <HomeFootLink data={account} />,
  'src/components/GoalCockpit.tsx': () => (
    <GoalCockpit
      goal={computeGoalProgress({ equity: 10_000, investedBasis: 9_000, currency: 'USD', cashAvailable: 500, monthlyContribution: 200, targetAmount: 50_000, primaryGoal: null } as Parameters<typeof computeGoalProgress>[0])}
      actions={[{ id: 'add-AAA', kind: 'add_opportunity', urgency: 'opportunity', priority: 40, symbol: 'AAA', title: 'AAA has a setup open', detail: 'A name you already hold. Score 91.', href: '/tickers/AAA' }] as Parameters<typeof GoalCockpit>[0]['actions']}
    />
  ),
  // The goal card's one idea keeps its own line: it is a Strong name beside a count of how often they rose.
  'src/components/goal/GoalNextIdea.tsx': () => <GoalNextIdea idea={{ signal: SIGNALS[0]!, reasons: [], count: null, results: null }} company="AAA Inc" price="US$182.40" twoTaps={false} />,
  'src/components/radar/RadarList.tsx': () => <RadarList signals={SIGNALS} groups={{}} portfolioSymbols={[]} watchlistSymbols={[]} solo={false} readAt="2026-12-13T22:05:00Z" readToday />,
  // An opened name is its own view: the list and its line are gone, so the view carries the line itself.
  'src/components/radar/WhyItScored.tsx': () => <WhyItScored signal={SIGNALS[0]!} record={null} />,
  'src/components/tickers/WhyOneToWatch.tsx': () => <WhyOneToWatch signal={SIGNALS[0]!} mode="supabase" />,
  'src/components/tickers/ScoreDetail.tsx': () => <SetupReadPanel signal={SIGNALS[0]!} solo={false} />,
  // A stock outside the scan shows a score only when it is read once a day.
  'src/components/TickerNotScanned.tsx': () => <TickerNotScanned symbol="AAA" examples={[]} priceRead={{ valid: true, price: 5, currency: 'USD' }} daily={{ symbol: 'AAA', companyName: 'AAA Inc', score: 62, status: 'watchlist_setup', day: '2026-12-11' }} />,
  'src/components/tickers/SetupScorecard.tsx': () => <SetupScorecard signal={SIGNALS[0]!} />,
  'src/components/watchlist/WatchlistCounts.tsx': () => <WatchlistCounts rows={[watched]} />,
  // The page hands the card its line (src/lib/world/__tests__/updates-page.test.tsx).
  'src/components/updates/OneRead.tsx': () => (
    <WorthALook label={<ScoreLabel />} view={{ names: 3, up: 2, down: 1, flat: 0, middle: 0.4, strong: [{ symbol: 'AAA', company: 'Triple A', group: 'Chips', score: 91, isNew: true }], left: [], rises: [], falls: [], groups: [] }} />
  ),
  'src/components/calendar/CalendarEventDrawer.tsx': () => (
    <CalendarEventDrawer
      event={{ id: 'aaa-earnings', type: 'earnings', ticker: 'AAA', title: 'AAA earnings', date: '2026-12-30', importance: 'high' }}
      signals={[strong('AAA', { sample: false, scoredDay: '2026-12-11' })]} source="live" todayIso="2026-12-14" held={false} watched={false} onClose={() => {}}
    />
  ),
  'src/components/charts/ChartsTabs.tsx': () => <ChartsTabs portfolio={null} pageMode="supabase" defaultTab="Markets" signals={SIGNALS.map((signal) => ({ ...signal, sample: false }))} />,
  // The tab of the reader's own book: a card for each name, what makes up its score.
  'src/components/charts/ChartsView.tsx': {
    before: () => holds('AAA'),
    draw: () => <ChartsView data={{ ...account, portfolio: [holding] } as DashboardData} />,
    open: async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Your book' }));
      await screen.findByText('Holdings: what makes up each score');
    },
  },
  // Ask, with an answer that has a name's row in it.
  'src/components/chat/ChatWidget.tsx': {
    before: () => void (Element.prototype.scrollTo = () => {}),
    draw: () => <ChatWidget open onClose={() => {}} />,
    answers: { '/api/ai/status': { freeAvailable: true, authenticated: true }, '/api/ai/chat': { ok: true, text: 'The highest today:', rows: [{ symbol: 'AAA', company: 'AAA Inc', score: 91 }] } },
    open: async () => {
      const box = await screen.findByPlaceholderText('Ask a question');
      fireEvent.change(box, { target: { value: 'Which names are strongest today?' } });
      fireEvent.keyDown(box, { key: 'Enter' });
      await screen.findByText('AAA Inc');
    },
  },
  'src/components/comparison/ComparisonLab.tsx': {
    before: () => holds('AAA', 'BBB'),
    draw: () => <ComparisonLab data={{ ...demoDashboardData, signals: SIGNALS }} />,
    open: () => void screen.getAllByText('Higher score'),
  },
  'src/components/market-story/MarketStoryCard.tsx': {
    draw: () => <MarketStoryCard full />,
    answers: { '/api/market-story': story(91) },
    open: async () => void (await screen.findByText(/^AAA \(held\): score 91/)),
  },
  'src/components/SmartMoneyCard.tsx': {
    draw: () => smartMoney({ [BACKED.ticker]: 82 }),
    open: () => {
      openBacked();
      expect(document.body.textContent).toContain('Score at last scan');
    },
  },
  'src/components/findings/InvestigationDrawerStack.tsx': () => finding(FINDING),
  'src/components/themes/ThemeDossier.tsx': {
    before: () => window.history.replaceState(null, ''),
    draw: () => theme({ [COMPANY]: 72 }),
    open: openCompany,
  },
  'src/components/updates/FullReadView.tsx': () => fullRead(yours(HOURLY_SCREEN_LINES)),
  'src/components/LiveWire.tsx': {
    draw: () => (
      <LiveWire items={[{ id: 's-AAA', kind: 'signal', tone: 'pos', ticker: 'AAA', text: 'AAA moved to Strong', time: '2026-12-13T10:00:00Z', source: 'Signal engine', change: 27, status: 'improving', read: { score: 91, was: 64, basis: 'daily', status: 'strong_setup', wasStatus: 'watchlist_setup' } }]} />
    ),
    open: () => fireEvent.click(screen.getByRole('button', { name: /AAA moved to Strong/ })),
  },
  'src/components/education/PracticeView.tsx': {
    draw: () => <PracticeView solo={false} read={{ state: 'ready', charts: [], setups: [{ symbol: 'AAA', company: 'AAA Inc', signalTime: '2026-07-14T15:00:00.000Z', score: 81, before: { closes: Array.from({ length: 60 }, (_, i) => 160 - i), from: '2026-07-12T04:00:00.000Z', to: '2026-07-14T15:00:00.000Z' }, returns: { d1: 0.4, d5: -1.2, d20: 6.2 }, after: null }] }} />,
    open: () => {
      fireEvent.click(screen.getByText('What would you do?'));
      expect(document.body.textContent).toContain('AAA scored 81 on');
    },
  },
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
  'src/components/simple/SimpleSetups.tsx': 'a Home card: the short tag beside its title, and the line once in Home\'s foot',
  'src/components/simple/SimpleScores.tsx': 'a Home card: the line is once in Home\'s foot',
  'src/components/PrimeSetupsBoard.tsx': 'a Home card: the line is once in Home\'s foot',
  'src/components/simple/SimpleHoldings.tsx': 'a Home card: the line is once in Home\'s foot',
  'src/components/HoldingSetupSlide.tsx': 'opened from a Home card: the line is once in Home\'s foot',
  'src/components/simple/SimpleWatching.tsx': 'a Home card: the line is once in Home\'s foot',
  'src/components/simple/SimpleCheckNext.tsx': 'a Home card: the line is once in Home\'s foot',
  'src/components/simple/SimpleSignals.tsx': 'a Home card: the line is once in Home\'s foot',
  'src/components/watchlist/WatchTriggers.tsx': 'the watchlist\'s table: the line is once, under the counts (WatchlistCounts)',
  'src/app/tickers/[symbol]/more/page.tsx': 'draws SetupReadPanel and ScoreFiguresPanel (ScoreDetail), one open at a time, each with the label',
  'src/components/radar/UpTheList.tsx': 'a row of the Radar\'s list, under the scan card that carries the line',
  'src/components/TickerDetail.tsx': 'draws WhyOneToWatch, which carries the label',
  'src/components/watchlist/LocalWatchRules.tsx': 'draws CountLine (WatchlistCounts), which carries the label',
  'src/components/tickers/ScanDeltaPanel.tsx': 'on the stock page More view, in ScoreFiguresPanel (ScoreDetail), which carries the label',
};

/**
 * Screens that show the score and do not carry the label yet. Each is a gap, named so it cannot be forgotten;
 * a screen leaves this list by being drawn in LABELLED. Nothing may be added here to make a new screen pass.
 */
const NOT_YET: Record<string, string> = {
  'src/components/ScreenKit.tsx': 'the kit: the score chip itself; the screen that draws a row carries the label',
  'src/components/ScreenKitCards.tsx': 'the kit, as above',
  'src/components/ScreenKitForms.tsx': 'the kit, as above',
  'src/components/SignalTable.tsx': 'drawn by no screen today',
  'src/components/SignalDrawer.tsx': 'drawn by no screen today',
  'src/components/HoldingsMomentumBoard.tsx': 'drawn by no screen today',
  'src/components/WatchlistTriggerBoard.tsx': 'drawn by no screen today',
};

/**
 * A different score, or no name's score: not what the market test is about, so the label would say something untrue of it.
 * These carry no label and are not gaps.
 */
const ANOTHER_SCORE: Record<string, string> = {
  'src/components/education/GlossaryPictures.tsx': 'the glossary\'s picture of what a score is: a made-up 78, of no name',
  'src/components/calendar/CalendarView.tsx': 'the Calendar\'s count of setups with an event near: no score is shown. An opened event (CalendarEventDrawer) carries the line.',
  'src/components/smallcaps/SmallCapName.tsx': 'Small caps, a name opened: its research score. The scan is one bar of six there, with no figure.',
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

describe('Home says it once', () => {
  const cards: Record<string, () => ReactElement> = {
    'Ones to watch': () => <SimpleSetups data={account} />,
    'Scores at a glance': () => <SimpleScores data={account} />,
    'Prime setups': () => <PrimeSetupsBoard signals={[strong('AAA', { rsi: 42, macdState: 'improving', histDelta: 0.3, distanceFromLow: 4, volumeRatio: 1.6, priceVsSma200: 3 })]} />,
    'Your holdings': () => <SimpleHoldings holdings={[holding]} signals={SIGNALS} tickers={demoDashboardData.tickers} />,
    'A holding\'s setup': () => <HoldingSetupSlide signal={SIGNALS[0]!} holding={holding} />,
    'Names you watch': () => <SimpleWatching data={{ ...account, watchlist: [watched] } as DashboardData} />,
    'What to check next': () => <SimpleCheckNext signals={SIGNALS} portfolio={[]} watchlist={[]} />,
    'Recent setup changes': () => <SimpleSignals data={{ ...account, signals: [strong('AAA', { score: 91, scoreDelta: 20 }), strong('BBB', { score: 84, scoreDelta: 12 })] } as DashboardData} />,
  };
  for (const [name, draw] of Object.entries(cards)) {
    it(`${name}: no line of its own`, () => {
      verdict('too_early');
      const { container } = render(draw());
      expect(container.textContent?.length).toBeGreaterThan(10);
      expect(labels(container)).toEqual([]);
    });
  }

  it('the foot carries the line exactly once', () => {
    verdict('too_early');
    expect(labels(render(<HomeFootLink data={account} />).container).length).toBe(1);
  });

  const tags = (container: HTMLElement) => [...container.querySelectorAll<HTMLElement>('[data-score-tag]')];

  it('Ones to watch, the Strong list itself, carries the short tag beside its title', async () => {
    verdict('too_early');
    const { container } = render(<SimpleSetups data={account} />);
    const [tag] = tags(container);
    expect(tags(container).length).toBe(1);
    expect(tag?.textContent).toBe(SCORE_TAG_NOT_PROVEN);
    // Beside the title, in the title's own row.
    expect(tag?.parentElement?.querySelector('h2')?.textContent).toBe('Ones to watch');
    // Words only: the page's one link to Track Record is the foot's.
    expect(tag?.closest('a')).toBeNull();
    expect(tag?.querySelector('a')).toBeNull();
    await waitFor(() => expect(asked()).toContain(MARK_URL));
    expect(tag?.textContent).toBe(SCORE_TAG_NOT_PROVEN);
  });

  it('the tag changes by itself once the test passes, and never says buy', async () => {
    verdict('passed');
    const { container } = render(<ScoreTag />);
    await waitFor(() => expect(tags(container)[0]?.textContent).toBe(SCORE_TAG_PASSED));
    for (const words of [SCORE_TAG_NOT_PROVEN, SCORE_TAG_PASSED]) {
      expect(words).not.toMatch(/\b(buy|sell|add|trim|should|review)/i);
      expect(words.length).toBeLessThan(20);
    }
  });

  it('no other Home card carries a tag', () => {
    verdict('too_early');
    for (const [name, draw] of Object.entries(cards).filter(([name]) => name !== 'Ones to watch')) {
      const { container, unmount } = render(draw());
      expect(tags(container), name).toEqual([]);
      unmount();
    }
  });
});

describe('one line for a page, never one for each row', () => {
  it('the figures behind the score: one line, and none for a name with no score', () => {
    verdict('too_early');
    const shown = render(<ScoreFiguresPanel signal={SIGNALS[0]!} mode="supabase" />);
    expect(shown.container.textContent).toContain('/100');
    expect(labels(shown.container).length).toBe(1);
    shown.unmount();
    const none = render(<ScoreFiguresPanel signal={{ ...SIGNALS[0]!, score: null } as unknown as (typeof SIGNALS)[number]} mode="supabase" />);
    expect(none.container.textContent).not.toContain('/100');
    expect(labels(none.container)).toEqual([]);
  });

  it('the goal card: two names with a setup open, one line', () => {
    verdict('too_early');
    const action = (symbol: string) => ({ id: `add-${symbol}`, kind: 'add_opportunity', urgency: 'opportunity', priority: 40, symbol, title: `${symbol} has a setup open`, detail: 'A name you already hold.', href: `/tickers/${symbol}` });
    const { container } = render(
      <GoalCockpit
        goal={computeGoalProgress({ equity: 10_000, investedBasis: 9_000, currency: 'USD', cashAvailable: 500, monthlyContribution: 200, targetAmount: 50_000, primaryGoal: null } as Parameters<typeof computeGoalProgress>[0])}
        actions={[action('AAA'), action('BBB')] as Parameters<typeof GoalCockpit>[0]['actions']}
      />,
    );
    expect(container.textContent).toContain('BBB has a setup open');
    expect(labels(container).length).toBe(1);
  });

  it('Saved: two saved names with scores, one line', async () => {
    verdict('too_early');
    for (const symbol of ['AAA', 'BBB']) toggleSave({ symbol, kind: 'ticker', savedScore: 60, savedPrice: 100, savedAt: '2026-12-13T01:00:00Z' });
    const now = { score: 72, scoreDelta: 1, close: 110, closeAt: '2026-12-11T21:30:00Z', priceDay: '2026-12-11', priceFinal: true, status: 'watch' };
    render(<ResearchQueueView current={{ AAA: { ...now, companyName: 'Triple A' }, BBB: { ...now, companyName: 'Triple B' } }} watchlist={[]} mode="solo" />);
    await screen.findByText('Triple B');
    expect(labels(document.body).length).toBe(1);
  });

  it('Trades: two reasons kept with a score, one line', async () => {
    const reason = (tradeLogId: string) => ({ tradeLogId, reason: `Why ${tradeLogId}.`, engineScore: 64, engineStatus: 'watchlist_setup', createdAt: '2026-12-13T01:05:00Z' });
    verdict('too_early', { '/api/trades/reasons': { ok: true, account: true, owner: 'reader-1', reasons: [reason('t1'), reason('t2')] } });
    render(<TradeJournal trades={[{ id: 't1', symbol: 'AAA', created_at: '2026-12-13T01:00:00Z' }, { id: 't2', symbol: 'BBB', created_at: '2026-12-13T01:00:00Z' }]} />);
    await screen.findByText('Why t2.');
    expect(labels(document.body).length).toBe(1);
  });
});

describe('a screen with no score on show has no line', () => {
  it('the wire: said once under the list, and not at all when only headlines are on show', () => {
    verdict('too_early');
    const wire = LABELLED['src/components/LiveWire.tsx'] as Shown;
    render(wire.draw());
    expect(labels(document.body).length).toBe(1);
    cleanup();
    render(<LiveWire items={[{ id: 'n-1', kind: 'news', tone: 'neutral', ticker: 'AAA', text: 'AAA opens a plant', time: '2026-12-13T10:00:00Z', source: 'Example Wire' }]} todayIso="2026-12-14" />);
    expect(document.body.textContent).toContain('AAA opens a plant');
    expect(labels(document.body)).toEqual([]);
  });

  it('the market story: a name with no score yet', async () => {
    verdict('too_early', { '/api/market-story': story(null) });
    render(<MarketStoryCard full />);
    await screen.findByText(/^AAA \(held\): /);
    expect(labels(document.body)).toEqual([]);
  });

  it('Smart Money: an opened event of a name Lyra does not score', () => {
    verdict('too_early');
    render(smartMoney({}));
    openBacked();
    expect(document.body.textContent).toContain('Backer');
    expect(labels(document.body)).toEqual([]);
  });

  it('a finding: an example, whose score is made up, and one with no score', () => {
    verdict('too_early');
    render(finding(DEMO_FINDINGS[0]!, true));
    expect(labels(document.body)).toEqual([]);
    cleanup();
    render(finding({ ...FINDING, scores: { total: 0 } }));
    expect(document.body.textContent).toContain('NR');
    expect(labels(document.body)).toEqual([]);
  });

  it('a theme: an opened company the scan does not cover', () => {
    verdict('too_early');
    window.history.replaceState(null, '');
    render(theme({}));
    openCompany();
    expect(document.body.textContent).toContain('Not scanned yet');
    expect(labels(document.body)).toEqual([]);
  });

  it('the full read: no name in the scan', () => {
    verdict('too_early');
    render(fullRead(yours()));
    expect(document.body.textContent).toContain('Not in the scan');
    expect(labels(document.body)).toEqual([]);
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
