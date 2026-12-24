import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { guardAiRoute } from '@/lib/api/ai-guard';
import { alertOwner, SIGN_IN_UNREAD } from '@/lib/trading/paper-account-repo';
import { PaperIdeaInput } from '@/lib/trading/paper-idea';
import { PAPER_BOT_MAX_SHARES } from '@/lib/trading/paper-try-limits';
import { checkPaperTry, fillPaperTry } from '@/lib/trading/paper-try';

export const dynamic = 'force-dynamic';

const order = { symbol: z.string().trim().min(1).max(12), quantity: z.number().int().min(1).max(PAPER_BOT_MAX_SHARES) };
const Asked = z.discriminatedUnion('action', [
  z.object({ action: z.literal('check'), ...order }).strict(),
  z.object({ action: z.literal('buy'), ...order, id: z.string().max(60), token: z.string().max(200), idea: PaperIdeaInput }).strict(),
]);

/**
 * Try an idea with pretend money: `check` is the first tap, `buy` the second (src/lib/trading/paper-try.ts).
 * No model is asked and no real order can be placed. The guard is the shared one, for its size and rate
 * limits. A pretend trade is only worth making where it is kept, so a visitor is asked to sign in.
 */
export async function POST(request: NextRequest) {
  try {
    const guard = await guardAiRoute<unknown>(request, { scope: 'paper-try' });
    if (!guard.ok) return guard.response;
    const asked = Asked.safeParse(guard.body);
    if (!asked.success) return NextResponse.json({ ok: false, reason: 'Enter a name and a whole number of shares.' }, { status: 400 });

    const reader = await alertOwner(guard);
    if (reader === 'unread') return NextResponse.json({ ok: false, reason: SIGN_IN_UNREAD }, { status: 503 });
    if (reader.owner === null) return NextResponse.json({ ok: false, signIn: true, reason: 'Sign in to keep a pretend trade.' }, { status: 401 });

    const { data } = asked;
    if (data.action === 'check') return NextResponse.json(await checkPaperTry({ symbol: data.symbol, quantity: data.quantity, caller: guard.identity }));
    return NextResponse.json(await fillPaperTry({ ...data, caller: guard.identity }));
  } catch {
    return NextResponse.json({ ok: false, reason: 'Check your practice account before you try again, because Lyra could not finish that.' }, { status: 500 });
  }
}
