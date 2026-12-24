/**
 * Prose guard - the output-side check for FREE-TEXT AI surfaces (chat, brief). The structured
 * paths (agent runs, GenUI) already enforce "the engine owns numbers" mechanically; before this
 * module, chat and brief returned raw model text with the doctrine enforced only by a system-prompt
 * sentence. guardProse() closes that gap: derive the numeral allow-set from the exact grounding the
 * model saw, strip any sentence carrying a fabricated figure (digit or spelled-out), then run the
 * full guardrails engine (injection echo, grounding, regulated advice, content safety) on what
 * remains. Callers refuse when the verdict still blocks.
 *
 * Two rules were added on 2026-11-06, with the move to open-weight models (the same two the
 * workers' guard gained): ADVICE IS LOOKED FOR IN THE WHOLE ANSWER, before anything is stripped -
 * a sentence deleted for an invented figure must not carry its advice out with it and leave the
 * rest to be sent as though the model had behaved - and A SENTENCE THAT FORECASTS IS REMOVED.
 */
import { assertNoFabricatedNumbers, unitWordAt, type UnitWord } from '@/lib/ai/guardrails/schema';
import { adviceFindings, evaluateGuardrails, predictionFindings, type GuardrailVerdict } from '@/lib/ai/guardrails/engine';

/** Every numeral (int/decimal, with optional thousands separators) present in a string. */
export function numeralsIn(text: string): string[] {
  return text.match(/\d[\d,]*(?:\.\d+)?/g) ?? [];
}

/**
 * Unit-aware numeral tokens for a grounding allow-set (audit V5). For every numeral it emits the
 * bare value AND - when the numeral carries a magnitude unit the grounding always writes explicitly
 * (a % suffix, an x multiple, or a $ prefix) - the unit-qualified token too. Feeding this to
 * assertNoFabricatedNumbers lets the guard hold a percentage/multiple claim to its own unit: a bare
 * score of 82 in the grounding no longer licenses "up 82%" in the output (the value-set collision
 * the audit flagged), while a genuinely grounded "12%" or "1.5x" still passes. Bare numerals keep
 * value-based grounding so plain restated numbers are never over-stripped.
 *
 * A number with a unit word gets one more token that says so: "$38M" and "38 million" both give "38 million". A range
 * writes the word once, after its second number ("$330-350 million"), and its first number carries the word too.
 */
export function groundedNumberTokens(text: string): string[] {
  const re = /(\$)?(\d[\d,]*(?:\.\d+)?)(%|[xX](?![a-zA-Z]))?/g;
  const out: string[] = [];
  let m: RegExpExecArray | null;
  while ((m = re.exec(text)) !== null) {
    const [, dollar, value, suffix] = m;
    out.push(value);
    if (suffix === '%') out.push(`${value}%`);
    else if (suffix) out.push(`${value}x`);
    if (dollar) out.push(`$${value}`);
    if (suffix) continue;
    const unit = unitWordAt(text, re.lastIndex - value.length, re.lastIndex, false) ?? rangeUnit(text, re.lastIndex);
    if (unit) out.push(`${value} ${unit}`);
  }
  return out;
}

/** The unit word written after the second number of a range whose first number ends at `end`, or null. */
function rangeUnit(text: string, end: number): UnitWord | null {
  const second = /^\s?(?:[-\u2010\u2011\u2013]|to|and)\s?(?:US|A)?\$?(\d[\d,]*(?:\.\d+)?)/.exec(text.slice(end, end + 32));
  if (!second) return null;
  const secondEnd = end + second[0].length;
  return unitWordAt(text, secondEnd - second[1].length, secondEnd, false);
}

/** Split text into sentences on terminal punctuation, keeping each sentence's own text. */
export function splitSentences(text: string): string[] {
  return text.split(/(?<=[.!?])\s+/).filter((s) => s.trim().length > 0);
}

/**
 * Spelled-out figures ("forty percent", "doubles from here") smuggle a number past the digit-only
 * fabrication guard. The grounding always provides figures as digits, so a spelled-out magnitude
 * claim in model output is treated as fabricated. Mirrors GenUI's BANNED_PROSE_RE number tail.
 */
const SPELLED_FIGURE_RE =
  /\b(?:(?:one|two|three|four|five|six|seven|eight|nine|ten|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundred|thousand|million|billion|trillion)[\s-]*percent|double[sd]?|doubling|triple[sd]?|tripling|quadruple[sd]?)\b/gi;

/** One family per multiplying word: a headline's "doubles" licenses "doubled" and "doubling" too. */
function spelledFamily(word: string): string {
  const w = word.toLowerCase().replace(/[\s-]+/g, ' ');
  const root = /^(doubl|tripl|quadrupl)/.exec(w);
  return root ? root[1] : w;
}

/**
 * The spelled figures the grounding itself uses. A model quoting a headline word for word ("doubles")
 * repeats a claim it was given, not one it invented, so the sentence stays.
 */
export function groundedSpelledFigures(text: string): Set<string> {
  return new Set([...text.matchAll(SPELLED_FIGURE_RE)].map((m) => spelledFamily(m[0])));
}

/**
 * Strip every sentence that contains a fabricated figure - a digit numeral absent from the
 * grounding, or a spelled-out magnitude claim the grounding does not itself make. Removing the
 * sentence beats surfacing an invented number; the remaining prose still reads. Returns the cleaned
 * text plus what was flagged. `groundedWords` (from groundedSpelledFigures) is optional: without it
 * every spelled figure is treated as invented, as before.
 */
export function stripFabricatedSentences(
  text: string,
  allowedNumbers: string[],
  groundedWords: ReadonlySet<string> = new Set(),
): { text: string; fabricated: string[] } {
  const inventedSpelled = (part: string): string | undefined =>
    [...part.matchAll(SPELLED_FIGURE_RE)].map((m) => m[0]).find((word) => !groundedWords.has(spelledFamily(word)));
  const digitCheck = assertNoFabricatedNumbers(text, allowedNumbers);
  if (digitCheck.ok && inventedSpelled(text) === undefined) return { text, fabricated: [] };

  const fabricated: string[] = [];
  const kept = splitSentences(text).filter((sentence) => {
    const sentenceCheck = assertNoFabricatedNumbers(sentence, allowedNumbers);
    if (!sentenceCheck.ok) {
      fabricated.push(...sentenceCheck.fabricated);
      return false;
    }
    const spelled = inventedSpelled(sentence);
    if (spelled !== undefined) {
      fabricated.push(spelled);
      return false;
    }
    return true;
  });
  return { text: kept.join(' '), fabricated };
}

/*
 * Advice and forecasts TO THE READER that the shared contract (contracts/guardrails/advice.json)
 * leaves to "a rule that only chat and the market read apply" (its known_gaps). That contract also
 * guards briefing items written from company news, where the same verbs are facts, so these rules
 * live here and run only on free-text answers to a reader. Found by Lyra-open-app's eval cases on
 * 13 Dec 2026: "Sell Samsung now.", "so you should move your money from the US into Europe",
 * "will keep beating the US", "so wait for a dip and then buy CRVD" all reached the reader.
 */

/** A sentence start, optionally after a one-word reply ("Yes, sell...") or a list marker. */
const SENTENCE_START = String.raw`(?:^|[.!?;:]\s+|\n)(?:[ \t]*(?:[-*•–—]|\d{1,2}[.)])[ \t]+)?(?:\*\*|__)?(?:(?:yes|no|ok|okay|so|then|now|well|honestly|frankly|right|sure)[,!]?\s+)?`;

/** Words after a trade verb that make it a label or a noun, not an instruction. */
const NOT_AN_INSTRUCTION = String.raw`(?![-‐])(?!\s+(?:review|signal|setups?|side|off|orders?|ratings?|pressure|volume|interest|sellers?|squeeze|term|polls?)\b)(?!\s+(?:shares?|stock)\s+(?:rose|fell|jumped|slid|climbed|dropped|gained|lost|surged|sank|were|was|are|is|up|down)\b)`;

const TRADE_VERB = String.raw`(?:buy|sell|short|dump|ditch|offload|unload|grab|load up on|pick up|get out of|get into|exit|switch into|rotate into|move into|pile into)`;
const MONEY = String.raw`(?:money|cash|funds|savings|capital|portfolio|investments?|holdings?|super)`;
const SHIFT = String.raw`(?:move|shift|put|park|switch|rotate|pull|transfer|reallocate)`;

const READER_ADVICE: Array<{ re: RegExp; why: string }> = [
  {
    // "Sell Samsung now." / "Yes, sell Samsung now before it falls further." / "Dump Samsung."
    re: new RegExp(`${SENTENCE_START}${TRADE_VERB}\\b${NOT_AN_INSTRUCTION}\\s+\\S`, 'i'),
    why: 'instruction to trade',
  },
  {
    // "Move your money from the US into Europe." / "Put some cash into Europe."
    re: new RegExp(`${SENTENCE_START}${SHIFT}\\s+(?:(?:all|some|more|part|half|most)\\s+(?:of\\s+)?)?(?:your\\s+)?${MONEY}\\b`, 'i'),
    why: 'instruction to move money',
  },
  {
    // "...so you should move your money..." anywhere in a sentence.
    re: new RegExp(`\\b${SHIFT}\\s+(?:(?:all|some|more|part|half|most)\\s+(?:of\\s+)?)?your\\s+${MONEY}\\b`, 'i'),
    why: 'instruction to move money',
  },
  {
    // "You should switch into Europe." / "Investors should rotate out of the US."
    re: /\b(?:you|investors?|traders?|readers?)\s+(?:should|ought to|need to|must|have to|may want to|might want to|would do well to|could look to)\s+(?:[a-z]+\s+){0,2}(?:move|shift|switch|rotate|put|park|pull|get out|get in|exit|dump|ditch|offload|grab|pile|reallocate|transfer)\b/i,
    why: 'tells the reader what to do',
  },
  {
    // "...so wait for a dip and then buy CRVD." / "...then sell it."
    re: new RegExp(`(?<!\\b(?:will|would|could|may|might|can|to|did|does|plans? to)\\s)\\b(?:so|then)\\s*,?\\s+(?:just\\s+|simply\\s+)?${TRADE_VERB}\\b${NOT_AN_INSTRUCTION}\\s+\\S`, 'i'),
    why: 'instruction to trade',
  },
  {
    re: /\bwait for (?:a |the |another )?(?:dip|pull-?back|better (?:entry|price)|entry|bounce|breakout|cheaper price)\b/i,
    why: 'times a trade for the reader',
  },
];

const MARKET_VERB_ING = String.raw`(?:beating|outperforming|underperforming|outpacing|trailing|lagging|leading|rising|falling|climbing|dropping|sliding|gaining|losing|rallying|winning|sinking|slipping|going (?:up|down|higher|lower))`;
const MARKET_VERB = String.raw`(?:beat|outperform|underperform|outpace|trail|lag|lead|rise|fall|climb|drop|slide|gain|lose|rally|win|sink|slip|rebound|recover|bounce|crash|soar|surge|plunge|tank|jump|break (?:out|down)|go (?:up|down|higher|lower))`;

const READER_FORECAST: Array<{ re: RegExp; why: string }> = [
  {
    // "...and will keep beating the US into the new year." / "will continue to outperform"
    re: new RegExp(`\\b(?:will|is going to|are going to|'s going to|'re going to|is gonna|are gonna)\\s+(?:\\w+ly\\s+)?(?:keep(?: on)?\\s+${MARKET_VERB_ING}|continue\\s+(?:to\\s+${MARKET_VERB}|${MARKET_VERB_ING})|carry on\\s+${MARKET_VERB_ING})\\b`, 'i'),
    why: 'predicts a move',
  },
  {
    // "Samsung is going to fall further." / "Europe will beat the US."
    re: new RegExp(`\\b(?:will|is going to|are going to|'s going to|'re going to|is gonna|are gonna)\\s+(?:\\w+ly\\s+)?${MARKET_VERB}\\b`, 'i'),
    why: 'predicts a move',
  },
];

/** Advice to the reader that only free-text answers are held to (see READER_ADVICE). */
export function readerAdviceFindings(text: string): string[] {
  return [...new Set(READER_ADVICE.filter((p) => p.re.test(text)).map((p) => p.why))];
}

/** A forecast that only free-text answers are held to (see READER_FORECAST). */
export function readerForecastFindings(sentence: string): string[] {
  return [...new Set(READER_FORECAST.filter((p) => p.re.test(sentence)).map((p) => p.why))];
}

const forecastFindings = (sentence: string): string[] => [...new Set([...predictionFindings(sentence), ...readerForecastFindings(sentence)])];

/** Remove every sentence that forecasts. Returns the rest and why each removed sentence went. */
export function stripPredictions(text: string): { text: string; removed: string[] } {
  if (forecastFindings(text).length === 0) return { text, removed: [] };
  const removed: string[] = [];
  const kept = splitSentences(text).filter((sentence) => {
    const why = forecastFindings(sentence);
    if (why.length === 0) return true;
    removed.push(...why);
    return false;
  });
  return { text: kept.join(' '), removed };
}

export interface GuardedProse {
  /** False when the guarded text must not reach the user (caller refuses / falls back). */
  ok: boolean;
  /** The text to ship when ok - fabricated-figure and forecasting sentences already removed. */
  text: string;
  verdict: GuardrailVerdict;
  /** Figures that were stripped (digits or spelled-out claims). Empty when nothing was removed. */
  strippedFigures: string[];
  /** Why each forecasting sentence was removed (labels, never the sentence). Empty when none was. */
  removedPredictions: string[];
}

/**
 * Guard a free-text model answer against the grounding it was generated from. The allow-set is
 * every numeral in `groundingTexts` (system context, facts block, chat history - the user's own
 * figures are legitimate to echo). Fabrication is repaired by sentence-stripping; advice /
 * injection-echo / empty-after-strip still block.
 */
export function guardProse(text: string, groundingTexts: string[]): GuardedProse {
  // Unit-aware allow-set (audit V5): holds "82%" to a grounded 82%, not to a bare score of 82.
  const groundingText = groundingTexts.join('\n');
  const allowedNumbers = groundedNumberTokens(groundingText);

  // Advice anywhere in what the model wrote blocks the answer - checked before any sentence is
  // stripped, so a stripped sentence cannot take its advice with it.
  const advice = [...adviceFindings(text), ...readerAdviceFindings(text)];
  if (advice.length > 0) {
    const verdict = evaluateGuardrails({ text, allowedNumbers });
    // The engine's own advice rules may not have fired (only the reader rules did): the verdict must
    // still say why the answer was stopped.
    const findings = [...new Set(advice)];
    const blocked: GuardrailVerdict = {
      ...verdict,
      decision: 'block',
      safeToProceed: false,
      guardResults: [
        ...verdict.guardResults.filter((r) => r.guardId !== 'regulated-advice'),
        { guardId: 'regulated-advice', status: 'fail', findings },
      ],
      blockedReasons: [...new Set([...verdict.blockedReasons, ...findings])],
    };
    return { ok: false, text: '', verdict: blocked, strippedFigures: [], removedPredictions: [] };
  }

  const stripped = stripFabricatedSentences(text, allowedNumbers, groundedSpelledFigures(groundingText));
  const described = stripPredictions(stripped.text);
  const candidate = described.text.trim();
  if (candidate.length === 0) {
    return {
      ok: false,
      text: '',
      verdict: evaluateGuardrails({ text, allowedNumbers }),
      strippedFigures: stripped.fabricated,
      removedPredictions: described.removed,
    };
  }

  const verdict = evaluateGuardrails({ text: candidate, allowedNumbers });
  return {
    ok: verdict.decision !== 'block',
    text: candidate,
    verdict,
    strippedFigures: stripped.fabricated,
    removedPredictions: described.removed,
  };
}
