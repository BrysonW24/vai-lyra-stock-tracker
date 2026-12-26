import { NextResponse } from 'next/server';
import { readGoalSales } from '@/lib/goal-colour-read';
import { localDayIso } from '@/lib/local-day';

export const dynamic = 'force-dynamic';

/** Before any sale a file could hold, so every one is read. */
const FROM_THE_START = '1900-01-01';

/**
 * What the signed-in reader's own sales sold: which shares, what they cost and what they brought in, each sale once.
 * The same read the goal page makes, over all their sales, for the one return on Portfolio. It takes nothing from the caller, saves nothing, and says it failed when they could not all be read, which is never the same as none.
 */
export async function GET() {
  const answer = (body: Record<string, unknown>, status = 200) => NextResponse.json(body, { status, headers: { 'Cache-Control': 'private, no-store' } });
  const sold = await readGoalSales(localDayIso(new Date()), undefined, FROM_THE_START);
  if (!sold) return answer({ ok: false }, 503);
  // The split records are for the goal's sums, and hold years of closes: they are not sent.
  const { splits: _splits, ...sales } = sold;
  return answer({ ok: true, sold: sales });
}
