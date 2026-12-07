import { NextResponse } from 'next/server';
import { readSentMessages } from '@/lib/messaging/centre';
import { createSupabaseServerClient } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';

/** The signed-in reader's own sent messages. */
export async function GET() {
  const supabase = await createSupabaseServerClient();
  if (!supabase) return NextResponse.json({ ok: false, demo: true });
  const { data } = await supabase.auth.getUser();
  if (!data.user) return NextResponse.json({ ok: false }, { status: 401 });
  const read = await readSentMessages(supabase, data.user.id);
  if (read.status !== 'ok') return NextResponse.json({ ok: false }, { status: 500 });
  return NextResponse.json({ ok: true, messages: read.messages });
}
