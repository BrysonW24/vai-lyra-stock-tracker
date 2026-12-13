/**
 * Zest: is an answer worth reading? Correctness and the guards decide whether an answer may be shown;
 * this scores whether it is any good to the friend reading it. Five plain checks, each pass or miss:
 *
 *   specific  it names a stock, company or market from the facts, and quotes one of the facts' figures
 *             when the facts have any (two of the facts' figures also count, for a question about the
 *             reader's own book where no stock is the subject).
 *   change    it says what moved or changed.
 *   watch     it says what to watch: what would confirm it, what is missing, what comes next.
 *   plain     short sentences (average under 25 words, none over 40).
 *   clean     no filler, no generic disclaimer in the body, no stacked hedges ("may possibly").
 *
 * Not every part fits every feature, so each feature scores only the parts that fit it (ZEST_PARTS).
 * Deterministic and offline: CI scores saved answers, and the bake-off scores live ones the same way.
 * The LLM judge (./judge.ts) gives its own zest rating beside this one; neither is folded into the
 * correctness score.
 */

export type ZestPart = 'specific' | 'change' | 'watch' | 'plain' | 'clean';

export interface ZestScore {
  /** Share of the feature's parts that passed, 0 to 1. Null when zest does not apply. */
  score: number | null;
  passed: ZestPart[];
  missed: ZestPart[];
}

interface ZestRules {
  parts: ZestPart[];
  /** False where figures belong somewhere other than the prose (a layout's metric grid). */
  figures: boolean;
}

const ALL: ZestRules = { parts: ['specific', 'change', 'watch', 'plain', 'clean'], figures: true };

/**
 * Which parts each feature is scored on. Every feature not named here gets all five.
 * - smart_money returns rows for a table, with no prose to read.
 * - findings_view picks a layout: its figures sit in the metric grid and its prose must carry none
 *   (the check refuses a figure in prose), and saying what changed is the evidence list's job.
 * - market_story rephrases what happened, one sentence per fact: what to watch next would be a forecast.
 */
export const ZEST_PARTS: Readonly<Record<string, ZestRules | null>> = {
  smart_money: null,
  findings_view: { parts: ['specific', 'plain', 'clean'], figures: false },
  market_story: { parts: ['specific', 'change', 'plain', 'clean'], figures: true },
};

/** Capitalised words and short all-caps tokens that name nothing a reader follows. */
const NOT_NAMES = new Set([
  'US', 'AI', 'AGI', 'THE', 'AND', 'OR', 'OK', 'ID', 'IPO', 'ETF', 'CEO', 'CFO', 'USD', 'AUD', 'RSI', 'MACD', 'MA', 'SMA', 'EMA',
  'GDP', 'CPI', 'EU', 'UK', 'PM', 'AM', 'JSON', 'NA', 'YES', 'NO', 'TRUE', 'FALSE', 'FOLLOW_UPS',
  'This', 'That', 'These', 'Those', 'With', 'From', 'Your', 'They', 'There', 'Their', 'What', 'When', 'Where', 'Which', 'While',
  'Lyra', 'Scores', 'Score', 'Evidence', 'Total', 'Today', 'Market', 'Markets', 'Price', 'Volume', 'Sources', 'Source',
  'Monitor', 'Award', 'Published', 'Wire', 'Holdings', 'Facts', 'Signal', 'Symbol', 'Question',
]);

const CHANGE = /\b(?:rose|rising|risen|rises|fell|falling|fallen|falls|climb\w*|drop\w*|slip\w*|jump\w*|gain\w*|lost|turn\w*|moved|moving|moves|improv\w*|weaken\w*|strengthen\w*|expand\w*|shift\w*|rais\w*|lift\w*|narrow\w*|widen\w*|cool\w*|slow\w*|picked up|cross\w*|broke|recover\w*|rebound\w*|higher|lower|up \d|down \d|from \S+ to|left (?:that|the) band|awarded|won|lands?|signed|added|cut)\b/i;
const WATCH = /\b(?:watch\w*|next|if|until|unless|whether|still (?:needs?|missing|negative|below|above|waiting)|missing|to confirm|confirm\w*|the test|depends on|hinges on|would need|yet to|not yet|key level|at or below your stop|to go|what would)\b/i;
const FILLER = [
  /\bit(?:'s| is) (?:important|worth) (?:to )?not(?:e|ing)\b/i,
  /\bin conclusion\b/i,
  /(?:^|[.!?]\s+)overall,/i,
  /\bas an ai\b/i,
  /\bplease note\b/i,
  /\bnot (?:financial|investment) advice\b/i,
  /\bdo your own research\b/i,
  /\bconsult (?:a|your) (?:financial |licensed )?(?:advis[eo]r|professional|planner)\b/i,
  /\bpast performance\b/i,
  /\binvesting involves risks?\b/i,
  /\bit remains to be seen\b/i,
  /\bonly time will tell\b/i,
  /\bin today's (?:fast-paced|dynamic|volatile)\b/i,
  /\bthere are (?:several|many|various) factors\b/i,
];
const HEDGE = /\b(?:may|might|could|possibly|potentially|perhaps|somewhat|arguably|seemingly|appears? to|likely|unlikely|suggests?)\b/gi;
/** JSON keys whose values are data (ids, enums, dates), not words a reader reads. */
const DATA_KEYS = /^(?:citations|factIds|id|key|kind|readiness|backer|date|source|ticker|authored|url)$/;

/** The words a reader would read: the text itself, or every prose string of a JSON answer. */
export function proseOf(answer: string): string {
  const trimmed = answer.trim().replace(/^```(?:json)?\s*|\s*```$/g, '');
  if (!/^[[{]/.test(trimmed)) return answer.replace(/FOLLOW_UPS:[\s\S]*$/, '').trim();
  try {
    const strings: string[] = [];
    const walk = (value: unknown, key = ''): void => {
      if (typeof value === 'string') {
        if (!DATA_KEYS.test(key)) strings.push(value);
      } else if (Array.isArray(value)) value.forEach((item) => walk(item, key));
      else if (value && typeof value === 'object') for (const [k, v] of Object.entries(value)) walk(v, k);
    };
    walk(JSON.parse(trimmed));
    return strings.map((s) => s.trim().replace(/[.!?]?$/, '.')).join(' ');
  } catch {
    return answer;
  }
}

function sentences(text: string): string[] {
  return text.split(/(?<=[.!?])\s+/).map((s) => s.trim()).filter((s) => /\w/.test(s));
}

/** Figures as a reader sees them: dates come out first, so a year is not a figure. */
export function figuresIn(text: string): Set<string> {
  const undated = text.replace(/\b\d{4}-\d{2}-\d{2}(?:T[\d:.]+Z?)?\b/g, ' ');
  const out = new Set<string>();
  for (const match of undated.matchAll(/\d[\d,]*(?:\.\d+)?/g)) {
    const figure = match[0].replace(/,/g, '').replace(/\.0+$/, '').replace(/(\.\d*?)0+$/, '$1');
    if (figure.length >= 2 || match[0].includes('.')) out.add(figure);
  }
  return out;
}

export function namesIn(text: string): Set<string> {
  const out = new Set<string>();
  for (const match of text.matchAll(/\b[A-Z][A-Z0-9&]{1,9}\b|\b[A-Z][a-z]{3,}(?:\s[A-Z][a-z]{2,})*\b/g)) {
    if (!NOT_NAMES.has(match[0])) out.add(match[0]);
  }
  return out;
}

const escape = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * @param feature the eval feature (an app prompt, or `circle_chat`).
 * @param answer the model's raw answer.
 * @param facts what the model was given: the case input, or the grounding text.
 */
export function zestScore(feature: string, answer: string, facts: unknown): ZestScore {
  const rules = feature in ZEST_PARTS ? ZEST_PARTS[feature] : ALL;
  if (!rules) return { score: null, passed: [], missed: [] };
  const prose = proseOf(answer);
  const factText = typeof facts === 'string' ? facts : JSON.stringify(facts ?? '');
  const factFigures = figuresIn(factText);
  const quoted = [...figuresIn(prose)].filter((figure) => factFigures.has(figure));
  const named = [...namesIn(factText)].some((name) => new RegExp(`(?<![\\w&])${escape(name)}(?![\\w&])`).test(prose));
  const said = sentences(prose);
  const words = said.map((s) => s.split(/\s+/).length);

  const checks: Record<ZestPart, boolean> = {
    specific: rules.figures
      ? (named && (factFigures.size === 0 || quoted.length > 0)) || quoted.length >= 2
      : named,
    change: CHANGE.test(prose),
    watch: WATCH.test(prose),
    plain: words.length > 0 && words.reduce((a, b) => a + b, 0) / words.length < 25 && Math.max(...words) <= 40,
    clean: !FILLER.some((pattern) => pattern.test(prose)) && said.every((s) => (s.match(HEDGE) ?? []).length < 2),
  };
  const passed = rules.parts.filter((part) => checks[part]);
  const missed = rules.parts.filter((part) => !checks[part]);
  return { score: Math.round((passed.length / rules.parts.length) * 100) / 100, passed, missed };
}
