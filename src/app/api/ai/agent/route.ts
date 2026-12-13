import { NextRequest, NextResponse } from 'next/server';
import type { AiProvider } from '@/lib/ai/gateway';
import { detectInjectionAttempt } from '@/lib/ai/guardrails/injection';
import { runResearchAnalyst } from '@/lib/ai/run-agent';
import { resolveAiCredentials } from '@/lib/ai/credentials';
import { guardAiRoute } from '@/lib/api/ai-guard';

interface AgentRequest {
  agent: 'research_analyst';
  symbol: string;
  question?: string;
  ai?: { provider?: AiProvider; apiKey?: string; model?: string };
}

/**
 * Invoke a registered AI agent. The agent gathers evidence through the fail-closed tool runtime,
 * returns schema-validated structured output, and every run is audited. Currently exposes
 * research_analyst; trade_readiness (the paper-bot's verdict agent) plugs in here next.
 */
export async function POST(request: NextRequest) {
  try {
    const guard = await guardAiRoute<AgentRequest>(request);
    if (!guard.ok) return guard.response;
    const { agent, symbol, question, ai } = guard.body;
    if (!symbol || typeof symbol !== 'string') return NextResponse.json({ ok: false, reason: 'bad_request' });

    // The reader's own key, else the FREE POOL of open models - never a key Lyra pays for (the
    // findings view's pattern). The summary is asked for by a tap, never on page load.
    const creds = resolveAiCredentials(ai, { authenticated: false, aiIncluded: false, allowFreePool: true, component: 'research_analyst' });
    if (creds.source === 'none') return NextResponse.json({ ok: false, reason: 'no_key' });

    if (question && detectInjectionAttempt(question)) {
      return NextResponse.json({ ok: false, reason: 'refused' });
    }

    if (agent === 'research_analyst') {
      // The key's source travels with it; the pool's per-caller caps are charged against this caller.
      const result = await runResearchAnalyst({ symbol, question, creds, identity: guard.identity });
      return NextResponse.json(result);
    }

    return NextResponse.json({ ok: false, reason: 'unknown_agent' });
  } catch {
    return NextResponse.json({ ok: false, reason: 'error' });
  }
}
