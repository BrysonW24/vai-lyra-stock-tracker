import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { MAX_GOAL_AMOUNT } from '@/lib/goal-input';
import { readGoalRoad } from '@/lib/goal-road-read';
import { readSavedGoal } from '@/lib/goal-saved';

export const dynamic = 'force-dynamic';

/** What Home already worked out from the reader's holdings and cash. It is a body, so no amount is in an address. */
const Body = z.object({ amountNow: z.number().finite().min(0).max(MAX_GOAL_AMOUNT), currency: z.string().regex(/^[A-Z]{3}$/) }).strict();

/**
 * The road to the signed-in reader's own goal, for Home's goal card when they switch to it. The goal is read from
 * their account and never taken from the browser. Only what is worked out from the market history is sent: its
 * months may not be passed on (us-market-history.ts).
 */
export async function POST(request: NextRequest) {
  const sent = Body.safeParse(await request.json().catch(() => null));
  if (!sent.success) return NextResponse.json({ ok: false }, { status: 400 });
  const saved = await readSavedGoal();
  if (saved.state === 'signed_out') return NextResponse.json({ ok: false, error: 'Sign in to see the road to your goal.' }, { status: 401 });
  if (saved.state !== 'saved') return NextResponse.json({ ok: false }, { status: saved.state === 'none' ? 404 : 500 });
  // An amount in another currency can't start this road.
  if (saved.goal.currency !== sent.data.currency) return NextResponse.json({ ok: false }, { status: 409 });
  const road = await readGoalRoad(saved.goal, sent.data.amountNow).catch(() => null);
  return road ? NextResponse.json({ ok: true, road }) : NextResponse.json({ ok: false }, { status: 502 });
}
