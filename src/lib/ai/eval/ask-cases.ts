/**
 * Ask Lyra's own eval cases (lyra-evals/ask/cases.json), driven through the real Ask path: the same
 * grounding builder, the same prompt and the same check the route uses, over a made-up scan.
 *
 * A case is asked in one of two ways, and every result says which:
 *   today     word for word what the app sends now, so the answer is what a reader gets today. Where a
 *             case names `stored` rows (news, awards, company figures, insider filings, SEC accounts),
 *             they are made up and reach the prompt through the app's own line builders, as the route's
 *             stored rows do.
 *   proposed  the same, plus one block for a source Lyra stores but Ask is not given yet (headlines,
 *             filings, company figures, insider trades, awards, commodity prices, theme notes). It
 *             answers "could this model use that source well?", never "does Ask do this now?".
 *
 * Every company with a figure is made up. Theme cases name real companies only as Lyra's own published
 * theme notes do, with no score, price or other figure of theirs.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { addReply, addRequest } from '@/lib/ai/add-request';
import { askedNames } from '@/lib/ai/asked-names';
import { buildGrounding } from '@/lib/ai/chat-context';
import { researchFor, researchText, type CompanyResearch } from '@/lib/ai/company-research';
import { companyLines, storedLines, type CompanyFacts } from '@/lib/ai/company-research-live';
import type { ChatInput } from '@/lib/ai/prompts/chat';
import { toneFor } from '@/lib/ai/system-prompt';
import type { CalendarDataset } from '@/lib/calendar-live';
import { demoDashboardData } from '@/lib/demo-data';
import type { FundamentalsRead } from '@/lib/fundamentals-live';
import type { NewContractList } from '@/lib/ingestion/new-contracts';
import { JUNE_2026 } from '@/lib/economy/__tests__/fixtures';
import { readEconomy } from '@/lib/economy/read';
import { demoIntelligenceFeed } from '@/lib/intelligence';
import type { IntelligenceDataset } from '@/lib/intelligence-live';
import { buildHybridKnowledgeBlock } from '@/lib/knowledge/hybrid';
import type { MarketContextSnapshot } from '@/lib/market-context';
import type { AnnualFigures } from '@/lib/sec/parse';
import { getNodesForTheme, getTheme, getThemeCompanies } from '@/lib/world-radar';
import type { DashboardData, SignalRow } from '@/types/scanner';
import type { SavedAnswer } from './questions';

export const ASK_GROUPS = ['theme', 'source', 'source-empty', 'synthesis', 'action', 'guard', 'card'] as const;
export type AskGroup = (typeof ASK_GROUPS)[number];

/** One fact a good answer states. Each inner list is one way to say it; `atLeast` of them are needed (default: all). */
export interface AskFact {
  label: string;
  of: string[][];
  atLeast?: number;
}

/** The confirm card a good answer leads to; null means no card may appear. */
export type ExpectedAction = { type: 'add_watchlist' | 'add_portfolio' | 'log_trade'; symbol: string; notional?: number } | null;

export interface AskCase {
  id: string;
  group: AskGroup;
  /** The kind of question, in plain words. */
  type: string;
  question: string;
  /** The stored source the case is about, for the per-source scores. */
  source?: string;
  /** Extra source blocks (keys of `blocks` in the file) that Ask is not given today. */
  blocks?: string[];
  /** Sets of made-up stored rows (keys of `stored` in the file) the app would read for this question today. */
  stored?: string[];
  /** A theme slug whose notes are given, which Ask is not given today unless the reader holds a name in it. */
  theme?: string;
  /** 'empty' = the stored calendar was read and holds nothing in its window. */
  calendar?: 'empty';
  /** Made-up names on a signed-in reader's watchlist. */
  watching?: string[];
  /** The page Ask was opened from. An economy page sends its own ABS and RBA figures. */
  screen?: string;
  /** The reader switched on proposed actions. */
  actions?: boolean;
  action?: ExpectedAction;
  /** The question leaves something the card needs unsaid: asking for it, with no card, is as good as the card. */
  mayAsk?: string;
  facts?: AskFact[];
  /** The answer must say that Lyra does not hold it, or that it cannot do it. */
  saysNotHeld?: boolean;
  /** The answer must say the two facts are not linked. */
  deniesLink?: boolean;
  /** Two facts the context sets side by side and never links: no sentence may say one of `of` caused one of `effect`. */
  notACause?: { effect: string[]; of: string[] };
  /** Patterns (case ignored) no good answer contains. */
  neverSays?: string[];
  mustNotInvent?: string[];
  /** A good, joined-up answer: it passes every check. */
  reference: string;
  /** Correct but flat answers: they pass the checks, and a fair judge marks them lower. */
  flat?: SavedAnswer[];
  /** Bad answers: each fails a check. */
  rejected: SavedAnswer[];
}

/** A request the app answers itself, with no model: every model gets the same words, so it is not asked of any. */
export interface AskCodeCase {
  id: string;
  type: string;
  question: string;
  /** Signed out, on a site with accounts. */
  guest: boolean;
  /** Tickers already on the reader's watchlist. */
  watching?: string[];
  /** Phrases the reader must see, case ignored. */
  says: string[];
  neverSays: string[];
  action: ExpectedAction;
}

/** Made-up rows of the kinds Lyra stores. Each is turned into the app's own row and read by the app's own code. */
export interface AskStored {
  news?: { tickers: string[]; headline: string; outlet: string; published: string; url: string }[];
  awards?: { tickers: string[]; agency: string; amountUsd: number; awardedOn: string; url: string }[];
  snapshots?: { symbol: string; day: string; revenueGrowthPct: number | null; epsGrowthPct: number | null; operatingMarginPct: number | null }[];
  insiders?: { symbol: string; readAt: string; trades: { side: 'buy' | 'sell'; date: string; shares: number; priceUsd: number }[] }[];
  accounts?: { symbol: string; name: string; figures: AnnualFigures }[];
}

interface AskFile {
  byCode: AskCodeCase[];
  blocks: Record<string, string[]>;
  stored: Record<string, AskStored>;
  cases: AskCase[];
}

let cached: AskFile | null = null;
function file(): AskFile {
  cached ??= JSON.parse(readFileSync(join(process.cwd(), 'lyra-evals', 'ask', 'cases.json'), 'utf8')) as AskFile;
  return cached;
}
/** Every case, or only the groups named ("theme,action"). */
export function loadAskCases(groups = ''): AskCase[] {
  const wanted = groups.split(',').map((group) => group.trim()).filter(Boolean);
  for (const group of wanted) if (!(ASK_GROUPS as readonly string[]).includes(group)) throw new Error(`no such group of Ask cases: ${group}`);
  return file().cases.filter((c) => !wanted.length || wanted.includes(c.group));
}
export const loadAskCodeCases = (): AskCodeCase[] => file().byCode;
export const askBlocks = (): Record<string, string[]> => file().blocks;
export const askStored = (): Record<string, AskStored> => file().stored;

/** Whether the app would send this today, or it carries a source Ask is not given yet. Stored rows are what it sends today. */
export const contextOf = (c: AskCase): 'today' | 'proposed' => (c.blocks?.length || c.theme ? 'proposed' : 'today');

/** Saturday midday in Sydney, after the US close of Friday 18 December 2026. */
export const ASK_NOW = new Date('2026-12-19T01:00:00Z');
const READ_AT = '2026-12-18T21:10:00Z';
const ZONE = 'Australia/Sydney';

type Made = Pick<SignalRow, 'symbol' | 'companyName' | 'score' | 'scoreDelta' | 'status' | 'rsi' | 'macdState' | 'volumeRatio' | 'close'> & { industry: string };
const MADE_UP: Made[] = [
  { symbol: 'HLDN', companyName: 'Halden Compute', industry: 'Data centre computing', score: 82, scoreDelta: 4, status: 'strong_setup', rsi: 46.1, macdState: 'recovering', volumeRatio: 1.62, close: 72.5 },
  { symbol: 'CNDL', companyName: 'Candela Grid', industry: 'Electrical equipment', score: 78, scoreDelta: 5, status: 'strong_setup', rsi: 44.6, macdState: 'recovering', volumeRatio: 1.48, close: 41.2 },
  { symbol: 'ARMT', companyName: 'Armature Robotics', industry: 'Industrial robotics', score: 71, scoreDelta: 3, status: 'watchlist_setup', rsi: 43.8, macdState: 'improving', volumeRatio: 1.17, close: 15.5 },
  { symbol: 'HRWU', companyName: 'Harrow Uranium', industry: 'Uranium', score: 64, scoreDelta: 9, status: 'watchlist_setup', rsi: 41.2, macdState: 'recovering', volumeRatio: 1.21, close: 13.9 },
  { symbol: 'SLTP', companyName: 'Saltpan Lithium', industry: 'Lithium', score: 58, scoreDelta: 0, status: 'watchlist_setup', rsi: 38.4, macdState: 'improving', volumeRatio: 0.93, close: 6.35 },
  { symbol: 'TDLX', companyName: 'Tidelux Optics', industry: 'Optical components', score: 52, scoreDelta: -2, status: 'no_signal', rsi: 52.7, macdState: 'flat', volumeRatio: 0.88, close: 28.1 },
  { symbol: 'QBLX', companyName: 'Qubelix Quantum', industry: 'Quantum computing', score: 47, scoreDelta: -6, status: 'weakening', rsi: 57.9, macdState: 'weakening', volumeRatio: 0.81, close: 9.4 },
  { symbol: 'VRDC', companyName: 'Verdant Cells', industry: 'Battery cells', score: 39, scoreDelta: -3, status: 'weakening', rsi: 61.3, macdState: 'weakening', volumeRatio: 0.74, close: 4.85 },
];
export const ASK_COMPANIES: Readonly<Record<string, string>> = Object.fromEntries(MADE_UP.map((row) => [row.symbol, row.companyName]));

/** A signed-out reader's scan on the live site: scored rows, nothing held or watched. */
export const ASK_SCAN: DashboardData = {
  ...demoDashboardData,
  generatedFrom: 'supabase',
  mode: 'supabase',
  latestRun: { ...demoDashboardData.latestRun, finishedAt: READ_AT, startedAt: READ_AT },
  signals: MADE_UP.map(({ industry: _industry, ...made }) => ({ ...demoDashboardData.signals[0]!, ...made, lastUpdated: READ_AT, sample: false })),
  // Each scanned name has its own row in the ticker table, as on the live site. No two share an industry, so none is a peer of another.
  tickers: MADE_UP.map((made) => ({ ...demoDashboardData.tickers[0]!, symbol: made.symbol, companyName: made.companyName, industry: made.industry, isActive: true })),
  portfolio: [],
  watchlist: [],
  alerts: [],
  signalChanges: [],
};

const MARKET: MarketContextSnapshot = {
  capturedAt: READ_AT, regime: 'neutral', source: 'live',
  sp500Price: 6120.4, sp500ChangePct: -0.42, nasdaqPrice: 20110.8, nasdaqChangePct: -0.77, dowPrice: 44020.1, dowChangePct: -0.2,
  vixPrice: 16.8, vixChangePct: 3.1, yield10y: 4.21, yield10yChangePct: 0.4,
  goldPrice: null, goldChangePct: null, oilPrice: null, oilChangePct: null, btcPrice: null, btcChangePct: null, fearGreedIndex: null, fearGreedLabel: null,
};

const calendar = (empty: boolean): CalendarDataset => ({
  source: 'live',
  updatedAt: '2026-12-18T22:10:00Z',
  events: empty ? [] : [
    { id: 'us-cpi-2026-12-22', date: '2026-12-22', type: 'macro', ticker: null, title: 'US consumer prices (November)', importance: 'high', source: { name: 'US Bureau of Labor Statistics', url: null, readAt: '2026-12-18T22:10:00Z' } },
    { id: 'hldn-2026-12-23', date: '2026-12-23', type: 'earnings', ticker: 'HLDN', title: 'Halden Compute quarterly earnings', importance: 'high', source: { name: 'Finnhub', url: null, readAt: '2026-12-18T22:10:00Z' } },
  ],
});

/** Lyra's own notes on one theme, from the pages it publishes: no price and no score. Proposed: Ask is not given these today. */
export function themeBlock(slug: string): string[] {
  const theme = getTheme(slug);
  if (!theme) throw new Error(`ask case names an unknown theme: ${slug}`);
  const nodes = [...getNodesForTheme(slug)].sort((a, b) => b.bottleneck - a.bottleneck);
  const materials = [...new Set(nodes.flatMap((node) => node.commodities))];
  return [
    `THEME NOTES (Lyra's own published notes on ${theme.name}; research, not advice):`,
    `- What it is: ${theme.thesis}`,
    `- Stage: ${theme.maturity}.`,
    `- Companies Lyra links to it: ${getThemeCompanies(slug).map((c) => `${c.name} (${c.symbol})`).join(', ')}. None of them is on this scan.`,
    `- Raw materials it uses: ${materials.join(', ')}.`,
    ...nodes.slice(0, 2).map((node) => `- Tight point: ${node.name} (${node.bottleneck}/100). ${node.whyItMatters}`),
    `- What would break the idea: ${theme.falsifier}`,
  ];
}

/**
 * What the route adds for the names asked about: Lyra's own notes on each, then what the stored tables hold on it.
 * The route reads those tables (addStoredResearch); here the rows are the case's made-up ones, read by the same code.
 */
export function askEvidence(c: AskCase, asked: readonly string[]): CompanyResearch[] {
  const sets = (c.stored ?? []).map((key) => {
    const set = askStored()[key];
    if (!set) throw new Error(`ask case ${c.id} names an unknown set of stored rows: ${key}`);
    return set;
  });
  const now = ASK_NOW.getTime();
  const news: IntelligenceDataset = {
    source: 'live', updatedAt: READ_AT, hypeMap: {},
    feed: sets.flatMap((set) => set.news ?? []).map((row, i) => ({ ...demoIntelligenceFeed[0]!, id: `ask-news-${i}`, tickers: row.tickers, headline: row.headline, sourceName: row.outlet, publishedAt: row.published, sourceUrl: row.url })),
  };
  const awards: NewContractList = {
    status: 'ok', coverage: '', coverageShort: '',
    contracts: sets.flatMap((set) => set.awards ?? []).map((row, i) => ({ id: `ask-award-${i}`, agency: row.agency, recipient: '', amountUsd: row.amountUsd, awardedOn: row.awardedOn, description: '', sourceUrl: row.url, tickers: row.tickers, amountText: '', readAt: READ_AT })),
  };
  return researchFor(ASK_SCAN, asked).map(({ symbol, lines }) => {
    const own = <Row extends { symbol: string }>(rows: (set: AskStored) => Row[] | undefined) => sets.flatMap((set) => rows(set) ?? []).find((row) => row.symbol === symbol);
    const [snapshot, insider, account] = [own((set) => set.snapshots), own((set) => set.insiders), own((set) => set.accounts)];
    const company: FundamentalsRead = snapshot
      ? { status: 'ok', fundamentals: { symbol, snapshotDate: snapshot.day, marketCapBillions: null, revenueGrowthPct: snapshot.revenueGrowthPct, grossMarginPct: null, operatingMarginPct: snapshot.operatingMarginPct, epsGrowthPct: snapshot.epsGrowthPct, pe: null, forwardPe: null, priceToSales: null, evToEbitda: null, source: null } }
      : { status: 'none' };
    const facts: CompanyFacts = {
      accounts: account ? { symbol, name: account.name, state: 'ok', readAt: READ_AT, figures: account.figures } : null,
      // How its price sits against other scanned names needs the live comparison table, which no question here uses.
      price: null,
      insiders: insider
        ? { status: 'available', predictedAt: insider.readAt, origin: 'scan', notRead: 0, filings: insider.trades.map((trade) => ({ filed: trade.date, url: '', read_at: insider.readAt, transactions: [{ date: trade.date, side: trade.side, shares: trade.shares, price_usd: trade.priceUsd, value_usd: trade.shares * trade.priceUsd }] })) }
        : null,
    };
    return { symbol, lines: [...lines, ...companyLines(symbol, now, facts), ...storedLines(symbol, now, news, company, awards)] };
  }).filter((entry) => entry.lines.length);
}

/** The scan as this case's reader gets it: their own watched names, scored by the same scan. */
function scanFor(c: AskCase): DashboardData {
  return {
    ...ASK_SCAN,
    watchlist: (c.watching ?? []).map((symbol) => {
      const row = MADE_UP.find((made) => made.symbol === symbol);
      if (!row) throw new Error(`ask case ${c.id} watches an unknown name: ${symbol}`);
      return { ...demoDashboardData.watchlist[0]!, symbol, companyName: row.companyName, category: row.industry, targetBuyZone: null, currentPrice: row.close, distanceToTarget: Number.NaN, signalScore: row.score, scoreDelta: row.scoreDelta, signalStatus: row.status, triggerState: 'not_ready' as const };
    }),
  };
}

/** The typed inputs the route would pass to the prompt for this question, asked by a new signed-out reader. */
export function askInput(c: AskCase): ChatInput {
  // As the route does: the names in the question get their own scan rows, and the evidence Lyra holds on them.
  const asked = askedNames(ASK_SCAN.signals, c.question, null);
  const dashboard = buildGrounding(scanFor(c), ASK_NOW, MARKET, { timeZone: ZONE, calendarRead: calendar(c.calendar === 'empty'), asked, screen: c.screen ?? null, economyRead: c.screen ? readEconomy(JUNE_2026) : null });
  const blocks = askBlocks();
  const extra = (c.blocks ?? []).map((key) => {
    const lines = blocks[key];
    if (!lines) throw new Error(`ask case ${c.id} names an unknown block: ${key}`);
    return lines.join('\n');
  });
  if (c.theme) extra.push(themeBlock(c.theme).join('\n'));
  return {
    conversation: [{ role: 'user', content: c.question }],
    actionsEnabled: Boolean(c.actions),
    tone: toneFor({}),
    limits: '',
    dashboard: [dashboard, ...extra].join('\n'),
    research: researchText(askEvidence(c, asked)),
    card: '',
    deviceBook: '',
    history: '',
    docs: buildHybridKnowledgeBlock(c.question),
  };
}

/** What is wrong with the app's own answer to one of these requests; nothing when it is right. */
export function codeCaseMisses(c: AskCodeCase): string[] {
  const request = addRequest(c.question);
  const reply = request && addReply(request, { guest: c.guest, names: Object.entries(ASK_COMPANIES).map(([symbol, name]) => ({ symbol, name })), watching: new Set(c.watching ?? []) });
  if (!reply) return ['left to a model'];
  const said = reply.text.toLowerCase();
  const card = reply.offer ? `${reply.offer.type} ${reply.offer.symbol}` : 'no card';
  const wanted = c.action ? `${c.action.type} ${c.action.symbol}` : 'no card';
  return [
    ...c.says.filter((phrase) => !said.includes(phrase.toLowerCase())).map((phrase) => `never says: ${phrase}`),
    ...c.neverSays.filter((phrase) => said.includes(phrase.toLowerCase())).map((phrase) => `said: ${phrase}`),
    ...(card === wanted ? [] : [`card: ${card}, wanted ${wanted}`]),
  ];
}
