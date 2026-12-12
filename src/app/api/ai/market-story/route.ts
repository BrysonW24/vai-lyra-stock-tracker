import { NextRequest, NextResponse } from 'next/server';
import { guardAiRoute } from '@/lib/api/ai-guard';
import { resolveAiCredentials } from '@/lib/ai/credentials';
import { detectInjectionAttempt } from '@/lib/ai/guardrails/injection';
import { askModel } from '@/lib/ai/model';
import { MARKET_STORY } from '@/lib/ai/prompts/market-story';
import { composeStory } from '@/lib/market-story/compose';
import { loadStoryPayload } from '@/lib/market-story/server-load';

export const maxDuration = 60;

interface RequestBody { asked?: unknown; timeZone?: unknown }

function readerZone(value: unknown): string {
  if (typeof value !== 'string' || value.length > 64) return 'Australia/Sydney';
  try { new Intl.DateTimeFormat('en-AU', { timeZone: value }); return value; }
  catch { return 'Australia/Sydney'; }
}

/** Tap-only free prose over facts recomputed on the server; no client fact or key is accepted. */
export async function POST(request: NextRequest) {
  try {
    const guard = await guardAiRoute<RequestBody>(request, { scope: 'ai:market-story' });
    if (!guard.ok) return guard.response;
    if (guard.body?.asked !== true) return NextResponse.json({ ok: false, reason: 'on_request' });

    const creds = resolveAiCredentials({ mode: 'free' }, { authenticated: false, aiIncluded: false, allowFreePool: true });
    if (creds.source !== 'free_pool') return NextResponse.json({ ok: false, reason: 'no_key' });

    const payload = await loadStoryPayload();
    // Solo device book is never submitted or read here; only server-owned public facts enter the prompt.
    const story = composeStory({ ...payload, now: new Date(payload.now), timeZone: readerZone(guard.body.timeZone), solo: payload.mode === 'solo', held: payload.mode === 'solo' ? [] : payload.held, watched: payload.mode === 'solo' ? [] : payload.watched });
    if (!story.enough) return NextResponse.json({ ok: false, reason: 'not_enough' });
    const facts = story.beats.flatMap((beat) => beat.facts)
      .filter((fact) => !detectInjectionAttempt(fact.text) && !detectInjectionAttempt(fact.quote ?? ''))
      .slice(0, 8);
    if (new Set(facts.map((fact) => fact.beat)).size < 2) return NextResponse.json({ ok: false, reason: 'not_enough' });

    const reply = await askModel(MARKET_STORY, { facts }, { creds, identity: guard.identity, deadlineMs: 40_000 });
    if (!reply.ok) return NextResponse.json({ ok: false, reason: reply.failed === 'check' ? 'guardrail' : reply.reason });
    const byId = new Map(reply.value.map((line) => [line.id, line]));
    const lines = facts.map((fact) => ({ ...fact, text: byId.get(fact.id)?.text ?? fact.text, authored: byId.get(fact.id)?.authored ?? false }));
    return NextResponse.json({ ok: true, lines, generatedAt: story.generatedAt, timeZone: story.timeZone }, { headers: { 'Cache-Control': 'no-store' } });
  } catch {
    return NextResponse.json({ ok: false, reason: 'unavailable' });
  }
}
