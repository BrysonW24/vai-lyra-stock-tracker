import { NextRequest, NextResponse } from 'next/server';
import { listSales, putBackSales, removeSales } from '@/lib/portfolio-import/saved-sales';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { MAX_SOLD_LOTS } from '@/lib/true-return/sold-lots';

export const dynamic = 'force-dynamic';

/**
 * The sales a signed-in person's broker imports saved: list them, remove some, put a removal back. They only ever
 * reach their own rows. What to act on comes in the body, never the address, and an error is answered with a word
 * and written nowhere, because the database's own message can quote a row.
 */
const answer = (body: Record<string, unknown>, status = 200) =>
  NextResponse.json(body, { status, headers: { 'Cache-Control': 'private, no-store' } });

type Client = NonNullable<Awaited<ReturnType<typeof createSupabaseServerClient>>>;

async function forReader(act: (supabase: Client, userId: string) => Promise<NextResponse>): Promise<NextResponse> {
  try {
    const supabase = await createSupabaseServerClient();
    if (!supabase) return answer({ ok: false, demo: true });
    const { data } = await supabase.auth.getUser();
    if (!data.user) return answer({ ok: false }, 401);
    return await act(supabase, data.user.id);
  } catch {
    return answer({ ok: false, why: 'failed' }, 500);
  }
}

const bodyOf = async (request: NextRequest): Promise<Record<string, unknown>> => {
  const body: unknown = await request.json().catch(() => null);
  return body && typeof body === 'object' ? (body as Record<string, unknown>) : {};
};
const ID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const TIME = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/;

export async function GET() {
  return forReader(async (supabase, userId) => {
    const sales = await listSales(supabase, userId);
    return sales ? answer({ ok: true, sales }) : answer({ ok: false, why: 'failed' }, 500);
  });
}

/** `{ ids }`: one id for each sale to remove. All of them go, or none. */
export async function DELETE(request: NextRequest) {
  return forReader(async (supabase, userId) => {
    const { ids } = await bodyOf(request);
    if (!Array.isArray(ids) || !ids.length || ids.length > MAX_SOLD_LOTS || !ids.every((id) => typeof id === 'string' && ID.test(id))) {
      return answer({ ok: false, why: 'failed' }, 400);
    }
    const removal = await removeSales(supabase, userId, [...new Set(ids as string[])]);
    return answer({ ...removal }, removal.ok ? 200 : removal.why === 'gone' ? 409 : 500);
  });
}

/** `{ removedAt }`: the time the removal answered with. */
export async function POST(request: NextRequest) {
  return forReader(async (supabase, userId) => {
    const { removedAt } = await bodyOf(request);
    if (typeof removedAt !== 'string' || !TIME.test(removedAt) || Number.isNaN(Date.parse(removedAt))) return answer({ ok: false, why: 'failed' }, 400);
    const back = await putBackSales(supabase, userId, removedAt);
    return answer({ ...back }, back.ok ? 200 : back.why === 'newer' ? 409 : 500);
  });
}
