import { NextRequest, NextResponse } from 'next/server';
import { record } from '@/lib/messaging/ledger';
import { stopAlertsTo } from '@/lib/push/stop';
import { createSupabaseServerClient } from '@/lib/supabase/server';

interface UnsubscribeBody {
  endpoint?: string;
  subscription?: { endpoint?: string };
}

const demoResponse = () =>
  NextResponse.json({ ok: false, demo: true, error: 'Supabase not configured - push subscription not updated.' }, { status: 200 });

const unauthenticated = () =>
  NextResponse.json({ ok: false, error: 'Sign in to disable push notifications.' }, { status: 401 });

export async function POST(request: NextRequest) {
  try {
    const supabase = await createSupabaseServerClient();
    if (!supabase) return demoResponse();

    const { data: userData } = await supabase.auth.getUser();
    const user = userData.user;
    if (!user) return unauthenticated();

    const body = (await request.json().catch(() => ({}))) as UnsubscribeBody;
    const endpoint = body.endpoint || body.subscription?.endpoint;

    const { error, otherDevices } = await stopAlertsTo(supabase, user.id, endpoint);
    if (error) return NextResponse.json({ ok: false, error }, { status: 400 });
    await record({ type: 'alert', channel: 'app', metric: 'stopped' });

    return NextResponse.json({ ok: true, otherDevices });
  } catch (error) {
    return NextResponse.json({ ok: false, error: error instanceof Error ? error.message : 'Unknown error' }, { status: 500 });
  }
}
