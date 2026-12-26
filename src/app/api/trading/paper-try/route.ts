import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { guardAiRoute } from '@/lib/api/ai-guard';
import { alertOwner, SIGN_IN_UNREAD } from '@/lib/trading/paper-account-repo';
import { PaperIdeaInput } from '@/lib/trading/paper-idea';
import { PAPER_BOT_MAX_SHARES } from '@/lib/trading/paper-bot-link';
import { dollarLine } from '@/lib/trading/paper-dollar';
import { fillPaperTry, offerPaperTry, wasBought } from '@/lib/trading/paper-try';

export const dynamic = 'force-dynamic';
/** Seconds. The sheet waits a little longer than this (PretendTradeSheet.tsx), so it never gives up on a buy still being saved. */
export const maxDuration = 30;

const symbol = z.string().trim().min(1).max(12);
const shares = z.number().int().min(1).max(PAPER_BOT_MAX_SHARES);
const Asked = z.discriminatedUnion('action', [
  z.object({ action: z.literal('offer'), symbol, shares: shares.optional() }).strict(),
  z.object({ action: z.literal('bought'), symbol, quantity: shares, id: z.string().max(60), token: z.string().max(200) }).strict(),
  z.object({ action: z.literal('dollar') }).strict(),
  z.object({ action: z.literal('buy'), symbol, quantity: shares, id: z.string().max(60), token: z.string().max(200), upTo: z.number().positive().finite().optional(), idea: PaperIdeaInput }).strict(),
]);

const NOT_READ = 'Enter a name and a whole number of shares.';

/** The guard's refusals are codes for a machine, and the sheet shows a reason as it stands. It refuses before anything is saved. */
async function inWords(refused: NextResponse, asked: Request) {
  const { status, headers } = refused;
  if (status !== 429) return NextResponse.json({ ok: false, reason: NOT_READ }, { status });
  const buying = ((await asked.json().catch(() => null)) as { action?: unknown } | null)?.action === 'buy';
  const reason = buying ? 'Nothing was bought because of too many tries in a minute, so wait a moment and try again.' : 'Too many tries in a minute, so wait a moment and try again.';
  return NextResponse.json({ ok: false, reason }, { status, headers: { 'Retry-After': headers.get('Retry-After') ?? '60' } });
}

/**
 * Try an idea with pretend money: `offer` is the first tap, `buy` the second (src/lib/trading/paper-try.ts), `bought`
 * says whether an order was bought, and `dollar` is three months of the exchange rate for the sheet's second view.
 * No model is asked and no real order can be placed. The guard is the shared one, for its size and rate
 * limits. A pretend trade is only worth making where it is kept, so a visitor is asked to sign in.
 */
export async function POST(request: NextRequest) {
  let buying = false;
  try {
    const copy = request.clone();
    const guard = await guardAiRoute<unknown>(request, { scope: 'paper-try' });
    if (!guard.ok) return inWords(guard.response, copy);
    const asked = Asked.safeParse(guard.body);
    if (!asked.success) return NextResponse.json({ ok: false, reason: NOT_READ }, { status: 400 });

    buying = asked.data.action === 'buy';

    const reader = await alertOwner(guard);
    if (reader === 'unread') return NextResponse.json({ ok: false, reason: SIGN_IN_UNREAD }, { status: 503 });
    if (reader.owner === null) return NextResponse.json({ ok: false, signIn: true, reason: 'Sign in to keep a pretend trade.' }, { status: 401 });

    const { data } = asked;
    if (data.action === 'offer') return NextResponse.json(await offerPaperTry({ symbol: data.symbol, shares: data.shares, caller: guard.identity }));
    // What became of a buy the sheet has no answer for. It reads, and buys nothing.
    if (data.action === 'bought') return NextResponse.json(await wasBought({ ...data, caller: guard.identity }));
    // The line on "The dollar and this trade": public daily rates, the same for every reader.
    if (data.action === 'dollar') return NextResponse.json(await dollarLine());
    return NextResponse.json(await fillPaperTry({ ...data, caller: guard.identity }));
  } catch {
    // Only a buy may have saved something. The first tap saves nothing, so it never sends a reader to look for a trade.
    const reason = buying ? 'Check your practice account before you try again, because Lyra could not finish that.' : 'Lyra could not read a price just now, so try again.';
    return NextResponse.json({ ok: false, reason }, { status: 500 });
  }
}
