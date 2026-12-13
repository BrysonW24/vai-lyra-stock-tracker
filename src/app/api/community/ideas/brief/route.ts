import { NextRequest, NextResponse } from 'next/server';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import type { AiProvider } from '@/lib/ai/gateway';
import { askModel } from '@/lib/ai/model';
import { SCOUT_BRIEF, type ScoutEvidence } from '@/lib/ai/prompts/scout-brief';
import { detectInjectionAttempt } from '@/lib/ai/guardrails/injection';
import { resolveAiCredentials } from '@/lib/ai/credentials';
import { guardAiRoute } from '@/lib/api/ai-guard';
import { PUBLIC_CORS_HEADERS, corsPreflight } from '@/lib/api/cors';
import { cacheGet, cacheSet } from '@/lib/cache';

/**
 * AI-grounded brief for a SCOUT idea card. The template description on a scout card
 * explains the mechanics ("recurred across N items from M sources"); this route phrases
 * what the evidence collectively SAYS - grounded strictly in the evidence headlines the
 * card already carries, guarded by guardProse, and cached so one generation serves all
 * users. Every failure path returns ok:false and the client keeps the deterministic
 * template - the card never depends on AI.
 *
 * The evidence is read server-side from the card row (never client-supplied), and only
 * scout-origin cards qualify: human ideas have no evidence to ground on.
 */

interface ScoutBriefRequest {
  ideaId: string;
  ai: { mode: 'free' | 'byo' | 'off' | 'hosted'; provider: AiProvider; apiKey: string; model?: string };
}

const CACHE_TTL_SECONDS = 24 * 60 * 60;

/** Stable content hash so a card whose evidence refreshed gets a fresh brief. */
function evidenceKey(rows: ScoutEvidence[]): string {
  let h = 5381;
  const text = rows.map((r) => r.title ?? '').join('|');
  for (let i = 0; i < text.length; i++) h = ((h << 5) + h + text.charCodeAt(i)) | 0;
  return (h >>> 0).toString(36);
}

export function OPTIONS() {
  return corsPreflight();
}

/**
 * CORS wrapper: Lyra Solo renders the shared board's scout cards and asks THIS origin (the
 * one holding the evidence rows) for the AI read, so every response - including the guard's
 * 413/429 - must carry the open-CORS headers or the cross-origin caller cannot read it.
 */
export async function POST(request: NextRequest) {
  const response = await handlePost(request);
  for (const [header, value] of Object.entries(PUBLIC_CORS_HEADERS)) response.headers.set(header, value);
  return response;
}

async function handlePost(request: NextRequest) {
  try {
    const guard = await guardAiRoute<ScoutBriefRequest>(request, { scope: 'scout_brief', capacity: 6 });
    if (!guard.ok) return guard.response;
    const { ideaId, ai } = guard.body;
    if (!ideaId || typeof ideaId !== 'string') {
      return NextResponse.json({ ok: false, reason: 'invalid' }, { status: 400 });
    }

    const supabase = await createSupabaseServerClient();
    if (!supabase) return NextResponse.json({ ok: false, reason: 'demo' });

    // Ground on the card's own server-side row - the client only names the id.
    const { data: idea, error } = await supabase
      .from('community_ideas')
      .select('id, title, origin, evidence, confidence, user_id')
      .eq('id', ideaId)
      .maybeSingle();
    // Authorless + scout = written by the worker. A user-authored row claiming to be scout is
    // forged (see the listing route) - its "evidence" must never reach the model or the cache.
    if (error || !idea || idea.origin !== 'scout' || idea.user_id !== null) {
      return NextResponse.json({ ok: false, reason: 'not_scout' });
    }
    const evidence = (Array.isArray(idea.evidence) ? idea.evidence : []) as ScoutEvidence[];
    if (evidence.length === 0) return NextResponse.json({ ok: false, reason: 'no_evidence' });

    // Evidence titles are external news text - screen them before they reach the model.
    if ([idea.title as string, ...evidence.map((e) => e.title ?? '')].some((t) => detectInjectionAttempt(t))) {
      return NextResponse.json({ ok: false, reason: 'refused' });
    }

    // One generation serves every viewer until the evidence itself refreshes.
    const cacheKey = `scout-brief:${idea.id}:${evidenceKey(evidence)}`;
    const cachedText = await cacheGet<string>(cacheKey);
    if (cachedText) return NextResponse.json({ ok: true, text: cachedText, cached: true });

    // The reader's own key, else the FREE POOL of open models - never a key Lyra pays for (the
    // findings view's pattern). The read is asked for by a tap, so it may spend the pool, and the
    // pool's per-caller caps are charged in the model door against this caller's identity.
    const creds = resolveAiCredentials(ai, { authenticated: false, aiIncluded: false, allowFreePool: true, component: 'scout_brief' });
    if (creds.source === 'none') return NextResponse.json({ ok: false, reason: 'no_key' });

    // A pool read the guard refuses gets one more pool model; if that fails too the card keeps its
    // deterministic template, and the reason says why.
    const reply = await askModel(SCOUT_BRIEF, { title: String(idea.title), evidence }, { creds, identity: guard.identity, retryNextPoolModel: true });
    if (!reply.ok) {
      const reason = reply.failed === 'check' ? 'guardrail' : reply.reason === 'empty_response' ? 'empty' : reply.reason;
      return NextResponse.json({ ok: false, reason });
    }

    // Only a generation from a model Lyra chose (the free pool's chain) is shared with every
    // visitor. A caller's bring-your-own-key model can be anything - including one tuned to say
    // something - so its output is theirs alone and never becomes "Lyra's read" for everyone else.
    if (reply.via !== 'user') await cacheSet(cacheKey, reply.value, CACHE_TTL_SECONDS);
    return NextResponse.json({ ok: true, text: reply.value });
  } catch {
    // Provider errors never surface - the deterministic template always renders.
    return NextResponse.json({ ok: false, reason: 'error' });
  }
}
