import { NextRequest, NextResponse } from 'next/server';
import { type AiProvider } from '@/lib/ai/gateway';
import { askModel } from '@/lib/ai/model';
import { EXPLAIN_SIGNAL } from '@/lib/ai/prompts/explain-signal';
import { resolveAiCredentials } from '@/lib/ai/credentials';
import { freePoolAvailable } from '@/lib/ai/free-pool';
import { guardAiRoute } from '@/lib/api/ai-guard';
import { buildLiveSignal } from '@/lib/live-signals';
import { isTickerSymbol } from '@/lib/recent-tickers';

/**
 * AI phrasing for ONE signal, for the SignalDrawer. Grounding is SERVER-OWNED: the
 * client sends only a symbol; the deterministic engine recomputes the signal here and
 * that facts block is both the prompt and the guardProse allow-set - so the model can
 * only restate numbers the drawer itself displays. Any failure returns ok:false and
 * the drawer stays purely deterministic (which always renders).
 */

interface ExplainSignalRequest {
  symbol: string;
  ai: { mode: 'free' | 'byo' | 'off' | 'hosted'; provider: AiProvider; apiKey: string; model?: string };
  /**
   * True when a person tapped "explain this setup". The drawer also calls this route by itself
   * every time it opens; those calls may use the caller's own key or a hosted entitlement, but
   * never the free pool - a daily allowance shared by everyone is not spent on a drawer opening.
   */
  asked?: boolean;
}

const MAX_SYMBOL_LENGTH = 10;

/** Long enough for the free pool's own deadline (35 s) plus the work around it. */
export const maxDuration = 60;

export async function POST(request: NextRequest) {
  try {
    const guard = await guardAiRoute<ExplainSignalRequest>(request);
    if (!guard.ok) return guard.response;
    const { symbol: raw, ai } = guard.body;

    const symbol = typeof raw === 'string' ? raw.toUpperCase().trim() : '';
    if (!isTickerSymbol(symbol) || symbol.length > MAX_SYMBOL_LENGTH || !ai) {
      return NextResponse.json({ ok: false, reason: 'disabled' });
    }

    const asked = guard.body.asked === true;
    const creds = resolveAiCredentials(ai, { authenticated: guard.authenticated, aiIncluded: guard.aiIncluded, allowFreePool: asked, component: 'explain_signal' });
    if (creds.source === 'none') {
      // `on_request`: nobody is paying for this caller, but the free pool would answer a tap.
      return NextResponse.json({ ok: false, reason: !asked && freePoolAvailable() ? 'on_request' : 'no_key' });
    }

    // Deterministic engine recomputes the signal server-side - the client cannot
    // smuggle content into the grounding.
    const signal = await buildLiveSignal(symbol);
    if (!signal) return NextResponse.json({ ok: false, reason: 'unavailable' });

    // The door charges the fence that applies (house budget, or the free pool's caps) only once
    // there is a signal to explain - a symbol with no data costs nobody anything.
    const reply = await askModel(EXPLAIN_SIGNAL, { symbol, signal }, { creds, identity: guard.identity });
    if (reply.ok) return NextResponse.json({ ok: true, text: reply.value });
    if (reply.failed === 'check') return NextResponse.json({ ok: false, reason: 'guardrail' });
    return NextResponse.json({ ok: false, reason: reply.reason === 'empty_response' ? 'empty' : reply.reason });
  } catch {
    return NextResponse.json({ ok: false, reason: 'error' });
  }
}
