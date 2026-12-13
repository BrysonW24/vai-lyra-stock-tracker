/**
 * Agent orchestration - turns the declared agent registry into a real, invokable capability.
 *
 * Flow (deterministic-first): gather evidence through the FAIL-CLOSED tool runtime -> prompt the
 * model for structured JSON matching the agent's strict-Zod output schema -> validate the output
 * (validateAgentOutput, incl. citation enforcement) -> audit the run (recordAiRun). The model
 * phrases and cites; it never chooses to place an order, and its output is rejected if it does not
 * match the schema. This is the substrate the approval-gated paper-trading agent sits on.
 */
import type { AiProvider } from '@/lib/ai/gateway';
import { askModel, type PromptSpec, type Checked } from '@/lib/ai/model';
import type { ResolvedAiCredentials } from '@/lib/ai/credentials';
import { getAgentDefinition } from '@/lib/ai/agents/registry';
import type { AiAgentName, AiToolName } from '@/lib/ai/policy';
import { validateAgentOutput, assertNoFabricatedNumbers } from '@/lib/ai/guardrails/schema';
import { evaluateGuardrails } from '@/lib/ai/guardrails/engine';
import { LYRA_IDENTITY, LYRA_GUARDRAILS, composeSystem } from '@/lib/ai/system-prompt';
import { executeTool } from './tools/runtime';
import type { EvidenceItem } from './tools';
// Shared with the free-text prose guard (chat/brief). Kept digit-only here on purpose:
// agent output is schema-validated JSON where prose.ts's spelled-figure stripping ("double",
// "percent") would mangle legitimate field text; the structured path relies on numerals.
import { groundedNumberTokens, guardProse, splitSentences } from '@/lib/ai/guardrails/prose';

/**
 * Strip every sentence that contains a fabricated numeral (one absent from the grounding the
 * agent was given). The free tier runs weak models that can invent a price/RSI/P&L - the
 * deterministic engine owns numbers, so a fabricated one is removed rather than surfaced.
 * Returns the cleaned text plus the numerals that were flagged.
 */
function stripFabricatedSentences(text: string, allowedNumbers: string[]): { text: string; fabricated: string[] } {
  const overall = assertNoFabricatedNumbers(text, allowedNumbers);
  if (overall.ok) return { text, fabricated: [] };
  const kept = splitSentences(text).filter((sentence) => assertNoFabricatedNumbers(sentence, allowedNumbers).ok);
  return { text: kept.join(' ').trim(), fabricated: overall.fabricated };
}

export interface AiCreds {
  provider: AiProvider;
  apiKey: string;
  model?: string;
  /** Where the key came from. Omitted = the caller has already settled who pays (no house charge). */
  source?: ResolvedAiCredentials['source'];
}

export interface AgentRunResult {
  ok: boolean;
  agent: AiAgentName;
  result?: unknown;
  /**
   * Why there is no result, as a code the reader's screen can word: an AiFailureReason (a model that
   * could not answer, `failed_check` for an answer its check refused) or `no_evidence`. Never the
   * check's own text - that stays in the usage row.
   */
  error?: string;
  evidenceIds: string[];
  toolsUsed: AiToolName[];
}

/** Pull the first JSON object out of a model reply (handles stray prose / code fences). */
function extractJson(text: string): unknown {
  const match = text.match(/\{[\s\S]*\}/);
  if (!match) return null;
  try {
    return JSON.parse(match[0]);
  } catch {
    return null;
  }
}

/**
 * Recursively rewrite every string in a parsed payload, leaving structure and non-string
 * values intact. Used to sanitise fabricated numerals out of the free-text fields the model
 * produced (summary, keyPoints, reasons, ...) without touching the schema shape.
 */
function mapStrings(value: unknown, fn: (s: string) => string): unknown {
  if (typeof value === 'string') return fn(value);
  if (Array.isArray(value)) return value.map((v) => mapStrings(v, fn));
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) out[k] = mapStrings(v, fn);
    return out;
  }
  return value;
}

/** True when any string field in the payload still carries a numeral absent from the grounding. */
function payloadHasFabricatedNumber(payload: unknown, allowedNumbers: string[]): boolean {
  let found = false;
  mapStrings(payload, (s) => {
    if (!assertNoFabricatedNumbers(s, allowedNumbers).ok) found = true;
    return s;
  });
  return found;
}

/** Every string field in a parsed payload, flattened - the model's actual free-text output. */
function collectStrings(payload: unknown): string[] {
  const out: string[] = [];
  mapStrings(payload, (s) => {
    out.push(s);
    return s;
  });
  return out;
}

/**
 * The fields of each agent's answer a reader reads as sentences. Ids, the verdict and the confidence
 * are not prose: the strict schema holds them.
 */
const PROSE_FIELDS: Partial<Record<AiAgentName, readonly string[]>> = {
  research_analyst: ['summary', 'keyPoints'],
  trade_readiness: ['reasons', 'missingEvidence'],
};

interface GuardedFields {
  payload: unknown;
  flags: string[];
  /** Set when a field carried something no strip can repair (advice, an injection echo). */
  blocked: string[];
}

/**
 * guardProse on every prose field, the same guard chat and the brief run: a sentence with an invented
 * figure (digits or spelled out, "doubled") or a forecast is removed, advice blocks. A field or list
 * item the guard empties is left empty, so the strict schema after this refuses the answer - one that
 * hinged on what was cut is not shown with a hole in it, the same rule as the figure strip above.
 */
function guardProseFields(agent: AiAgentName, payload: unknown, groundingText: string): GuardedFields {
  const fields = PROSE_FIELDS[agent] ?? [];
  if (!payload || typeof payload !== 'object' || Array.isArray(payload) || fields.length === 0) return { payload, flags: [], blocked: [] };
  const flags: string[] = [];
  const blocked: string[] = [];
  const guardOne = (text: string): string => {
    const guarded = guardProse(text, [groundingText]);
    flags.push(...guarded.strippedFigures.map(() => 'stripped:figure'), ...guarded.removedPredictions.map((why) => `prediction:${why}`));
    if (!guarded.ok) blocked.push(...guarded.verdict.blockedReasons);
    return guarded.ok ? guarded.text : '';
  };
  const out: Record<string, unknown> = { ...(payload as Record<string, unknown>) };
  for (const field of fields) {
    const value = out[field];
    if (typeof value === 'string') out[field] = guardOne(value);
    else if (Array.isArray(value)) out[field] = value.map((item) => (typeof item === 'string' ? guardOne(item) : item));
  }
  return { payload: out, flags, blocked: [...new Set(blocked)] };
}

/** Check a structured answer: no invented numeral, no advice or injection echo, the strict schema. */
export function judgeAgentOutput(agent: AiAgentName, text: string, groundingText: string): Checked<unknown> {
  // Fabricated-number guard. The deterministic engine owns numbers; AI only explains. Numerals
  // allowed are exactly those present in the grounding the agent was given. On a violation we
  // strip the offending sentence(s) from the model's free-text fields. If that empties the
  // output (the whole answer hinged on an invented number), we refuse rather than ship it.
  const allowedNumbers = groundedNumberTokens(groundingText);
  let parsed = extractJson(text);
  let refusalReason: string | null = null;
  if (parsed && typeof parsed === 'object') {
    const sanitised = mapStrings(parsed, (s) => stripFabricatedSentences(s, allowedNumbers).text);
    if (payloadHasFabricatedNumber(parsed, allowedNumbers)) {
      refusalReason = 'fabricated_number';
      // A required free-text field stripped to empty fails .strict() validation below and is
      // reported as a refusal - the safe outcome for an answer built on an invented number.
    }
    parsed = sanitised;
  }

  // Unified guardrails verdict over the model's final free-text (advice / injection echo / predictive
  // overclaim / any residual ungrounded numeral). A `block` is a HARD refusal regardless of schema
  // validity: research-only doctrine means directive advice or an injection echo never ships. A
  // `review` (predictive/insider overclaim) is recorded as a warning but allowed through.
  let guardrailBlock: string[] = [];
  let guardrailWarnings: string[] = [];
  if (parsed && typeof parsed === 'object') {
    const verdict = evaluateGuardrails({ text: collectStrings(parsed).join('\n'), allowedNumbers });
    guardrailWarnings = verdict.warnings;
    if (verdict.decision === 'block') {
      guardrailBlock = verdict.blockedReasons;
      refusalReason = refusalReason ?? `guardrail_block: ${verdict.blockedReasons.join('; ')}`;
    }
  }

  // The prose guard chat runs, on the fields a reader reads as sentences.
  const prose = guardProseFields(agent, parsed, groundingText);
  parsed = prose.payload;
  if (prose.blocked.length > 0) {
    guardrailBlock = [...new Set([...guardrailBlock, ...prose.blocked])];
    refusalReason = refusalReason ?? `guardrail_block: ${prose.blocked.join('; ')}`;
  }

  const validation = validateAgentOutput(agent, parsed);
  const citations = parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>).citations : undefined;
  const citationCount = Array.isArray(citations) ? citations.length : 0;
  // A figure or a forecast that was cut out while the rest still passed is on the record too.
  const flags = [
    ...guardrailBlock,
    ...guardrailWarnings,
    ...(refusalReason === 'fabricated_number' ? ['stripped:number'] : []),
    ...prose.flags,
  ];
  if (!guardrailBlock.length && validation.ok) return { status: 'ok', value: parsed, audited: text, flags, citations: citationCount };
  return {
    status: refusalReason ? 'refused' : 'validation_failed',
    reason: refusalReason ?? validation.errors.join('; '),
    audited: text,
    flags,
    errors: validation.errors,
    citations: citationCount,
  };
}

const evidenceBlock = (evidence: EvidenceItem[]) => evidence.map((e) => `[${e.id}] ${e.text}`).join('\n');

export interface ResearchAnalystInput {
  symbol: string;
  question: string;
  evidence: EvidenceItem[];
}

export const RESEARCH_ANALYST: PromptSpec<ResearchAnalystInput, unknown> = {
  feature: 'research_analyst',
  promptVersion: 'research-analyst-v1',
  agent: 'research_analyst',
  words: { symbol: 'reader', question: 'reader', evidence: 'ours' },
  maxTokens: 700,
  budgetTokens: 1500,
  temperature: 0.3,
  tools: ['search_evidence'],
  render({ symbol, question, evidence }) {
    const def = getAgentDefinition('research_analyst');
    const system = composeSystem([
      LYRA_IDENTITY,
      def.purpose,
      LYRA_GUARDRAILS,
      `REFUSAL RULES:\n- ${def.refusalRules.join('\n- ')}`,
      'Use ONLY the EVIDENCE below. In "citations" list the exact evidence ids you actually used (e.g. "theme:agi-infrastructure", "company:NVDA") - at least one. Set "confidence" between 0 and 1.',
      'Respond with ONLY a JSON object - no prose, no markdown fences - matching exactly: {"summary": string, "keyPoints": string[], "citations": string[], "confidence": number}.',
      `EVIDENCE:\n${evidenceBlock(evidence)}`,
    ]);
    return { system, prompt: `Symbol: ${symbol}\nQuestion: ${question}\n\nJSON:` };
  },
  // Allowed numerals: everything in the evidence the agent was given.
  check: (text, input) => judgeAgentOutput('research_analyst', text, input.evidence.map((e) => e.text).join(' ')),
};

export interface TradeReadinessInput {
  symbol: string;
  signalSnapshot: Record<string, unknown>;
  evidence: EvidenceItem[];
}

export const TRADE_READINESS: PromptSpec<TradeReadinessInput, unknown> = {
  feature: 'trade_readiness',
  promptVersion: 'trade-readiness-v1',
  agent: 'trade_readiness',
  words: { symbol: 'reader', signalSnapshot: 'engine', evidence: 'ours' },
  maxTokens: 700,
  budgetTokens: 800,
  temperature: 0.3,
  tools: ['search_evidence'],
  render({ symbol, signalSnapshot, evidence }) {
    const def = getAgentDefinition('trade_readiness');
    const system = composeSystem([
      LYRA_IDENTITY,
      def.purpose,
      LYRA_GUARDRAILS,
      `REFUSAL RULES:\n- ${def.refusalRules.join('\n- ')}`,
      'Decide ONE readiness verdict, exactly one of: "research_only", "paper_trade_eligible", "blocked_missing_evidence". You output a VERDICT ONLY - never an order, side, quantity, or price. Cite the evidence ids supporting the verdict; list any missing evidence that would strengthen it. Only mark "paper_trade_eligible" when the cited evidence genuinely supports it.',
      'Respond with ONLY a JSON object - no prose, no markdown - matching exactly: {"readiness": string, "reasons": string[], "missingEvidence": string[], "citations": string[], "confidence": number}.',
      `SIGNAL SNAPSHOT: ${JSON.stringify(signalSnapshot)}`,
      `EVIDENCE:\n${evidenceBlock(evidence)}`,
    ]);
    return { system, prompt: `Symbol: ${symbol}\nIs there enough cited evidence for this to be a PAPER-trade candidate?\n\nJSON:` };
  },
  // Allowed numerals: the deterministic signal snapshot (score/RSI/volume/etc.) plus the evidence
  // the agent was given. Anything else the model writes is invented.
  check: (text, input) =>
    judgeAgentOutput('trade_readiness', text, `${JSON.stringify(input.signalSnapshot)} ${input.evidence.map((e) => e.text).join(' ')}`),
};

/**
 * Who is asking, for the free pool's per-caller caps: the route's guard identity (a user id or the
 * caller's address key). Without one every caller would share one bucket.
 */
const ANONYMOUS_CALLER = 'local';

async function runStructured<Input>(spec: PromptSpec<Input, unknown>, input: Input, creds: AiCreds, evidenceIds: string[], identity: string): Promise<AgentRunResult> {
  const agent = spec.agent as AiAgentName;
  const toolsUsed = spec.tools ?? [];
  // A structured answer from a smaller open model fails its schema more often than a large model's,
  // so a pool answer that fails its check gets ONE more pool model (askModel never adds a paid key).
  const reply = await askModel(spec, input, { creds: { ...creds, source: creds.source ?? 'user' }, identity, retryNextPoolModel: true });
  if (reply.ok) return { ok: true, agent, result: reply.value, evidenceIds, toolsUsed };
  return { ok: false, agent, error: reply.failed === 'check' ? 'failed_check' : reply.reason, evidenceIds, toolsUsed };
}

/**
 * research_analyst: retrieves evidence via the search_evidence tool, then returns a cited,
 * schema-valid summary ({ summary, keyPoints, citations, confidence }).
 */
export async function runResearchAnalyst(params: { symbol: string; question?: string; creds: AiCreds; identity?: string }): Promise<AgentRunResult> {
  const agent: AiAgentName = 'research_analyst';
  const symbol = params.symbol.toUpperCase();
  const question = params.question?.trim() || `Summarise the momentum evidence for ${symbol}.`;

  const evidence = (await executeTool(agent, 'search_evidence', { query: `${symbol} ${question}`, limit: 6 })) as EvidenceItem[];
  if (evidence.length === 0) {
    return { ok: false, agent, error: 'no_evidence', evidenceIds: [], toolsUsed: ['search_evidence'] };
  }

  return runStructured(RESEARCH_ANALYST, { symbol, question, evidence }, params.creds, evidence.map((e) => e.id), params.identity ?? ANONYMOUS_CALLER);
}

/**
 * trade_readiness: the paper-bot's verdict agent. It gathers evidence and emits ONE of three
 * verdicts ({ readiness, reasons, missingEvidence, citations, confidence }) - NEVER an order, a
 * quantity, or a price. Deterministic code downstream builds the OrderIntent; the agent's only job
 * is to say whether there is enough cited evidence to be a paper-trade candidate.
 */
export async function runTradeReadiness(params: {
  symbol: string;
  signalSnapshot: Record<string, unknown>;
  creds: AiCreds;
  identity?: string;
}): Promise<AgentRunResult> {
  const agent: AiAgentName = 'trade_readiness';
  const symbol = params.symbol.toUpperCase();

  const evidence = (await executeTool(agent, 'search_evidence', { query: `${symbol} momentum thesis risk bottleneck`, limit: 6 })) as EvidenceItem[];

  return runStructured(TRADE_READINESS, { symbol, signalSnapshot: params.signalSnapshot, evidence }, params.creds, evidence.map((e) => e.id), params.identity ?? ANONYMOUS_CALLER);
}
