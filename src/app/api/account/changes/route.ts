import { NextResponse } from 'next/server';
import { readMadeChanges } from '@/lib/changes/server';
import { createSupabaseServerClient } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';

/** The signed-in reader's own changes Lyra made, newest first. Solo answers demo: its list is in the browser. */
export async function GET() {
  const supabase = await createSupabaseServerClient();
  if (!supabase) return NextResponse.json({ ok: false, demo: true });
  const { data } = await supabase.auth.getUser();
  if (!data.user) return NextResponse.json({ ok: false }, { status: 401 });
  try {
    const { changes, addsListed } = await readMadeChanges(supabase, data.user.id);
    return NextResponse.json({ ok: true, changes, addsListed });
  } catch {
    return NextResponse.json({ ok: false }, { status: 500 });
  }
}
