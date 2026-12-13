import { NextRequest, NextResponse } from 'next/server';
import type { DailyBrief } from '@/lib/daily-brief';
import { type AiProvider } from '@/lib/ai/gateway';
import { askModel } from '@/lib/ai/model';
import { DAILY_BRIEF } from '@/lib/ai/prompts/daily-brief';
import { detectInjectionAttempt } from '@/lib/ai/guardrails/injection';
import { resolveAiCredentials } from '@/lib/ai/credentials';
import { freePoolAvailable } from '@/lib/ai/free-pool';
import { guardAiRoute } from '@/lib/api/ai-guard';

/**
 * AI-phrased Daily Brief. GROUNDED: the model is given ONLY the deterministic facts
 * already computed by buildDailyBrief and told to phrase them - never to invent numbers
 * or give advice. Any failure / disabled mode returns ok:false so the client falls back
 * to the deterministic brief (which always renders).
 *
 * The prompt and its check live in src/lib/ai/prompts/daily-brief.ts and the call goes through the
 * one door (src/lib/ai/model.ts). Browser BYOK wins when present; otherwise hosted
 * OpenAI can run from the server-side OPENAI_API_KEY. Keys are never logged or persisted.
 */

interface BriefRequest {
  brief: DailyBrief;
  ai: { mode: 'free' | 'byo' | 'off' | 'hosted'; provider: AiProvider; apiKey: string; model?: string };
  profile?: { experienceLevel?: string; learningStyle?: string; tradedBefore?: string };
  /**
   * True when a person tapped to have the brief written. The card also calls this route by itself
   * on every dashboard load; those calls may use the caller's own key or a hosted entitlement, but
   * never the free pool - a daily allowance shared by everyone is not spent on page views.
   */
  asked?: boolean;
}

/**
 * The brief object is client-supplied (the deterministic brief is computed browser-side and
 * posted back for AI phrasing), so its text is untrusted - scan every field for prompt-injection
 * before it reaches the model. Returns true if anything looks like an injection attempt.
 */
function briefLooksInjected(brief: DailyBrief): boolean {
  const parts = [brief.headline, brief.regimeLabel, ...brief.lines.flatMap((l) => [l.label, l.text])];
  return parts.some((p) => typeof p === 'string' && detectInjectionAttempt(p));
}

function audience(profile?: BriefRequest['profile']): string {
  if (!profile) return '';
  if (profile.tradedBefore === 'no' || profile.experienceLevel === 'beginner') {
    return ' The reader is new to investing - avoid jargon and keep it encouraging but honest.';
  }
  if (profile.experienceLevel === 'professional' || profile.experienceLevel === 'advanced') {
    return ' The reader is an experienced trader - be terse and signal-dense.';
  }
  return '';
}

/** Long enough for the free pool's own deadline (35 s) plus the work around it. */
export const maxDuration = 60;

export async function POST(request: NextRequest) {
  try {
    const guard = await guardAiRoute<BriefRequest>(request);
    if (!guard.ok) return guard.response;
    const { brief, ai, profile } = guard.body;

    if (!brief || !ai) {
      return NextResponse.json({ ok: false, reason: 'disabled' });
    }
    if (!Array.isArray(brief.lines) || briefLooksInjected(brief)) {
      // Untrusted client content tripped the injection screen - fall back to the deterministic brief.
      return NextResponse.json({ ok: false, reason: 'refused' });
    }
    const asked = guard.body.asked === true;
    const creds = resolveAiCredentials(ai, { authenticated: guard.authenticated, aiIncluded: guard.aiIncluded, allowFreePool: asked, component: 'daily_brief' });
    if (creds.source === 'none') {
      // `on_request`: nobody is paying for this caller, but the free pool would answer a tap.
      return NextResponse.json({ ok: false, reason: !asked && freePoolAvailable() ? 'on_request' : 'no_key' });
    }

    // The door charges whichever fence applies before the model is called: the house budget for a
    // hosted key (shared across instances), the per-caller and pool-wide caps for the free pool,
    // nothing for the caller's own key. Any failure sends the client back to the deterministic
    // brief, which always renders.
    const reply = await askModel(
      DAILY_BRIEF,
      { headline: brief.headline, regimeLabel: brief.regimeLabel, lines: brief.lines, audience: audience(profile) },
      { creds, identity: guard.identity },
    );
    if (reply.ok) return NextResponse.json({ ok: true, text: reply.value });
    if (reply.failed === 'check') return NextResponse.json({ ok: false, reason: 'guardrail' });
    return NextResponse.json({ ok: false, reason: reply.reason === 'empty_response' ? 'empty' : reply.reason });
  } catch {
    // Never surface provider errors to the UI - the client falls back to deterministic.
    return NextResponse.json({ ok: false, reason: 'error' });
  }
}
