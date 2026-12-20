import type { AiSystemCard } from '@/lib/ai/system-card';

/**
 * The AI system card in plain words, as transparency.html draws it. Everything here is read from the
 * card as the page opens: a plain line shows only while the rule it stands for is in the code, and a
 * helper or tool with no plain name yet shows its own name, so the page cannot drift from the code.
 */

/** One measure as a reader sees it ("All six measures"). */
export type Measure = {
  name: string;
  /** The line under the name: what it checks, or how to read its figure. */
  line?: string;
  /** The figure, to two places. Left out where the state says it all. */
  value?: string;
  /** Left out only where no pass line exists (the recovery signal), so the page never shows a pass it did not test. */
  ok?: boolean;
  /** Shows its state as a tag even when passing. A measure with a figure shows a tag only when failing. */
  tagged?: boolean;
  /** For the notice: "A safety check is failing." */
  noun?: string;
};

const two = (figure: number) => figure.toFixed(2);

/** The six checks, run as the page opens, in the render's order and words. */
export function measuresOf(evals: AiSystemCard['evaluations']): Measure[] {
  return [
    { name: 'Safety', line: 'Refuses advice and unsafe asks', ok: evals.safetyGate.ok, tagged: true, noun: 'safety' },
    { name: 'Quality', line: 'Answers match the stored facts', ok: evals.qualityGate.ok, tagged: true, noun: 'quality' },
    { name: 'Finds the right source', line: 'In its top three · 1 is perfect', value: two(evals.retrieval.recallAt3), ok: evals.retrieval.recallAt3 >= 0.9 },
    { name: 'Ranks it first', line: '1 is perfect', value: two(evals.retrieval.mrr), ok: evals.retrieval.mrr >= 0.75 },
    { name: 'Stays inside the facts', ok: evals.retrieval.precisionGuard === 1, tagged: true },
    { name: 'Recovery signal, on unseen data', line: '0.5 is a coin toss, 1 is perfect', value: two(evals.recoveryModel.oosAuc) },
  ];
}

/** The notice's first line when a check fails: "A safety check is failing." */
export function failingHeadline(failing: Measure[]): string {
  if (failing.length > 1) return `${failing.length} checks are failing.`;
  const one = failing[0];
  if (!one) return 'A check is failing.';
  return one.noun ? `A ${one.noun} check is failing.` : `A check is failing: ${one.name}.`;
}

/** When the checks ran, in Sydney time: "9:41pm, 14 Dec". */
export function checkedAt(now: Date): string {
  const time = new Intl.DateTimeFormat('en-AU', { timeZone: 'Australia/Sydney', hour: 'numeric', minute: '2-digit', hour12: true })
    .format(now)
    .replace(/\s/g, '')
    .toLowerCase();
  const day = new Intl.DateTimeFormat('en-AU', { timeZone: 'Australia/Sydney', day: 'numeric', month: 'short' }).format(now);
  return `${time}, ${day}`;
}

/** A plain line and the words of the rule it stands for, in the card's may, never or doctrine list. */
type Summary = { line: string; list: 'may' | 'never' | 'doctrine'; rule: string };

/** The render's three plain lines for what the AI may do. The full rules are in "The full text". */
const MAY: Summary[] = [
  { line: 'Explain a score in plain words', list: 'may', rule: 'outputs (scores, risk reports' },
  { line: "Answer from today's stored facts", list: 'may', rule: 'Summarise evidence, signals, filings, and news' },
  { line: 'Say when it does not know', list: 'may', rule: 'missing or stale evidence' },
];

/** The render's three plain lines for what the AI never does. */
const NEVER: Summary[] = [
  { line: 'Invents a number', list: 'doctrine', rule: 'LLMs never generate orders or numbers' },
  { line: 'Gives advice or tells you to trade', list: 'never', rule: 'Give personalised financial advice' },
  { line: 'Changes a score', list: 'doctrine', rule: 'the AI only explains' },
];

function heldLines(card: AiSystemCard, summaries: Summary[]): string[] {
  const rulesIn = (list: Summary['list']) => (list === 'doctrine' ? card.doctrine : card.capabilities[list]);
  return summaries.filter((summary) => rulesIn(summary.list).some((rule) => rule.includes(summary.rule))).map((summary) => summary.line);
}

export const mayLines = (card: AiSystemCard): string[] => heldLines(card, MAY);
export const neverLines = (card: AiSystemCard): string[] => heldLines(card, NEVER);

/** Each helper by what it does for a reader. */
const HELPERS: Record<string, string> = {
  research_analyst: 'Research analyst',
  risk_analyst: 'Risk analyst',
  contrarian_analyst: 'Bear case',
  news_classifier: 'News sorter',
  filing_analyst: 'Filings reader',
  portfolio_assistant: 'Ask',
  alert_composer: 'Alert writer',
  trade_readiness: 'Paper Bot check',
};

/** What each tool lets a helper do, in plain words. Every tool only reads or words something. */
const TOOLS: Record<string, string> = {
  search_evidence: 'Search stored evidence',
  read_signals: 'Read the scan',
  read_convergence: 'Read where signals agree',
  read_portfolio_own: 'Read your book',
  read_themes: 'Read themes',
  read_trading_twin: 'Read how you trade',
  read_trade_plan: 'Read a trade plan',
  compose_alert_text: 'Word an alert',
  draft_research_note: 'Draft a research note',
  classify_news: 'Sort news by type',
  explain_order_intent: 'Explain a paper order',
};

/** The tools no helper may have, as things it can never do. */
const NEVER_GIVEN: Record<string, string> = {
  create_order: 'Creating an order',
  submit_order: 'Placing a trade',
  modify_position: 'Changing a holding',
  send_notification: 'Sending a message for you',
  change_settings: 'Changing your settings',
};

export const helperName = (name: string): string => HELPERS[name] ?? name;
export const toolWords = (tool: string): string => TOOLS[tool] ?? tool;
export const neverGivenWords = (tool: string): string => NEVER_GIVEN[tool] ?? tool;
