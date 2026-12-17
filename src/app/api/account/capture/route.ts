/** The "keep what I open, search and ask" switch: read it, and turn it on or off. */
import { NextRequest, NextResponse } from 'next/server';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { captureOn, markCaptureChoice } from '@/lib/twin/consent';

async function session() {
  const supabase = await createSupabaseServerClient();
  const userId = supabase ? ((await supabase.auth.getUser()).data.user?.id ?? null) : null;
  return { supabase, userId };
}

export async function GET() {
  const { supabase, userId } = await session();
  if (!supabase || !userId) return NextResponse.json({ ok: false }, { status: 401 });
  const { data, error } = await supabase.from('user_settings').select('twin_capture_enabled').eq('user_id', userId).maybeSingle();
  if (error) return NextResponse.json({ ok: false }, { status: 500 });
  return NextResponse.json({ ok: true, on: captureOn(data) });
}

export async function POST(request: NextRequest) {
  const { supabase, userId } = await session();
  if (!supabase || !userId) return NextResponse.json({ ok: false }, { status: 401 });
  const on = ((await request.json().catch(() => null)) as { on?: unknown } | null)?.on;
  if (typeof on !== 'boolean') return NextResponse.json({ ok: false }, { status: 400 });
  if (!(await markCaptureChoice(supabase, on))) return NextResponse.json({ ok: false }, { status: 500 });
  // Only these two columns, so no other setting is touched; an account with no settings row gets one.
  const { error } = await supabase.from('user_settings').upsert({ user_id: userId, twin_capture_enabled: on }, { onConflict: 'user_id' });
  return error ? NextResponse.json({ ok: false }, { status: 500 }) : NextResponse.json({ ok: true, on });
}
