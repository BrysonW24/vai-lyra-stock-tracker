/**
 * Output-side guardrails: schema validation, citation enforcement, and
 * fabricated-number detection. [AI-SEC-04]
 *
 * Model output is untrusted until it passes these gates. validateAgentOutput
 * checks the payload against the agent's registry schema (strict objects, so
 * order-shaped fields injected into a trade_readiness payload fail here) and
 * enforces the agent's citation requirement. assertNoFabricatedNumbers catches
 * the most dangerous hallucination class in a finance product: numerals that do
 * not exist in the evidence the model was given.
 *
 * Pure functions, no I/O - everything here is unit-testable in isolation.
 */
import { AGENT_REGISTRY } from '../agents/registry';
import type { AiAgentName } from '../policy';

export interface ValidationResult {
  ok: boolean;
  errors: string[];
}

/**
 * Validate an agent's raw output payload against its registered Zod schema.
 * Also enforces at least one citation when the agent's definition requires it.
 */
export function validateAgentOutput(agentName: AiAgentName, payload: unknown): ValidationResult {
  const definition = AGENT_REGISTRY[agentName];
  const errors: string[] = [];

  const parsed = definition.outputSchema.safeParse(payload);
  if (!parsed.success) {
    for (const issue of parsed.error.issues) {
      const path = issue.path.length > 0 ? issue.path.join('.') : '(root)';
      errors.push(`${path}: ${issue.message}`);
    }
  }

  if (definition.requiresCitations) {
    const citationCheck = enforceCitations(payload, 1);
    if (!citationCheck.ok) errors.push(...citationCheck.errors);
  }

  return { ok: errors.length === 0, errors };
}

/**
 * Require a payload to carry at least minCitations non-empty string citations
 * in a top-level `citations` array. Fail-closed on any unexpected shape.
 */
export function enforceCitations(payload: unknown, minCitations = 1): ValidationResult {
  if (typeof payload !== 'object' || payload === null || Array.isArray(payload)) {
    return { ok: false, errors: ['citations: payload is not an object, citations cannot be verified'] };
  }
  const raw = (payload as Record<string, unknown>).citations;
  if (!Array.isArray(raw)) {
    return { ok: false, errors: ['citations: missing or not an array'] };
  }
  const valid = raw.filter((c): c is string => typeof c === 'string' && c.trim().length > 0);
  if (valid.length < minCitations) {
    return { ok: false, errors: [`citations: expected at least ${minCitations}, found ${valid.length}`] };
  }
  return { ok: true, errors: [] };
}

/** Normalise a numeral string to a canonical numeric form ("1,200.50" -> "1200.5"). */
function normaliseNumeral(raw: string): string {
  const stripped = raw.replace(/,/g, '');
  const value = Number(stripped);
  return Number.isFinite(value) ? String(value) : stripped;
}

/**
 * Match a numeral with its magnitude unit, if any: an optional $ prefix and an optional % suffix or
 * x multiple (a standalone x, not the leading letter of a word). The unit is what makes a numeral a
 * FIELD-SPECIFIC claim - "82%" is a different assertion from a bare score of 82 - and the grounding
 * always writes percentages with % and multiples with x, so the unit is safe to hold the output to.
 */
const UNIT_NUMERAL_RE = /(\$)?(\d[\d,]*(?:\.\d+)?)(%|[xX](?![a-zA-Z]))?/g;

/** What a unit word multiplies the number before it by. */
const SCALE = { thousand: 1e3, million: 1e6, billion: 1e9, trillion: 1e12 } as const;
export type UnitWord = keyof typeof SCALE;

const SHORT_FORMS: Record<string, UnitWord> = {
  k: 'thousand',
  m: 'million', mn: 'million', mln: 'million',
  b: 'billion', bn: 'billion', bln: 'billion',
  t: 'trillion', tn: 'trillion', trn: 'trillion',
};

/** After a number: "1.2 billion", "1.2-billion", "**1.2** billion", "1.2bn". Models also write a hyphen that does not break. */
const UNIT_WORD_RE = /^[*_]{0,2}[\s\u2010\u2011-]{0,2}(thousand|million|billion|trillion|mln|bln|trn|bn|mn|tn)s?\b/i;
/** A single letter: glued ("$40M", "20k"), or one space away beside a currency ("$58 m"). Not "10b5-1", the insider trading plan. */
const UNIT_LETTER_RE = /^(\s?)([kmbt])(?!\w|-\d)/i;
const CURRENCY_BEFORE_RE = /(?:[$\u20ac\u00a3\u00a5]|\b(?:USD|AUD|CAD|GBP|EUR|JPY|HKD))\s?$/i;
/** With no currency beside them these are names, not thousands: the 10-K, 8-K, 6-K and 11-K filings, and a 401k. */
const NAMED_K = new Set(['6', '8', '10', '11', '401']);

/**
 * The unit word that belongs to the number at [start, end) of a text, or null.
 *
 * `certain` is for what a model wrote, where a wrong reading would cost a true sentence: with no currency beside it
 * "30m" could be minutes and "10K" is the filing. Evidence is read the loose way, which can only let a figure stay.
 */
export function unitWordAt(text: string, start: number, end: number, certain: boolean): UnitWord | null {
  const after = text.slice(end, end + 16);
  const word = UNIT_WORD_RE.exec(after)?.[1].toLowerCase();
  if (word) return SHORT_FORMS[word] ?? (word as UnitWord);
  const [, space, letter] = UNIT_LETTER_RE.exec(after) ?? [];
  if (!letter) return null;
  const money = CURRENCY_BEFORE_RE.test(text.slice(Math.max(0, start - 5), start));
  if (space && !money) return null;
  if (certain && !money) {
    if (letter === 'm' || letter === 't') return null;
    if (letter.toLowerCase() === 'k' && NAMED_K.has(text.slice(start, end))) return null;
  }
  return SHORT_FORMS[letter.toLowerCase()];
}

/** 38 and "million" as 38000000. Kept to 12 figures, since 1.1 * 1e6 does not come out as exactly 1100000. */
function amountOf(value: string, unit: UnitWord): number {
  return Number((Number(value.replace(/,/g, '')) * SCALE[unit]).toPrecision(12));
}

/** Every amount an allow-set holds: "38 million" (as groundedNumberTokens writes it) and "38,000,000" are the same one. */
function amountsIn(allowedNumbers: string[]): { amounts: Set<number>; saysUnits: boolean } {
  const amounts = new Set<number>();
  let saysUnits = false;
  for (const token of allowedNumbers) {
    const scaled = /^([\d.,]+) (thousand|million|billion|trillion)$/.exec(token);
    if (scaled) saysUnits = true;
    const amount = scaled ? amountOf(scaled[1], scaled[2] as UnitWord) : Number(token.replace(/,/g, ''));
    if (Number.isFinite(amount)) amounts.add(amount);
  }
  return { amounts, saysUnits };
}

/** True if any allow-set entry carries a magnitude unit (a % or x suffix). */
function setHasUnitTokens(allowed: Set<string>): boolean {
  for (const a of allowed) if (a.endsWith('%') || a.endsWith('x')) return true;
  return false;
}

export interface FabricationCheckResult {
  ok: boolean;
  /** Numerals (as written in the output) that are absent from the allowed evidence set. */
  fabricated: string[];
}

/**
 * Flag every numeral in outputText that is not present in the allowed evidence set.
 *
 * Bare numerals are value-based after normalisation, so "1,200.50" in evidence covers "1200.5" in
 * output (and a $-prefixed figure is checked on its value, since currency rounding is legitimate).
 *
 * Numerals carrying a magnitude unit (% or x) are held to that unit (audit V5): "up 82%" is grounded
 * only if "82%" itself is in the evidence, so a bare score of 82 elsewhere no longer licenses a
 * fabricated 82% return claim - the exact value-set collision the audit flagged. To stay safe for
 * bare-only callers (a grounding block with no unit tokens at all), unit checking falls back to the
 * value-based rule when the allow-set contains no unit tokens, so no legitimate figure is over-stripped.
 *
 * A number with a unit word (thousand, million, billion, trillion, or a short form) is held to the number AND the
 * unit (24 Dec 2026): "$38 billion" said of a $38 million award passed, because a 38 was in the evidence. The number
 * must be there, as before, and so must the amount, with its unit word or in full ("38,000,000"). So this rule only
 * ever cuts more than the one before it. It has the same fall-back, for an allow-set with no unit of any kind in it.
 *
 * The allow-set should be built with groundedNumberTokens (prose.ts), which emits both the bare and
 * the unit-qualified form of each grounding numeral. Pure - exported for direct unit testing.
 */
export function assertNoFabricatedNumbers(outputText: string, allowedNumbers: string[]): FabricationCheckResult {
  const allowed = new Set(allowedNumbers.map(normaliseNumeral));
  const hasUnits = setHasUnitTokens(allowed);
  const { amounts, saysUnits } = amountsIn(allowedNumbers);

  const fabricated: string[] = [];
  const re = new RegExp(UNIT_NUMERAL_RE);
  let m: RegExpExecArray | null;
  while ((m = re.exec(outputText)) !== null) {
    const [written, , value, suffix] = m;
    let raw = written;
    let grounded: boolean;
    if (suffix === '%' || (suffix && (suffix === 'x' || suffix === 'X'))) {
      const unit = suffix === '%' ? '%' : 'x';
      const unitKey = normaliseNumeral(`${value}${unit}`);
      // Strict unit match when the grounding actually carries units; otherwise fall back to value.
      grounded = allowed.has(unitKey) || (!hasUnits && allowed.has(normaliseNumeral(value)));
    } else {
      grounded = allowed.has(normaliseNumeral(value));
      const unit = grounded && (hasUnits || saysUnits) ? unitWordAt(outputText, re.lastIndex - value.length, re.lastIndex, true) : null;
      if (unit && !amounts.has(amountOf(value, unit))) {
        grounded = false;
        raw = `${written} ${unit}`;
      }
    }
    if (!grounded && !fabricated.includes(raw)) fabricated.push(raw);
  }
  return { ok: fabricated.length === 0, fabricated };
}
