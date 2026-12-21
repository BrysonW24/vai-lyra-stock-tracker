/** Signal explanation: two or three sentences over one engine-computed signal. */
import type { PromptSpec } from '@/lib/ai/model';
import { LYRA_IDENTITY, LYRA_GUARDRAILS, composeSystem } from '@/lib/ai/system-prompt';
import type { SignalRow } from '@/types/scanner';
import { proseCheck } from './prose-check';

export interface ExplainSignalInput {
  symbol: string;
  /** Recomputed server-side by the engine - the client cannot put anything in here. */
  signal: Partial<SignalRow>;
}

function factsBlock(symbol: string, s: Partial<SignalRow>): string {
  const lines = [
    `Symbol: ${symbol}`,
    typeof s.score === 'number' ? `Oversold-recovery score: ${s.score}/100` : null,
    typeof s.status === 'string' ? `Signal status: ${s.status.replaceAll('_', ' ')}` : null,
    typeof s.rsi === 'number' ? `RSI: ${s.rsi.toFixed(1)}` : null,
    typeof s.macdHistogram === 'number' ? `MACD histogram: ${s.macdHistogram.toFixed(2)}` : null,
    typeof s.volumeRatio === 'number' ? `Volume vs average: ${s.volumeRatio.toFixed(2)}x` : null,
    typeof s.distanceFromLow === 'number' && Number.isFinite(s.distanceFromLow) ? `Distance from 60-day low: ${s.distanceFromLow.toFixed(1)}%` : null,
    ...(s.explanation?.triggeredBecause ?? []).map((t) => `Triggered: ${t}`),
    ...(s.explanation?.missingConfirmation ?? []).map((t) => `Missing: ${t}`),
  ].filter(Boolean);
  return `Facts:\n${lines.map((l) => `- ${l}`).join('\n')}`;
}

export const EXPLAIN_SIGNAL: PromptSpec<ExplainSignalInput, string> = {
  feature: 'explain_signal',
  promptVersion: 'explain-signal-v1',
  words: { symbol: 'reader', signal: 'engine' },
  maxTokens: 160,
  budgetTokens: 160,
  render(input) {
    const system = composeSystem([
      LYRA_IDENTITY,
      'You will be given FACTS about one stock signal, computed deterministically by the app. In 2-3 plain sentences, explain what this setup means for a researcher on the move. Restate only the given figures. Do not recommend any action.',
      LYRA_GUARDRAILS,
    ]);
    return { system, prompt: `${factsBlock(input.symbol, input.signal)}\n\nExplain this setup.` };
  },
  check: (text, _input, rendered) => proseCheck(text, [rendered.prompt]),
};
