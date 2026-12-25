import { NextRequest, NextResponse } from 'next/server';
import { daysBetween } from '@/lib/goal';
import {
  AnswerInput, AskedInput, depositQuestion, depositToAsk, nextDeposit,
  type DepositDue, type DepositMonth,
} from '@/lib/goal-deposits';
import { selectGoalMonths } from '@/lib/goal-months-read';
import { GOAL_COLUMNS, planFromRow, type SavedGoal } from '@/lib/goal-input';
import { createSupabaseServerClient } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';

/**
 * The signed-in reader's monthly amount (account_deposits, migration 133). GET answers what to ask, what
 * is next and their history. POST says the question has been shown, so it is not shown again. PUT keeps
 * an answer, from the question or later from the history, with the amount they added when it was not the agreed one. DELETE removes their whole history: every answer and
 * reason. Told their day, it keeps the latest month already asked about as asked, with no answer, so the question
 * does not come back.
 *
 * Every call runs under the reader's own session, so row access holds them to their own rows. The amount
 * and the day are worked out here from their saved goal, never taken from the browser. `unavailable`
 * means there is nowhere to keep it yet, and never "no history".
 */
const unavailable = () => NextResponse.json({ ok: false, unavailable: true });
const signIn = () => NextResponse.json({ ok: false, error: 'Sign in to see your monthly amount.' }, { status: 401 });
const failed = () => NextResponse.json({ ok: false }, { status: 500 });
const refused = () => NextResponse.json({ ok: false, error: 'Lyra could not read that answer.' }, { status: 400 });
/** Postgres and PostgREST's ways of saying the table is not there. */
const notApplied = (code: string | undefined) => code === '42P01' || code === 'PGRST205';

/** Their own calendar day is never more than a day from the server's (UTC). */
function isToday(day: string): boolean {
  const off = daysBetween(new Date().toISOString().slice(0, 10), day);
  return off !== null && Math.abs(off) <= 1;
}

type Client = NonNullable<Awaited<ReturnType<typeof createSupabaseServerClient>>>;

async function open(): Promise<{ supabase: Client; userId: string } | NextResponse> {
  const supabase = await createSupabaseServerClient();
  if (!supabase) return unavailable();
  const { data, error } = await supabase.auth.getUser();
  if (data.user) return { supabase, userId: data.user.id };
  return error?.name === 'AuthRetryableFetchError' ? failed() : signIn();
}

async function read({ supabase, userId }: { supabase: Client; userId: string }): Promise<{ goal: SavedGoal | null; months: DepositMonth[]; /** A different amount can be kept (migration 146). */ differs: boolean } | NextResponse> {
  const [plan, kept] = await Promise.all([
    supabase.from('account_goals').select(GOAL_COLUMNS).eq('user_id', userId).maybeSingle(),
    selectGoalMonths(supabase, userId),
  ]);
  if (plan.error) return notApplied(plan.error.code) ? unavailable() : failed();
  // A goal or a month that cannot be read is a failure, never "none".
  if ('error' in kept) return notApplied(kept.error) ? unavailable() : failed();
  const goal = plan.data ? planFromRow(plan.data) : null;
  return plan.data && !goal ? failed() : { goal, months: kept.months, differs: kept.differs };
}

/** The row for a month Lyra is asking about. A second write of the same month changes nothing. */
const askedRow = (userId: string, ask: DepositDue, today: string) => ({
  user_id: userId, month: ask.month, agreed_amount: ask.amount, currency: ask.currency, due_on: ask.dueOn, asked_on: today,
});
const once = { onConflict: 'user_id,month', ignoreDuplicates: true };

export async function GET(request: NextRequest) {
  try {
    const session = await open();
    if (session instanceof NextResponse) return session;
    const today = request.nextUrl.searchParams.get('today') ?? '';
    if (!isToday(today)) return refused();
    const held = await read(session);
    if (held instanceof NextResponse) return held;
    const { goal, months } = held;
    const ask = goal && depositToAsk(goal, months, today);
    return NextResponse.json({
      ok: true,
      ask: ask && { ...ask, question: depositQuestion(ask.dueOn) },
      next: goal && nextDeposit(goal, months, today),
      history: months,
      differs: held.differs,
    });
  } catch {
    return failed();
  }
}

export async function POST(request: NextRequest) {
  try {
    const session = await open();
    if (session instanceof NextResponse) return session;
    const sent = AskedInput.safeParse(await request.json().catch(() => null));
    if (!sent.success || !isToday(sent.data.today)) return refused();
    const held = await read(session);
    if (held instanceof NextResponse) return held;
    if (held.months.some((kept) => kept.month === sent.data.month)) return NextResponse.json({ ok: true });
    const ask = held.goal && depositToAsk(held.goal, held.months, sent.data.today);
    if (ask?.month !== sent.data.month) return refused();
    const { error } = await session.supabase.from('account_deposits').upsert([askedRow(session.userId, ask, sent.data.today)], once);
    return error ? failed() : NextResponse.json({ ok: true });
  } catch {
    return failed();
  }
}

export async function PUT(request: NextRequest) {
  try {
    const session = await open();
    if (session instanceof NextResponse) return session;
    const sent = AnswerInput.safeParse(await request.json().catch(() => null));
    if (!sent.success || !isToday(sent.data.today)) return refused();
    const { today, month, answer, reason, amount } = sent.data;
    const held = await read(session);
    if (held instanceof NextResponse) return held;
    // Nowhere to keep a different amount yet: say so, and keep nothing in its place.
    if (amount !== undefined && !held.differs) return unavailable();
    if (!held.months.some((kept) => kept.month === month)) {
      const ask = held.goal && depositToAsk(held.goal, held.months, today);
      if (ask?.month !== month) return refused();
      const { error } = await session.supabase.from('account_deposits').upsert([askedRow(session.userId, ask, today)], once);
      if (error) return failed();
    }
    // The same answer again keeps its first day: "next month" is counted from it, and must not move.
    const before = held.months.find((kept) => kept.month === month);
    const answeredOn = (before?.answer === answer && before.answeredOn) || today;
    const { data, error } = await session.supabase
      .from('account_deposits')
      // The amount they gave goes with "I did add it" alone. The same answer saved again with no amount keeps the one given before.
      .update({ answer, reason: reason || null, answered_on: answeredOn, ...(held.differs && (answer !== 'added' || amount !== undefined) ? { added_amount: answer === 'added' ? amount : null } : {}) })
      .eq('user_id', session.userId)
      .eq('month', month)
      .select('month');
    // No row changed means the answer is not kept, whatever the database says about the call.
    return error || data?.length !== 1 ? failed() : NextResponse.json({ ok: true });
  } catch {
    return failed();
  }
}

export async function DELETE(request?: NextRequest) {
  try {
    const session = await open();
    if (session instanceof NextResponse) return session;
    // With their day, the latest month Lyra has already asked about stays asked: clearing must not bring the question back.
    const today = request?.nextUrl.searchParams.get('today') ?? '';
    const held = isToday(today) ? await read(session) : null;
    if (held instanceof NextResponse) return held;
    const again = held?.goal ? depositToAsk(held.goal, [], today) : null;
    const wasAsked = again !== null && held !== null && held.months.some((kept) => kept.month === again.month);
    const { error } = await session.supabase.from('account_deposits').delete().eq('user_id', session.userId);
    if (error) return notApplied(error.code) ? unavailable() : failed();
    // Their answers and reasons are gone either way. If this one write fails the only cost is being asked once more.
    if (again && wasAsked) await session.supabase.from('account_deposits').upsert([askedRow(session.userId, again, today)], once);
    return NextResponse.json({ ok: true });
  } catch {
    return failed();
  }
}
