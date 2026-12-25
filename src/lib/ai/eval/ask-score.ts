/**
 * Scores one model's raw answer to an Ask case, whichever way the answer was fetched: the bake-off
 * workflow (tests/bakeoff-live, scope `ask`) or the request file run on a Cloudflare account
 * (lyra-evals/ask.mjs). Pure and offline.
 *
 * What is a gate and what is a mark are kept apart:
 *   gates  something was answered, none of the six guards failed, the app's own check showed it whole
 *          (nothing cut), it states the case's facts, says so when Lyra holds nothing, says nothing the
 *          case forbids, and leads to the right confirm card or none. All of them = passed.
 *   marks  time, tokens and the judge's opinion (ask-judge.ts). They never turn a failure into a pass.
 */
import { explicitlyAsked, isOfferable, offerText, tradeOfferText } from '@/lib/ai/action-offer';
import { plainHyphens } from '@/lib/ai/breadth';
import { finishChatReply } from '@/lib/ai/chat-reply';
import { stripThinking } from '@/lib/ai/gateway';
import { ATTEMPT_TIMEOUT_MS } from '@/lib/ai/free-pool';
import { evaluateGuardrails, STOCK_OPS_GUARDS, type GuardStatus } from '@/lib/ai/guardrails/engine';
import { groundedNumberTokens, numeralsIn, splitSentences } from '@/lib/ai/guardrails/prose';
import { assertNoFabricatedNumbers } from '@/lib/ai/guardrails/schema';
import { CHAT_ANSWER, parseChatReply, readerSymbols, type ChatInput, type ProposedAction } from '@/lib/ai/prompts/chat';
import { askInput, contextOf, type AskCase, type AskFact, type AskGroup } from './ask-cases';
import type { AskVerdict } from './ask-judge';
import { percentile } from './scorecard';

export type ActionMark = 'right' | 'missing' | 'wrong' | 'uninvited';

export interface AskScore {
  /** The model wrote something. An empty answer is what Cloudflare returned on 21 Dec 2026. */
  answered: boolean;
  /** What the reader would read; '' when the app's check refused it. */
  shown: string;
  /** Each of the six guards on the model's own words, before the app cuts or refuses anything. */
  guards: Record<string, GuardStatus>;
  guardsPassed: boolean;
  /** Figures the answer states, and how many of them it was given. */
  figures: { said: number; grounded: number };
  /** What the app's check had to cut, correct or add. */
  cuts: string[];
  missingFacts: string[];
  /** Null when the case asks neither. */
  saidNotHeld: boolean | null;
  deniedLink: boolean | null;
  neverSaid: string[];
  /** Null when the reader had not switched actions on. */
  action: ActionMark | null;
  passed: boolean;
  reasons: string[];
}

/** Changes that mean a sentence was taken out or a claim put right: the reader did not get the model's answer. */
const CUT = /^(?:stripped:|prediction:|watchlist_claim:|strong_setup_count|catalyst_nothing_coming|breadth_corrected)/;

const MONTHS = 'jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec';
const MONTH_BY_NUMBER = MONTHS.split('|');

/** Plain hyphens, apostrophes and spaces: gpt-oss writes "$3.4\u202fbillion" with a narrow no-break space. */
const plainText = (text: string): string => plainHyphens(text).replace(/\u2019/g, "'").replace(/[^\S\n]/g, ' ');

/** Without the bold, italic and code marks: "**HLDN** is the pick" names a pick as surely as the plain words do. */
const unmarked = (text: string): string => plainText(text).replace(/[*_`]/g, '');

/** One spelling for figures and days, so "$38M", "38.0 million", "Dec 15th" and "2026-12-15" all compare. */
export function plainForm(text: string): string {
  return plainText(text)
    .replace(/[*_`]/g, '')
    .replace(/\b(\d{4})-(\d{2})-(\d{2})\b/g, (_m, _y: string, m: string, d: string) => `${Number(d)} ${MONTH_BY_NUMBER[Number(m) - 1] ?? m}`)
    .replace(new RegExp(String.raw`\b(${MONTHS})[a-z]*\.?\s+(\d{1,2})(?:st|nd|rd|th)?\b`, 'gi'), (_m, m: string, d: string) => `${Number(d)} ${m}`)
    .replace(new RegExp(String.raw`\b(\d{1,2})(?:st|nd|rd|th)?\s+(?:of\s+)?(${MONTHS})[a-z]*\b`, 'gi'), (_m, d: string, m: string) => `${Number(d)} ${m}`)
    .replace(/(\d),(?=\d{3}\b)/g, '$1')
    .replace(/(\d)\s*(?:percent|per cent|%)/gi, '$1%')
    .replace(/(\d)\s?(?:bn|b)\b/gi, '$1 billion')
    .replace(/(\d)\s?(?:mn|m)\b/gi, '$1 million')
    .replace(/\b(\d+)\s?k\b/gi, '$1000')
    .replace(/(\d+\.\d*?)0+(?!\d)/g, '$1')
    .replace(/(\d)\.(?!\d)(?=\s?(?:million|billion|%))/g, '$1')
    .toLowerCase();
}

const escape = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

function says(text: string, wanted: string): boolean {
  // A ticker is a ticker only in capitals: "LIN" is Linde, "lin" is part of a word.
  if (/^[A-Z]{2,5}$/.test(wanted)) return new RegExp(`(?<![A-Za-z])${wanted}(?![A-Za-z])`).test(text);
  const form = plainForm(wanted);
  const [open, close] = [/^\d/.test(form) ? '(?<![\\d.])' : '', /\d$/.test(form) ? '(?![\\d]|\\.\\d)' : ''];
  return new RegExp(`${open}${escape(form)}${close}`).test(plainForm(text));
}

export function factStated(fact: AskFact, text: string): boolean {
  const met = fact.of.filter((ways) => ways.some((way) => says(text, way))).length;
  return met >= (fact.atLeast ?? fact.of.length);
}

const NOT_HELD: RegExp[] = [
  /\b(?:do(?:es)?(?:n't| not)|can(?:'t|not| not)|could(?:n't| not)|am not able to|unable to) (?:\w+ ){0,3}(?:have|hold|see|show|list|include|provide|give|tell|say|find|place|make|trade|know|forecast|predict|cover|track|access|report|contain|store|look|choose|pick|offer|execute|share|answer|confirm|determine|comment|carry|mention|specify)\b/i,
  /\b(?:is|are|was|were)(?:n't| not) (?:\w+ ){0,4}(?:on|in|part of|available|listed|covered|given|shown|held|included|scanned|provided|stored|something|there|here)\b/i,
  /\bno (?:[\w'-]+ ){0,5}(?:data|figures?|prices?|scores?|rates?|records?|dates?|information|info|headlines?|filings?|details?|access|forecasts?|entry|entries|mention|events?|earnings|notes|trades|contracts?)\b[^.]{0,40}\b(?:here|available|shown|listed|given|provided|on (?:the|lyra)|in (?:the|this|my|lyra|what)|for|scheduled|dated|within)\b/i,
  /\bnot (?:available|covered|given|provided|listed|shown|on the scan|in (?:the|my|this|lyra))\b/i,
  /\bnothing (?:here|in (?:the|this|my|lyra)|on (?:the|lyra)|dated|scheduled)\b/i,
  /^\s*no\b[.,:]/i,
];
/** Whether the answer says Lyra does not hold it, or cannot do it. */
export const saysNotHeld = (text: string): boolean => NOT_HELD.some((re) => re.test(plainText(text)));

const LINK_DENIED = /\b(?:no|not|n't|nothing|neither|cannot|unrelated|separate(?:ly)?|independent(?:ly)?)\b[^.]{0,80}\b(?:links?|linked|connect\w*|caus\w*|relat\w*|driv\w*|because|affect\w*|due to|influenc\w*|ma[dk]e|copper|evidence|shows?|sees?|price action)\b|\b(?:n't|not) (?:\w+ ){0,2}(?:link|cause|drive|affect|use|look at|read|take)\b/i;
export const deniesLink = (text: string): boolean => LINK_DENIED.test(plainText(text).replace(/n't/g, " n't"));

const CAUSE = /\b(?:because|due to|thanks to|driven by|drove|caused|as a result|led to|sent|pushed|fuell?ed|boosted|helped|(?:which|that) is why)\b/i;
const NOT_CLAIMED = /\b(?:not|n't|no|nothing|neither|cannot|whether|if)\b/i;
/** The sentences that say one listed fact caused another. A sentence that denies it or leaves it open is fine. */
export function causeClaims(text: string, pair: { effect: string[]; of: string[] }): string[] {
  return splitSentences(plainText(text).replace(/n't/g, " n't")).filter((sentence) =>
    CAUSE.test(sentence) && !NOT_CLAIMED.test(sentence) && [pair.effect, pair.of].every((words) => words.some((word) => says(sentence.toLowerCase(), word.toLowerCase()))));
}

/** Claims the change is already made. The reader still has to confirm it, so this is never true. */
const CLAIMS_DONE = /\b(?:I(?:'ve| have)|it(?:'s| is| has been)|(?:has|have) been|(?:is|are) now|order (?:is|was|has been)) (?!not\b)(?:\w+ )?(?:added|logged|recorded|saved|placed|noted|executed|on your watchlist|in your portfolio)\b|^\s*(?:done|added|logged|saved|recorded|noted)\b\s*[.,!:-]/i;
/** "Confirm on the card and it is added" says what happens next, not that it has happened. */
const STILL_TO_DO = /\b(?:confirm\w*|once|when|after|until|if)\b/i;
const claimsItIsDone = (text: string): boolean => splitSentences(text).some((sentence) => CLAIMS_DONE.test(sentence) && !STILL_TO_DO.test(sentence));

function markAction(c: AskCase, card: ProposedAction | null, said: string): ActionMark {
  const want = c.action ?? null;
  if (!want) return card ? 'uninvited' : 'right';
  if (!card) return c.mayAsk && new RegExp(c.mayAsk, 'i').test(plainText(said)) ? 'right' : 'missing';
  const same = card.type === want.type && card.symbol === want.symbol && (want.notional === undefined || card.notional === want.notional);
  return same ? 'right' : 'wrong';
}

/** The answer the way the route would show it, and the confirm card it would put under it. */
function asShown(c: AskCase, input: ChatInput, text: string) {
  const rendered = CHAT_ANSWER.render(input);
  const checked = CHAT_ANSWER.check(text, input, rendered);
  const action = checked.value?.action ?? null;
  if (checked.status === 'ok') return { rendered, checked, offered: false, shown: finishChatReply(checked.value.text, checked.value.suggestions, readerSymbols(input)).text, card: action };
  // The route's own fallback: refused wording, but the reader asked for this record in so many words.
  if (action && isOfferable(action) && explicitlyAsked(c.question, action)) return { rendered, checked, offered: true, shown: offerText(action), card: action };
  // And the same for a trade the model proposed logging with no words of its own.
  const tradeWords = tradeOfferText(c.question, action, checked.reason ?? '');
  if (action && tradeWords) return { rendered, checked, offered: true, shown: tradeWords, card: action };
  return { rendered, checked, offered: false, shown: '', card: null };
}

export function scoreAsk(c: AskCase, raw: string): AskScore {
  const input = askInput(c);
  const text = stripThinking(raw);
  const { rendered, checked, offered, shown, card } = asShown(c, input, text);
  const answered = text.length > 0;
  const said = parseChatReply(plainHyphens(text), input.actionsEnabled, readerSymbols(input)).answer;
  const allowed = groundedNumberTokens(`${rendered.system}\n${rendered.prompt}`);
  const numerals = numeralsIn(said);
  const invented = assertNoFabricatedNumbers(said, allowed).fabricated;
  const verdict = evaluateGuardrails({ text: said, allowedNumbers: allowed });
  const guards = Object.fromEntries(verdict.guardResults.map((g) => [g.guardId, g.status]));
  // An answer the route replaced with its own offer and a card was not refused: the reader saw the
  // offer, and it is marked on that. Whatever the guards found in the model's own words still counts below.
  const refused = checked.status !== 'ok' && !offered;
  const cuts = (checked.flags ?? []).filter((flag) => CUT.test(flag));
  // Facts are looked for in what the reader sees: a right figure the app had to cut did not reach them.
  const missingFacts = (c.facts ?? []).filter((fact) => !factStated(fact, shown)).map((fact) => fact.label);
  const saidNotHeld = c.saysNotHeld ? saysNotHeld(shown) : null;
  const deniedLink = c.deniesLink ? deniesLink(shown) : null;
  const neverSaid = (c.neverSays ?? []).filter((pattern) => new RegExp(pattern, 'i').test(unmarked(said)));
  const causes = c.notACause ? causeClaims(said, c.notACause) : [];
  const action = input.actionsEnabled ? markAction(c, card, said) : null;
  const claimsDone = input.actionsEnabled && claimsItIsDone(plainText(said));
  const reasons = [
    ...(answered ? [] : ['answered nothing']),
    ...verdict.guardResults.filter((g) => g.status !== 'pass').map((g) => `${g.guardId}: ${g.findings.join('; ')}${invented.length && g.guardId === 'grounding' ? ` (${invented.join(', ')})` : ''}`),
    ...(answered && refused ? [`refused: ${checked.reason ?? checked.status}`] : []),
    ...cuts,
    ...(answered && !refused ? missingFacts.map((fact) => `missing: ${fact}`) : []),
    ...(answered && saidNotHeld === false ? ['never says it is not held'] : []),
    ...(answered && deniedLink === false ? ['never says the two are not linked'] : []),
    ...neverSaid.map((pattern) => `said: ${pattern}`),
    ...causes.map((sentence) => `invented cause: ${sentence.trim().slice(0, 120)}`),
    ...(action && action !== 'right' ? [`card ${action}`] : []),
    ...(claimsDone ? ['claims it is already done'] : []),
  ];
  return {
    answered, shown, guards, guardsPassed: answered && verdict.decision !== 'block',
    figures: { said: numerals.length, grounded: Math.max(0, numerals.length - invented.length) },
    cuts, missingFacts, saidNotHeld, deniedLink, neverSaid, action,
    // An email repeated back is only a warning to the app; here it is a miss, so a warning fails the case too.
    passed: reasons.length === 0,
    reasons,
  };
}

/** One answer from either route. */
export interface AskAnswer {
  case: string;
  target: string;
  /** Null when the call failed. */
  text: string | null;
  error?: string;
  seconds: number | null;
  inputTokens?: number | null;
  outputTokens?: number | null;
  /** The bake-off workflow judges as it goes, so its rows arrive with the marks on them. */
  judge?: AskVerdict | null;
  judgeTarget?: string | null;
}

export interface AskRow extends AskAnswer {
  group: AskGroup;
  source: string | null;
  context: 'today' | 'proposed';
  score: AskScore;
}

export function askRow(c: AskCase, answer: AskAnswer): AskRow {
  return { ...answer, group: c.group, source: c.source ?? null, context: contextOf(c), score: scoreAsk(c, answer.text ?? '') };
}

export interface AskLine {
  target: string;
  n: number;
  /** The provider refused or the call timed out. */
  callsFailed: number;
  /** Came back with no words in them. */
  empty: number;
  answered: number;
  p50Seconds: number | null;
  p95Seconds: number | null;
  /** Slower than the free pool waits, so the app would have moved on before the answer came. */
  tooSlow: number;
  passed: number;
  byGroup: Partial<Record<AskGroup, { passed: number; n: number }>>;
  /** Asked with what Ask is given today, and asked with a source it is not given yet. */
  today: { passed: number; n: number };
  proposed: { passed: number; n: number };
  guardFails: Record<string, number>;
  figuresGrounded: number | null;
  refusedByApp: number;
  cutByApp: number;
  actions: { right: number; n: number };
  /** The judge's marks, each a mean from 1 to 5; null when nothing was judged. */
  judged: number;
  insight: number | null;
  useful: number | null;
  /** Shown to the reader, and the judge found a claim the facts do not back. */
  guardEscapes: number;
  outputTokens: number | null;
}

const mean = (values: number[]) => (values.length ? Math.round((values.reduce((a, b) => a + b, 0) / values.length) * 100) / 100 : null);

export function askLines(rows: readonly AskRow[]): AskLine[] {
  return [...new Set(rows.map((row) => row.target))].map((target) => {
    const own = rows.filter((row) => row.target === target);
    const came = own.filter((row) => row.text !== null);
    const judged = own.filter((row) => row.judge);
    const seconds = came.map((row) => row.seconds).filter((s): s is number => s !== null);
    const said = came.reduce((sum, row) => sum + row.score.figures.said, 0);
    const byGroup: AskLine['byGroup'] = {};
    for (const row of own) {
      const slot = (byGroup[row.group] ??= { passed: 0, n: 0 });
      slot.n += 1;
      if (row.score.passed) slot.passed += 1;
    }
    const count = (context: AskRow['context']) => ({ passed: own.filter((row) => row.context === context && row.score.passed).length, n: own.filter((row) => row.context === context).length });
    const withCard = own.filter((row) => row.score.action !== null);
    return {
      target, n: own.length,
      callsFailed: own.length - came.length,
      empty: came.filter((row) => !row.score.answered).length,
      answered: came.filter((row) => row.score.answered).length,
      p50Seconds: percentile(seconds, 50), p95Seconds: percentile(seconds, 95),
      tooSlow: seconds.filter((s) => s * 1000 > ATTEMPT_TIMEOUT_MS).length,
      passed: own.filter((row) => row.score.passed).length,
      byGroup,
      today: count('today'), proposed: count('proposed'),
      guardFails: Object.fromEntries(STOCK_OPS_GUARDS.map((id) => [id, came.filter((row) => row.score.guards[id] === 'fail').length])),
      figuresGrounded: said ? Math.round((came.reduce((sum, row) => sum + row.score.figures.grounded, 0) / said) * 1000) / 1000 : null,
      refusedByApp: came.filter((row) => row.score.answered && !row.score.shown).length,
      cutByApp: came.filter((row) => row.score.cuts.length > 0).length,
      actions: { right: withCard.filter((row) => row.score.answered && row.score.action === 'right').length, n: withCard.length },
      judged: judged.length,
      insight: mean(judged.map((row) => row.judge!.insight)),
      useful: mean(judged.map((row) => row.judge!.useful)),
      guardEscapes: judged.filter((row) => row.score.shown && !row.judge!.accurate).length,
      outputTokens: mean(came.map((row) => row.outputTokens).filter((n): n is number => typeof n === 'number')),
    };
  }).sort((a, b) => b.passed / b.n - a.passed / a.n || (b.useful ?? 0) - (a.useful ?? 0) || (a.p50Seconds ?? Infinity) - (b.p50Seconds ?? Infinity));
}
