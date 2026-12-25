import { NextRequest, NextResponse } from 'next/server';
import { daysBetween } from '@/lib/goal';
import {
  AnswerInput, AskedInput, depositQuestion, depositToAsk, nextDeposit,
  type DepositDue, type DepositMonth,
} from '@/lib/goal-deposits';
import { selectGoalMonths } from '@/lib/goal-months-read';
import { GOAL_COLUMNS, planFromRow, saveArgsFromPlan, type SavedGoal } from '@/lib/goal-input';
import { latestMonth, pathRestart } from '@/lib/goal-monthly';
import { createSupabaseServerClient } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';

/**
 * The signed-in reader's monthly amount (account_deposits, migration 133). GET answers what to ask, what
 * is next and their history. POST says the question has been shown, so it is not shown again. PUT keeps
 * an answer, from the question or later from the history, with the amount they added when it was not the agreed one.
 * DELETE clears their history: every answer, reason and amount goes, and the latest month asked about stays, as not
 * answered, so the question does not come back.
 *
 * A skipped or doubled month answered from the question, with what the reader has today, starts their path again:
 * the goal as it is saved NOW keeps its target, date and monthly amount and takes a new start, and the start it had
 * before is kept on that month (migration 148). Once for a month, and only where that earlier start can be kept.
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

async function read({ supabase, userId }: { supabase: Client; userId: string }): Promise<{ goal: SavedGoal | null; months: DepositMonth[]; /** A different amount can be kept (migration 146). */ differs: boolean; /** Where a path started before can be kept (migration 148). */ keeps: boolean } | NextResponse> {
  const [plan, kept] = await Promise.all([
    supabase.from('account_goals').select(GOAL_COLUMNS).eq('user_id', userId).maybeSingle(),
    selectGoalMonths(supabase, userId),
  ]);
  if (plan.error) return notApplied(plan.error.code) ? unavailable() : failed();
  // A goal or a month that cannot be read is a failure, never "none".
  if ('error' in kept) return notApplied(kept.error) ? unavailable() : failed();
  const goal = plan.data ? planFromRow(plan.data) : null;
  return plan.data && !goal ? failed() : { goal, months: kept.months, differs: kept.differs, keeps: kept.keeps };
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
    const { today, month, answer, reason, amount, amountNow } = sent.data;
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
    // The path starts again once for a month, from the goal as it is saved now, and only where its earlier start can be kept.
    const goal = held.goal;
    const again = goal && amountNow !== undefined && answer !== 'added' && held.keeps && before?.pathStartOn === undefined ? pathRestart(goal, amountNow, today, held.months) : null;
    const { data, error } = await session.supabase
      .from('account_deposits')
      // The amount they gave goes with "I did add it" alone. The same answer saved again with no amount keeps the one given before.
      .update({
        answer,
        reason: reason || null,
        answered_on: answeredOn,
        ...(held.differs && (answer !== 'added' || amount !== undefined) ? { added_amount: answer === 'added' ? amount : null } : {}),
        // The earlier start is kept with the answer, before the goal is touched, so it cannot be lost.
        ...(again && goal ? { path_start_amount: goal.startAmount, path_start_on: goal.startDate } : {}),
      })
      .eq('user_id', session.userId)
      .eq('month', month)
      .select('month');
    // No row changed means the answer is not kept, whatever the database says about the call.
    if (error || data?.length !== 1) return failed();
    if (!again || !goal) return NextResponse.json({ ok: true });
    // A save that throws is a save that failed: the same is done for both.
    const moved = await Promise.resolve(session.supabase.rpc('save_account_goal', saveArgsFromPlan({ ...again.plan, currency: goal.currency }))).catch(() => ({ error: true as const }));
    if (moved.error) {
      // The answer is kept and the path is where it was, so the month must not say it moved.
      await session.supabase.from('account_deposits').update({ path_start_amount: null, path_start_on: null }).eq('user_id', session.userId).eq('month', month);
      return NextResponse.json({ ok: true });
    }
    return NextResponse.json({ ok: true, restarted: again.lines });
  } catch {
    return failed();
  }
}

export async function DELETE() {
  try {
    const session = await open();
    if (session instanceof NextResponse) return session;
    const held = await read(session);
    if (held instanceof NextResponse) return held;
    // The latest month Lyra asked about stays, as not answered and still listed, so the question does not come back.
    const latest = latestMonth(held.months);
    if (!latest) return NextResponse.json({ ok: true });
    // The month that stays is blanked first: if that fails, nothing has gone.
    // What they said goes with the answer: the amount they gave, and where the path started before it.
    const blank = { answer: null, reason: null, answered_on: null, ...(held.differs ? { added_amount: null } : {}), ...(held.keeps ? { path_start_amount: null, path_start_on: null } : {}) };
    const { data, error } = await session.supabase.from('account_deposits').update(blank).eq('user_id', session.userId).eq('month', latest.month).select('month');
    if (error || data?.length !== 1) return failed();
    const gone = await session.supabase.from('account_deposits').delete().eq('user_id', session.userId).neq('month', latest.month);
    return gone.error ? failed() : NextResponse.json({ ok: true });
  } catch {
    return failed();
  }
}
