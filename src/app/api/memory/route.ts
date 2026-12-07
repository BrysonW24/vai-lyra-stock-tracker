import { NextRequest, NextResponse } from 'next/server';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { clearMemory, forgetFact, listFacts, rememberFact, MAX_FACTS, MAX_FACT_CHARS, type MemoryFailure } from '@/lib/ai/memory';

/** What Lyra remembers about the signed-in reader: see it, add to it, remove it. */
export const dynamic = 'force-dynamic';

const REFUSALS: Record<MemoryFailure, { status: number; error: string }> = {
  not_ready: { status: 503, error: 'Memory is not switched on yet.' },
  empty: { status: 400, error: 'Write the thing to remember.' },
  too_long: { status: 400, error: `Keep it to ${MAX_FACT_CHARS} characters.` },
  not_a_fact: { status: 400, error: 'That reads as an instruction, not something to remember.' },
  full: { status: 409, error: `Lyra holds ${MAX_FACTS} things at most. Forget one first.` },
  failed: { status: 500, error: 'Memory could not be reached. Try again.' },
};

const refuse = (reason: MemoryFailure) =>
  NextResponse.json({ ok: false, ready: reason !== 'not_ready', error: REFUSALS[reason].error }, { status: REFUSALS[reason].status });

async function reader() {
  const client = await createSupabaseServerClient();
  if (!client) return { response: NextResponse.json({ ok: false, demo: true, ready: false, facts: [] }) };
  const { data } = await client.auth.getUser();
  if (!data.user) return { response: NextResponse.json({ ok: false, error: 'Sign in to see what Lyra remembers.' }, { status: 401 }) };
  return { client, userId: data.user.id };
}

const body = async (request: NextRequest): Promise<Record<string, unknown>> => {
  const parsed: unknown = await request.json().catch(() => null);
  return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : {};
};

export async function GET() {
  const me = await reader();
  if (me.response) return me.response;
  const facts = await listFacts(me.client, me.userId);
  if (facts.ok) return NextResponse.json({ ok: true, ready: true, facts: facts.value });
  if (facts.reason === 'not_ready') return NextResponse.json({ ok: true, ready: false, facts: [] });
  return refuse(facts.reason);
}

export async function POST(request: NextRequest) {
  const me = await reader();
  if (me.response) return me.response;
  const saved = await rememberFact(me.client, me.userId, (await body(request)).fact);
  return saved.ok ? NextResponse.json({ ok: true, fact: saved.value }) : refuse(saved.reason);
}

export async function DELETE(request: NextRequest) {
  const me = await reader();
  if (me.response) return me.response;
  const { id, all } = await body(request);
  if (all !== true && (typeof id !== 'string' || !id)) return NextResponse.json({ ok: false, error: 'Say which one to forget.' }, { status: 400 });
  const done = all === true ? await clearMemory(me.client, me.userId) : await forgetFact(me.client, me.userId, id as string);
  return done.ok ? NextResponse.json({ ok: true }) : refuse(done.reason);
}
