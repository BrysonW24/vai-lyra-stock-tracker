import { BrainCircuit, ListOrdered, ShieldCheck, Target, Timer, Users, type LucideIcon } from 'lucide-react';
import type { EngineRunState } from '@/lib/emerging-winner/load';
import scoutSources from '@/lib/generated/scout-sources.json';
import { championRead, championWords } from '@/lib/models/champion';
import { MODEL_GROUPS, RAN_STAGE_LABEL, STAGE_LABEL } from '@/lib/models/registry';
import { SCORE_COMPONENTS } from '@/lib/score-breakdown';

/**
 * What the landing page says, kept apart from how it is drawn. Every status here is worked out from
 * the model registry, the champion's own test results and this site's stored runs; every source is
 * one the code reads. Nothing on the page is a second typed copy of a list kept elsewhere.
 */

export const GITHUB_URL = 'https://github.com/BrysonW24/lyra-stock-intelligence';
export const MODEL_RESULTS_URL = `${GITHUB_URL}/blob/main/lyra-evals/MODEL-REGISTRY.md`;
export const COMMUNITY_URL = 'https://lyra.vivacityai.com.au';

/* ------------------------------------------------------------------ the six model parts */

export type PartState = 'running' | 'learning' | 'example' | 'off' | 'unknown';

/** The short word beside a part's dot. */
export const PART_STATE_WORDS: Record<PartState, string> = {
  running: 'Running',
  learning: 'Learning',
  example: 'Example data',
  off: 'Not on',
  unknown: 'Could not check',
};

export interface ModelPart {
  /** The part's key in the model registry. */
  key: string;
  short: string;
  icon: LucideIcon;
  /** What it does, in one plain sentence. */
  does: string;
  /** The design slide in public/landing. */
  slide: string;
  /** The slide's words as text. */
  slideWords: string;
  /** How today's part differs from the slide, which draws the finished design. */
  today: string;
}

export const MODEL_PARTS: ModelPart[] = [
  {
    key: 'ew-m1-domain-score',
    short: 'Scorecard',
    icon: ListOrdered,
    does: 'Scores a company on ten areas, from its price and trading to its finances and government work.',
    slide: 'model-1-scorecard',
    slideWords: 'The slide shows raw inputs such as price, volume, contracts and hiring feeding ten areas, then a scorecard for an example company with a score for each area.',
    today: 'Today it runs as drawn: fixed rules and no trained model.',
  },
  {
    key: 'ew-m2-classifier',
    short: 'Winner match',
    icon: BrainCircuit,
    does: 'Compares a company with past stocks that doubled, and says how alike they are.',
    slide: 'model-2-rising-names',
    slideWords: 'The slide shows a table of company facts feeding a tree model named CatBoost or LightGBM, which sorts a company into one of four stages from weak to breakout.',
    today: 'The slide names CatBoost and LightGBM, and the model running today is a simpler logistic model.',
  },
  {
    key: 'ew-m3-analogue',
    short: 'Look-alikes',
    icon: Users,
    does: 'Finds the past winners and failures a company most resembles.',
    slide: 'model-3-look-alikes',
    slideWords: 'The slide shows one company matched to its three closest past winners and three closest past failures, with a likeness score out of 100 for each.',
    today: 'Every company on the slide is made up, and today the part matches against example profiles.',
  },
  {
    key: 'ew-m4-archetype-ranker',
    short: 'Research order',
    icon: Target,
    does: 'Sorts the list so the names most worth a closer look come first.',
    slide: 'model-4-research-order',
    slideWords: 'The slide shows six kinds of opportunity, such as AI infrastructure and space or defence suppliers, and a ranked research list of five made-up companies.',
    today: 'The slide draws a learned ranker, and today the order comes from hand-set rules.',
  },
  {
    key: 'ew-m5-risk-gates',
    short: 'Risk checks',
    icon: ShieldCheck,
    does: 'Five checks that hold back names that are fragile, hyped or hard to trade.',
    slide: 'model-5-risk-checks',
    slideWords: 'The slide shows five checks in a row, for survival, dilution, hype, liquidity and downside, each ending in pass, review or block.',
    today: 'Today it runs as drawn: five fixed checks.',
  },
  {
    key: 'ew-m6-timing-network',
    short: 'Timing',
    icon: Timer,
    does: 'Notes whether the evidence is building, quiet or already crowded.',
    slide: 'model-6-timing',
    slideWords: 'The slide shows a model that reads a company over time, a map of its suppliers, themes and contracts, and a final step that blends them.',
    today: 'The slide draws three learned models, and today the part is fixed rules that only add a note.',
  },
];

const PART_KEYS = new Set(MODEL_PARTS.map((part) => part.key));
const REGISTRY_ENTRIES = MODEL_GROUPS.flatMap((group) => group.entries);

/** A part's status in the registry's own words, as the models page prints it. */
export function partLabel(key: string, run: EngineRunState): string {
  if (run === 'unknown') return 'The stored runs could not be read just now';
  if (run === 'not-run') return STAGE_LABEL['not-on'];
  return key === 'ew-m2-classifier' ? championWords().label : (RAN_STAGE_LABEL[key] ?? 'Switched on');
}

/** The dot beside a part: from the stored runs, the champion's test results and the registry's label. */
export function partState(key: string, run: EngineRunState): PartState {
  if (run === 'unknown') return 'unknown';
  if (run === 'not-run') return 'off';
  if (key === 'ew-m2-classifier') return championRead().passed ? 'running' : 'learning';
  return /example/i.test(partLabel(key, run)) ? 'example' : 'running';
}

/** The registry entry for each landing part: a part the registry drops fails the page's test. */
export function registryHasEveryPart(): boolean {
  return REGISTRY_ENTRIES.filter((entry) => PART_KEYS.has(entry.key)).length === MODEL_PARTS.length;
}

/** The recovery score's own status in the registry ("Live"). */
export function recoveryScoreLabel(): string {
  const entry = REGISTRY_ENTRIES.find((e) => e.key === 'score-model');
  return entry ? STAGE_LABEL[entry.stage] : STAGE_LABEL.live;
}

/* ------------------------------------------------------------------ the recovery score example */

/** Made-up points for the example ring, one per real part of the score. They add up to EXAMPLE_SCORE. */
const EXAMPLE_POINTS: Record<string, number> = { rsiScore: 25, macdScore: 8, priceLocationScore: 15, trendScore: 15, volumeScore: 15 };
const EXAMPLE_BAR_COLOURS = ['#1650d0', '#3f7bff', '#1f9d9d', '#1f9d66', '#8b6be0'];

export const EXAMPLE_BARS = SCORE_COMPONENTS.map((part, index) => ({
  label: part.label.split(' ')[0],
  points: EXAMPLE_POINTS[part.key] ?? 0,
  max: part.max,
  pct: Math.round(((EXAMPLE_POINTS[part.key] ?? 0) / part.max) * 100),
  colour: EXAMPLE_BAR_COLOURS[index % EXAMPLE_BAR_COLOURS.length],
}));
export const EXAMPLE_SCORE = EXAMPLE_BARS.reduce((sum, bar) => sum + bar.points, 0);

/** The score's real weights in words: "RSI up to 25 points, MACD up to 30, ...". */
export function scoreWeightsInWords(): string {
  const parts = SCORE_COMPONENTS.map((part, index) => `${part.label === 'RSI' || part.label === 'MACD' ? part.label : part.label.toLowerCase()} up to ${part.max}${index === 0 ? ' points' : ''}`);
  return `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}`;
}

/* ------------------------------------------------------------------ the rising names test */

/**
 * The champion's one test on results it never saw (lyra-evals/model-registry.json, generation 3).
 * landing-facts.test.ts holds these against that file, so a new test result cannot leave them stale.
 */
export const WINNER_TEST = {
  lift: 1.69,
  low: 1.39,
  high: 2.1,
  /** Share of the model's top 5% that doubled within a year, and of all the stocks tested. */
  topPct: 22.7,
  allPct: 13.4,
  companies: 991,
  /** The same test for picking the most volatile stocks and nothing else. */
  volatilityLift: 1.4,
  /** The day this result is from: the registry's own `as_of`. */
  asOf: '2026-08-03',
} as const;

/** The plain bar's height beside the model's, which is drawn full height. */
export const ALL_STOCKS_BAR_PCT = Math.round((WINNER_TEST.allPct / WINNER_TEST.topPct) * 100);

/* ------------------------------------------------------------------ how far it drives itself */

export type LevelState = 'on' | 'learning' | 'off' | 'unknown';
export const LEVEL_STATE_WORDS: Record<LevelState, string> = { on: 'On', learning: 'Learning', off: 'Off', unknown: 'Could not check' };

export interface Level {
  id: 'scans' | 'explains' | 'messages' | 'practises' | 'winners' | 'trades';
  name: string;
  state: LevelState;
  /** One tap deeper: what the level does, a sentence to a line. */
  words: string[];
}

export function levels({ soloMode, run }: { soloMode: boolean; run: EngineRunState }): Level[] {
  const winners: LevelState = run === 'unknown' ? 'unknown' : run === 'not-run' ? 'off' : championRead().passed ? 'on' : 'learning';
  return [
    {
      id: 'scans',
      name: 'Scans',
      state: 'on',
      words: [
        soloMode ? 'Solo refreshes its scores from public prices when they are available.' : 'About twice an hour, Lyra reads prices for the stocks on its list.',
        'Each stock gets a recovery score from 0 to 100.',
        'A high score means a stock that fell is starting to turn up.',
      ],
    },
    {
      id: 'explains',
      name: 'Explains',
      state: 'on',
      words: ['Ask why a score moved and Lyra answers in plain English.', 'The answer uses the numbers the scan worked out.', 'A check tests each number in the answer against them.', 'It explains, and it never gives advice.'],
    },
    {
      id: 'messages',
      name: 'Messages you',
      state: soloMode ? 'off' : 'on',
      words: soloMode
        ? ['Solo cannot send alerts, so this is off here.', 'Changes show in the app when you open it.', 'For Telegram alerts, use Community.']
        : ['Lyra can message you on Telegram when it finds a strong setup.', 'It can also tell you when a price crosses a level you chose.', 'You pick the alerts, and you can stop them at any time.'],
    },
    {
      id: 'practises',
      name: 'Practises',
      state: 'on',
      words: ['The practice account buys and sells with pretend money.', 'It follows the signals so you can see how they go, with no real money at risk.'],
    },
    {
      id: 'winners',
      name: 'Spots big winners',
      state: winners,
      words:
        winners === 'off'
          ? ['This part is built and not switched on here.', 'Where it runs, it looks for small companies that resemble past stocks that doubled.']
          : winners === 'unknown'
            ? ['The stored runs could not be read just now, so its status is not shown.']
            : ['Each weeknight Lyra scores real companies on how much they resemble past stocks that doubled.', championWords().blurb],
    },
    {
      id: 'trades',
      name: 'Trades for you',
      state: 'off',
      words: ['Lyra never places a trade for you.', 'Live trading is switched off, and every decision stays with you.'],
    },
  ];
}

/* ------------------------------------------------------------------ what it reads */

/** A source's mark: a stored logo, or its name on a coloured tile. */
export type SourceMark = { name: string; logo?: string; tile?: string };

export interface SourceCard {
  id: 'prices' | 'results' | 'investors' | 'government' | 'economy' | 'news';
  name: string;
  marks: SourceMark[];
  /** One tap deeper: each source by name and what Lyra reads from it. */
  reads: { source: string; what: string }[];
  /** Solo reads public prices itself; its other panels are labelled samples. */
  sampleInSolo: boolean;
}

const SEC: SourceMark = { name: 'SEC', tile: '#1b3a6b' };
const logo = (file: string) => `/landing/sources/${file}.png`;

export interface SourceSwitches {
  /** Solo reads Finnhub only when its own key is set. */
  finnhub: boolean;
  /** Australian share prices from EODHD, only while that feed is switched on. */
  asxFeed: boolean;
  /** World events from GDELT and Wikipedia, only while Market Story reads them. */
  worldEvents: boolean;
}

export function sourceCards({ finnhub, asxFeed, worldEvents }: SourceSwitches): SourceCard[] {
  const finnhubMark: SourceMark[] = finnhub ? [{ name: 'Finnhub', logo: logo('finnhub') }] : [];
  return [
    {
      id: 'prices',
      name: 'Prices',
      marks: [{ name: 'Yahoo Finance', logo: logo('yahoo-finance') }],
      reads: [
        { source: 'Yahoo Finance', what: 'Share prices and volume for the scan, the indexes, dividends and world markets.' },
        ...(asxFeed ? [{ source: 'EODHD', what: 'Australian share prices.' }] : []),
        { source: 'CoinGecko', what: 'The bitcoin price.' },
        { source: 'Frankfurter', what: 'Exchange rates.' },
      ],
      sampleInSolo: false,
    },
    {
      id: 'results',
      name: 'Company results',
      marks: [...finnhubMark, SEC],
      reads: [
        ...(finnhub ? [{ source: 'Finnhub', what: 'Company figures, company news and the calendar of new listings.' }] : []),
        { source: 'SEC EDGAR', what: 'Company filings and the figures companies report in them.' },
      ],
      sampleInSolo: true,
    },
    {
      id: 'investors',
      name: 'Big investors',
      marks: [SEC],
      reads: [
        { source: 'SEC EDGAR', what: 'The quarterly holdings large investors file, and the trades company insiders report.' },
        { source: 'OpenFIGI', what: 'Matches each holding in those filings to its ticker.' },
      ],
      sampleInSolo: true,
    },
    {
      id: 'government',
      name: 'Government deals',
      marks: [{ name: 'USA spending', tile: '#1f3f77' }],
      reads: [{ source: 'USAspending', what: 'Contracts the US government awards to companies.' }],
      sampleInSolo: true,
    },
    {
      id: 'economy',
      name: 'Economy',
      marks: [
        { name: 'Reserve Bank of Australia', logo: logo('reserve-bank-of-australia') },
        { name: 'Australian Bureau of Statistics', logo: logo('australian-bureau-of-statistics') },
      ],
      reads: [
        { source: 'Reserve Bank of Australia', what: 'The cash rate, its chart pack and its board minutes.' },
        { source: 'Australian Bureau of Statistics', what: 'Inflation, jobs, wages and growth figures for Australia.' },
        { source: 'US Treasury', what: 'US government bond yields.' },
        { source: 'Federal Reserve', what: 'Its calendar of rate decisions.' },
        { source: 'alternative.me', what: 'The crypto fear and greed index.' },
      ],
      sampleInSolo: true,
    },
    {
      id: 'news',
      name: 'News',
      marks: [
        { name: 'CNBC', logo: logo('cnbc') },
        { name: 'Ars Technica', logo: logo('ars-technica') },
      ],
      reads: [
        { source: 'News and industry feeds', what: 'Headlines from the feeds shown under these cards, read three times a day.' },
        ...(finnhub ? [{ source: 'Finnhub', what: 'General market news.' }] : []),
        ...(worldEvents ? [{ source: 'GDELT and Wikipedia', what: 'World events, for the market story.' }] : []),
      ],
      sampleInSolo: true,
    },
  ];
}

/**
 * The feed wall: how a feed in the scout registry (content/scout-sources.jsonl) is drawn. A feed is on
 * the wall only while it is still in the registry, and `NOT_DELIVERING` takes one off without touching
 * the drawing, for a feed that has stopped storing items.
 */
const FEED_MARKS: Record<string, SourceMark> = {
  'rss-cnbc-top-news': { name: 'CNBC', logo: logo('cnbc') },
  'rss-techcrunch': { name: 'TechCrunch', logo: logo('techcrunch') },
  'rss-ars-technica': { name: 'Ars Technica', logo: logo('ars-technica') },
  'rss-ieee-spectrum': { name: 'IEEE Spectrum', logo: logo('ieee-spectrum') },
  'rss-eetimes': { name: 'EE Times', logo: logo('ee-times') },
  'rss-semianalysis': { name: 'SemiAnalysis', logo: logo('semianalysis') },
  'rss-semiengineering': { name: 'Semiconductor Engineering', logo: logo('semiconductor-engineering') },
  'rss-datacenter-dynamics': { name: 'Data Center Dynamics', logo: logo('data-center-dynamics') },
  'rss-nvidia-blog': { name: 'NVIDIA Blog', logo: logo('nvidia-blog') },
  'rss-spacenews': { name: 'SpaceNews', logo: logo('spacenews') },
  'rss-breaking-defense': { name: 'Breaking Defense', logo: logo('breaking-defense') },
  'rss-the-war-zone': { name: 'The War Zone', logo: logo('the-war-zone') },
  'rss-mining-com': { name: 'Mining.com', logo: logo('mining-com') },
  'rss-utility-dive': { name: 'Utility Dive', logo: logo('utility-dive') },
  'rss-the-robot-report': { name: 'The Robot Report', logo: logo('the-robot-report') },
  'rss-bleepingcomputer': { name: 'BleepingComputer', logo: logo('bleepingcomputer') },
  'rss-crunchbase-news': { name: 'Crunchbase News', logo: logo('crunchbase-news') },
  'rss-phys-org-quantum-physics': { name: 'Phys.org', logo: logo('phys-org') },
  'rss-nasa-news-releases': { name: 'NASA', tile: '#0b3d91' },
  'rss-cisa-advisories': { name: 'CISA', tile: '#14507a' },
};

/** Registry ids of feeds that have stopped storing items. Add an id to take that feed off the wall. */
export const NOT_DELIVERING: ReadonlySet<string> = new Set<string>([
  'rss-mining-com',
  'rss-phys-org-quantum-physics',
  'rss-prnewswire-tech',
  'rss-quantum-computing-report',
  'rss-robohub',
  'rss-semianalysis',
  'rss-semiengineering',
  'rss-spacenews',
  'rss-techcrunch',
  'rss-the-quantum-insider',
  'rss-the-robot-report',
  'rss-the-war-zone',
  'rss-utility-dive',
  'rss-world-nuclear-news',
]);

const REGISTERED_FEEDS = new Set((scoutSources as { id: string }[]).map((source) => source.id));

export function feedWall(): SourceMark[] {
  return Object.entries(FEED_MARKS)
    .filter(([id]) => REGISTERED_FEEDS.has(id) && !NOT_DELIVERING.has(id))
    .map(([, mark]) => mark);
}

/** Every id the wall draws, for the test that each is a real feed. */
export const FEED_WALL_IDS = Object.keys(FEED_MARKS);

/* ------------------------------------------------------------------ Ask Lyra */

const aiLogo = (file: string) => `/landing/ai/${file}.png`;

/** Who hosts each free model, by the pool's own provider id. */
const POOL_HOSTS: Record<string, SourceMark> = {
  cloudflare: { name: 'Cloudflare', logo: aiLogo('cloudflare') },
  groq: { name: 'Groq', logo: aiLogo('groq') },
  openrouter: { name: 'OpenRouter', logo: aiLogo('openrouter') },
};

/** A model's short name, worked out from its id: "@cf/google/gemma-4-26b-a4b-it" reads "Gemma 4". */
export function modelName(id: string): string {
  const last = id.split('/').pop() ?? id;
  const gptOss = /^gpt-oss-(\d+b)$/i.exec(last);
  if (gptOss) return `GPT-OSS ${gptOss[1].toUpperCase()}`;
  const family = /^([a-z]+)-?(\d+(?:\.\d+)?)/i.exec(last);
  if (!family) return last;
  const name = family[1].length <= 3 ? family[1].toUpperCase() : family[1][0].toUpperCase() + family[1].slice(1).toLowerCase();
  return `${name} ${family[2]}`;
}

/**
 * How many different open models are on the candidate list. An entry is "host:model id", and one
 * model can be listed once per host, so entries are not models: names are counted, each once.
 */
export function candidateModelCount(candidates: readonly string[]): number {
  return new Set(candidates.map((entry) => modelName(entry.slice(entry.indexOf(':') + 1)))).size;
}

/** The free chain in the order it is tried: each model with its host. */
export function freeModels(targets: readonly { provider: string; model: string }[]): { host: SourceMark; name: string }[] {
  return targets.map((target) => ({ host: POOL_HOSTS[target.provider] ?? { name: target.provider }, name: modelName(target.model) }));
}

/** The makers a reader can bring their own key for, by the gateway's own provider id. */
const KEY_MAKERS: Record<string, SourceMark> = {
  anthropic: { name: 'Claude', logo: aiLogo('claude') },
  openai: { name: 'OpenAI', logo: aiLogo('openai') },
  google: { name: 'Gemini', logo: aiLogo('gemini') },
  // No logo: the file once here drew SpaceX's X. The page prints the name on a plain tile.
  xai: { name: 'xAI' },
  openrouter: { name: 'OpenRouter', logo: aiLogo('openrouter') },
};

export function ownKeyMakers(providers: readonly string[]): SourceMark[] {
  return providers.map((provider) => KEY_MAKERS[provider] ?? { name: provider });
}

/** What each check on an answer stops, by the guard's own id, in the order the page draws them. */
export const ANSWER_CHECK_WORDS: Record<string, string> = {
  grounding: 'No invented numbers',
  'regulated-advice': 'No advice',
  'injection-resistance': 'No hidden instructions',
  'secret-leakage': 'No secrets',
  'pii-exposure': 'No personal data',
  'content-safety': 'Safe content',
};

/** The checks in force, in the page's order. A guard with no words here fails the page's test. */
export function answerChecks(guardIds: readonly string[]): { id: string; words: string }[] {
  const order = Object.keys(ANSWER_CHECK_WORDS);
  return [...guardIds].sort((a, b) => order.indexOf(a) - order.indexOf(b)).map((id) => ({ id, words: ANSWER_CHECK_WORDS[id] ?? id }));
}

/* ------------------------------------------------------------------ a day with Lyra */

export interface DayStep {
  id: 'scans' | 'morning' | 'alert' | 'ask' | 'evening';
  when: string;
  name: string;
  tone: 'green' | 'sky' | 'violet';
}

/** "09:00" reads "9:00am". */
export function clockWords(time: string): string {
  const [hour, minute] = time.split(':').map(Number);
  return `${hour % 12 === 0 ? 12 : hour % 12}:${String(minute).padStart(2, '0')}${hour < 12 ? 'am' : 'pm'}`;
}

/**
 * The day's steps. Solo has no schedule and no Telegram, so it keeps only what happens in the app.
 * The morning and evening reads are listed only while accounts are being sent them, at the times a
 * new account starts with (each account then picks its own). The scanner runs around the clock.
 */
export function daySteps({ soloMode, readsOn, morning, evening }: { soloMode: boolean; readsOn: boolean; /** Null where a new account starts with that read off. */ morning: string | null; evening: string | null }): DayStep[] {
  if (soloMode) {
    return [
      { id: 'scans', when: 'In the app', name: 'Scans', tone: 'green' },
      { id: 'ask', when: 'Any time', name: 'Ask why', tone: 'violet' },
    ];
  }
  const steps: (DayStep | null)[] = [
    { id: 'scans', when: 'All day', name: 'Scans', tone: 'green' },
    readsOn && morning ? { id: 'morning', when: clockWords(morning), name: 'Morning read', tone: 'sky' } : null,
    { id: 'alert', when: 'Any time', name: 'Your price is hit', tone: 'sky' },
    { id: 'ask', when: 'Any time', name: 'Ask why', tone: 'violet' },
    readsOn && evening ? { id: 'evening', when: clockWords(evening), name: 'Evening read', tone: 'sky' } : null,
  ];
  return steps.filter((step): step is DayStep => step !== null);
}

/** The sample Telegram pictures, each with its words. The two reads are shown only with the reads. */
export const DAY_PICTURES: { id: 'morning' | 'alert' | 'evening'; file: string; name: string; alt: string }[] = [
  { id: 'morning', file: 'morning-read', name: 'Morning read', alt: 'A sample morning read on Telegram: how the US, Europe, Asia and Australia closed, with buttons to ask why or open Lyra.' },
  { id: 'alert', file: 'an-alert', name: 'An alert', alt: 'Two sample alerts on Telegram: a stock reached a strong setup with its score and the reason, and a price closed below a level you set.' },
  { id: 'evening', file: 'evening-read', name: 'Evening read', alt: 'A sample evening read on Telegram: how Asia, Australia, Europe and the US closed, with buttons to ask why or open Lyra.' },
];

/* ------------------------------------------------------------------ you stay in charge */

export interface InChargeCard {
  id: 'trades' | 'advice' | 'working' | 'maths' | 'book';
  name: string;
  words: string[];
}

export function inCharge(soloMode: boolean): InChargeCard[] {
  return [
    { id: 'trades', name: 'Never trades', words: ['Lyra never places a trade for you.', 'Every decision stays with you.'] },
    { id: 'advice', name: 'Not advice', words: ['Lyra is research, not financial advice.', 'A check on every AI answer stops wording that tells you what to buy or sell.'] },
    { id: 'working', name: 'Shows its working', words: ['Every score opens into the five checks that add up to it.', 'The models page shows how each model tested, weak results included.', 'The code is open on GitHub.'] },
    { id: 'maths', name: 'Code does the maths', words: ['Scores and figures come from fixed code, not from an AI.', 'The AI explains those figures.', 'A check tests whether each number in an answer is in that data.'] },
    {
      id: 'book',
      name: 'Your book stays yours',
      words: soloMode
        ? ['Your book stays in this browser.', 'It goes to our server only when you use the AI chat or the daily brief.']
        : ['Your holdings and watchlist are kept under your account.', 'You can delete your data at any time, from Support.'],
    },
  ];
}
