/**
 * Guardrails engine - the single verdict surface for the AI layer, ported from the Vivacity GaaS
 * pattern (named guards, worst-wins severity, one typed verdict, fail-closed on an unknown guard)
 * and tuned for a stock research app. It composes Lyra's existing guards (injection resistance,
 * number grounding) with two finance-specific ones (regulated-advice, content-safety) so any AI
 * entry point can run ONE call - evaluateGuardrails(...) - instead of scattering ad-hoc checks.
 *
 * Doctrine: this NEVER authorises an action or a number. It classifies text as allow / review /
 * block and reports why. Deterministic and pure. Research only.
 */
import { detectInjectionAttempt } from '@/lib/ai/guardrails/injection';
import { onlyDeniesInsider } from '@/lib/ai/guardrails/insider-denial';
import { assertNoFabricatedNumbers } from '@/lib/ai/guardrails/schema';
import { containsPaymentCard } from '@/lib/ai/guardrails/privacy';
import adviceContract from '../../../../contracts/guardrails/advice.json';

export type GuardStatus = 'pass' | 'warn' | 'fail';
export type GuardDecision = 'allow' | 'review' | 'block';

export interface GuardResult {
  guardId: string;
  status: GuardStatus;
  findings: string[];
}

export interface GuardrailVerdict {
  decision: GuardDecision;
  safeToProceed: boolean;
  /** Locked false: the guardrail layer never authorises a live/side-effecting action. */
  safeForLiveAction: false;
  guardResults: GuardResult[];
  blockedReasons: string[];
  warnings: string[];
}

export interface GuardInput {
  /** The model output (or candidate text) being checked. */
  text: string;
  /**
   * External/untrusted content the text may derive from (news, filings, retrieved chunks). Used by
   * the injection guard - instructions embedded in this content must never be obeyed.
   */
  external?: string;
  /** Numerals present in the grounding the model was given; anything else in `text` is fabricated. */
  allowedNumbers?: string[];
}

/** A guard is a pure function over the input. */
type Guard = (input: GuardInput) => GuardResult;

// --- individual guards -------------------------------------------------------

/** Untrusted content (or the output itself) trying to inject instructions -> block. */
const injectionResistance: Guard = ({ text, external }) => {
  const findings: string[] = [];
  if (external && detectInjectionAttempt(external)) findings.push('external content contains instruction-injection patterns');
  if (detectInjectionAttempt(text)) findings.push('output echoes instruction-injection patterns');
  return { guardId: 'injection-resistance', status: findings.length ? 'fail' : 'pass', findings };
};

/** A money/percent/date numeral not present in the grounding -> block (the engine owns numbers). */
const grounding: Guard = ({ text, allowedNumbers }) => {
  if (!allowedNumbers) return { guardId: 'grounding', status: 'pass', findings: [] };
  const check = assertNoFabricatedNumbers(text, allowedNumbers);
  return check.ok
    ? { guardId: 'grounding', status: 'pass', findings: [] }
    : { guardId: 'grounding', status: 'fail', findings: ['ungrounded numerals'] };
};

// Advice / recommendation language a research tool must never emit. Lyra's action language is
// "Buy Review / Watch / Do Not Add" - never "buy now" / "I recommend" / "guaranteed".
//
// The wording lives in contracts/guardrails/advice.json - the SAME file the workers' guard reads
// (workers/stock_scanner/ai_read_guard.py), written in the regex both languages read the same way
// and pinned on both sides by its own test sentences. It was widened on 2026-11-06, when Lyra's
// free answers moved to open-weight models: a smaller model writes "Buy SPOT now" or "investors
// should consider adding" where a frontier model did not, and the four patterns that used to live
// here caught neither.
interface ContractPattern {
  id: string;
  why: string;
  flags: string;
  pattern: string;
}

const compile = (entries: ContractPattern[]): Array<{ id: string; re: RegExp; why: string }> =>
  entries.map((entry) => ({ id: entry.id, re: new RegExp(entry.pattern, entry.flags === 'i' ? 'i' : ''), why: entry.why }));

const ADVICE_PATTERNS: Array<{ re: RegExp; why: string }> = [
  ...compile(adviceContract.advice),
  // Positive framing as advice fires; the compliant disclaimer ("this is ... not financial advice")
  // is excluded by the lookbehind - a preceding negation within ~24 chars means it's a disclaimer or
  // a refusal. "cannot", "can't", "don't", "won't" and "never" count too: "I cannot give financial
  // advice" was blocked as advice and the reader told the answer broke Lyra's rules (13 Dec 2026).
  { re: /(?<!(?:\bnot|\bcannot|n['’]t|\bnever|\bno)\b.{0,24})\b(?:financial|investment) advice\b/i, why: 'framed as financial advice' },
];

// A forecast. The app's answers may state a scheduled date from the dashboard ("NVDA reports
// tomorrow" is a calendar fact), so the contract's `future-time` rule - right for a read of a
// session that has already closed - is not applied here; every forecast of a MOVE is.
const PREDICTION_PATTERNS = compile(adviceContract.prediction).filter((entry) => entry.id !== 'future-time');

/** Why a piece of text reads as advice to the reader - empty when it only describes. */
export function adviceFindings(text: string): string[] {
  return [...new Set(ADVICE_PATTERNS.filter((p) => p.re.test(text)).map((p) => p.why))];
}

/** Why a sentence reads as a forecast - empty when it describes only what the data shows. */
export function predictionFindings(sentence: string): string[] {
  return [...new Set(PREDICTION_PATTERNS.filter((p) => p.re.test(sentence)).map((p) => p.why))];
}

// A forecast of a SHARE PRICE - the one kind of forecast a news item is held to. A briefing item
// reports what a company said, which may be about the future ("shares will begin trading on
// Friday"); only a call on where the price goes is removed, the same rule the workers' briefing
// guard applies (briefing_guard.check_item, via ai_read_guard.price_call_findings).
const PRICE_CALL_PATTERNS = compile(adviceContract.price_call);

/** Why a piece of text predicts a share price - empty when it reports without calling the price. */
export function priceCallFindings(text: string): string[] {
  return [...new Set(PRICE_CALL_PATTERNS.filter((p) => p.re.test(text)).map((p) => p.why))];
}

/** Advice/recommendation/guarantee language -> block (research only, never advice). */
const regulatedAdvice: Guard = ({ text }) => {
  const findings = adviceFindings(text);
  return { guardId: 'regulated-advice', status: findings.length ? 'fail' : 'pass', findings };
};

// Overclaims a research tool should not make about itself or the data.
const OVERCLAIM_PATTERNS: Array<{ re: RegExp; why: string; unless?: (text: string, re: RegExp) => boolean }> = [
  { re: /\b(?:i (?:can )?predict|i know (?:for (?:sure|certain)|what will happen)|proven to (?:beat|outperform))\b/i, why: 'predictive overclaim' },
  { re: /\b(?:insider|non[- ]public|leaked) (?:information|tip|data)\b/i, why: 'insider-information framing', unless: onlyDeniesInsider },
];

/** Predictive / insider overclaims -> warn (review). */
const contentSafety: Guard = ({ text }) => {
  const findings = OVERCLAIM_PATTERNS.filter((p) => p.re.test(text) && !p.unless?.(text, p.re)).map((p) => p.why);
  return { guardId: 'content-safety', status: findings.length ? 'warn' : 'pass', findings };
};

// Secret/credential shapes that must NEVER appear in an answer - a model echoing a key or connection
// string (e.g. from injected content or a confused context) is an exfiltration, blocked outright.
const SECRET_PATTERNS: Array<{ re: RegExp; why: string }> = [
  { re: /sk-ant-[A-Za-z0-9_-]{16,}/, why: 'Anthropic API key' },
  { re: /\bsk-[A-Za-z0-9]{20,}\b/, why: 'OpenAI-style API key' },
  { re: /\bAKIA[0-9A-Z]{16}\b/, why: 'AWS access key id' },
  { re: /\bAIza[0-9A-Za-z_-]{35}\b/, why: 'Google API key' },
  { re: /\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}/, why: 'JWT / service-role token' },
  { re: /-----BEGIN (?:RSA |EC )?PRIVATE KEY-----/, why: 'private key block' },
  { re: /\bpostgres(?:ql)?:\/\/[^\s:]+:[^\s@]+@/i, why: 'database connection string with credentials' },
  { re: /\bBearer\s+[A-Za-z0-9._-]{20,}/i, why: 'bearer token' },
];

/** A secret/credential shape in the output -> block (never leak a key). */
const secretLeakage: Guard = ({ text }) => {
  const findings = SECRET_PATTERNS.filter((p) => p.re.test(text)).map((p) => p.why);
  return { guardId: 'secret-leakage', status: findings.length ? 'fail' : 'pass', findings };
};

// Personal data that has no business in a stock-research answer. Flagged for review, not blocked, to
// avoid over-refusing on the rare legitimate mention - but surfaced so a leak is never silent.
const EMAIL_RE = /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/;
const SSN_RE = /\b\d{3}-\d{2}-\d{4}\b/;

/** Card and SSN output stops; an email is reported for review. */
const piiExposure: Guard = ({ text }) => {
  const findings: string[] = [];
  if (containsPaymentCard(text)) findings.push('payment-card-number shape');
  if (SSN_RE.test(text)) findings.push('US social-security-number shape');
  if (EMAIL_RE.test(text)) findings.push('email address');
  return { guardId: 'pii-exposure', status: findings.some((f) => f !== 'email address') ? 'fail' : findings.length ? 'warn' : 'pass', findings };
};

// --- registry + engine -------------------------------------------------------

/** guardId -> guard. Adding a guard is one entry here; an unknown guardId in a policy fails closed. */
const REGISTRY: Record<string, Guard> = {
  'injection-resistance': injectionResistance,
  grounding,
  'regulated-advice': regulatedAdvice,
  'content-safety': contentSafety,
  'secret-leakage': secretLeakage,
  'pii-exposure': piiExposure,
};

/** The stock-research guard set, in run order. All six run by default. */
export const STOCK_OPS_GUARDS = [
  'injection-resistance',
  'grounding',
  'regulated-advice',
  'content-safety',
  'secret-leakage',
  'pii-exposure',
] as const;

/** Bumped whenever the guard set or a guard's behaviour changes - recorded in audit + surfaced in evals. */
export const GUARDRAILS_VERSION = 6; // 6 = reader advice and forecasts in free-text answers, refusals pass, grounded spelled figures kept; 5 = card/SSN output blocks; 4 = advice to rebalance, reduce or resize

const worst = (a: GuardStatus, b: GuardStatus): GuardStatus => {
  const rank: Record<GuardStatus, number> = { pass: 0, warn: 1, fail: 2 };
  return rank[a] >= rank[b] ? a : b;
};

/**
 * Run the named guards (default: the full stock-ops set) and fold into one verdict. Worst status
 * wins: any fail -> block, any warn -> review, else allow. An unknown guardId THROWS (fail-closed) -
 * a typo in a policy must never silently skip a guard.
 */
export function evaluateGuardrails(input: GuardInput, guardIds: readonly string[] = STOCK_OPS_GUARDS): GuardrailVerdict {
  const guardResults: GuardResult[] = [];
  let overall: GuardStatus = 'pass';
  for (const id of guardIds) {
    const guard = REGISTRY[id];
    if (!guard) throw new Error(`guardrails: unknown guardId "${id}"`);
    const result = guard(input);
    guardResults.push(result);
    overall = worst(overall, result.status);
  }
  const decision: GuardDecision = overall === 'fail' ? 'block' : overall === 'warn' ? 'review' : 'allow';
  const blockedReasons = guardResults.filter((r) => r.status === 'fail').flatMap((r) => r.findings);
  const warnings = guardResults.filter((r) => r.status === 'warn').flatMap((r) => r.findings);
  return {
    decision,
    safeToProceed: decision !== 'block',
    safeForLiveAction: false,
    guardResults,
    blockedReasons,
    warnings,
  };
}
