import { NextResponse } from 'next/server';
import { getPaperAccountSummaryAuthAware } from '@/lib/trading/paper-account-repo';

export const dynamic = 'force-dynamic';

/**
 * Paper account analytics - the "where do I view + analyse it" surface for the paper bot.
 * Persisted + durable (per-user, RLS) for a signed-in user; in-memory session summary in demo mode.
 * An account that could not be read is a 503, so the page says so and asks again.
 * Returns open positions marked to the latest scan price, with simulated unrealised P/L.
 */
export async function GET() {
  const summary = await getPaperAccountSummaryAuthAware();
  return summary ? NextResponse.json(summary) : NextResponse.json({ ok: false }, { status: 503 });
}
