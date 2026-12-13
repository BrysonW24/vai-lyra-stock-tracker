import type { AiProvider } from '@/lib/ai/gateway';
import { resolveAiCredentials, type ResolvedAiCredentials } from '@/lib/ai/credentials';

/**
 * Who reads the evidence for a paper-bot proposal: the reader's own key, else the FREE POOL of open
 * models. Never a key Lyra pays for - the verdict is one step in a draft the reader still has to
 * approve, so it rides the same free caps as chat (the findings view's pattern). The propose button
 * (/api/trading/paper-bot) and the command line (/api/trading/paper-bot/command) both resolve here,
 * so the two ways of proposing cannot drift apart.
 */
export function proposalCredentials(ai: { provider?: AiProvider; apiKey?: string; model?: string } | undefined): ResolvedAiCredentials {
  return resolveAiCredentials(ai, { authenticated: false, aiIncluded: false, allowFreePool: true, component: 'trade_readiness' });
}
