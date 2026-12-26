'use client';

import { CalendarDays } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { Action, EmptyState, Notice, PlainRow, TextAction } from '@/components/ScreenKit';
import { TryAgain } from '@/components/TryAgain';
import { ChoiceList, Sheet, TextField } from '@/components/ScreenKitForms';
import { Sentences } from '@/components/Sentences';
import { formatWholeCurrency } from '@/lib/format';
import { MAX_REASON, type DepositAnswer, type DepositDue, type DepositMonth } from '@/lib/goal-deposits';
import { ANSWER_LIMIT_MS, MONTHS_ASKED_EVENT, monthSettledHere } from '@/components/goal/MonthlyQuestion';
import { MONTHS_NOT_LOADED, amountSaid, answerChoices, askedMonth, canClear, clearWords, dueLine, latestMonth, monthName, nothingAsked, pathBeforeLines, saidTotal, saidWords, shortDay, usualLine, type MonthlyNow } from '@/lib/goal-monthly';

const ROUTE = '/api/account/goal/deposits';
const CARD = 'terminal-panel rounded-panel px-4';
const TITLE = '-mx-4 px-[16px] pb-[4px] pt-[12px] text-body font-[650] text-ink';
const MORE = 'pb-[12px] text-sub text-ink-2';

/**
 * Your monthly amount and what you said, month by month, on Your goal (goal-monthly-v3.html, frames 4 to 6). A month
 * opens to be answered late or changed, and every answer can be cleared, asked first: the latest month stays listed
 * as not answered, so the question does not come back. The amounts are what the
 * reader said they added, so the column adds up to the total above it.
 */
export function YourMonths({ monthly, months: first, noGoal = false }: { monthly: MonthlyNow; months: DepositMonth[]; /** They cleared their goal and these months are still kept: listed to see and clear. */ noGoal?: boolean }) {
  const [months, setMonths] = useState(first);
  const [next, setNext] = useState<DepositDue | null>(monthly.next);
  const [open, setOpen] = useState<DepositMonth | null>(null);
  const [picked, setPicked] = useState<DepositAnswer | null>(null);
  const [reason, setReason] = useState('');
  const [clearing, setClearing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);
  /** The list is being read again after an answer above that may have been kept, or that reading failed. Until it is read the list could be wrong, so it is not shown. */
  const [again, setAgain] = useState<{ at: 'reading' | 'failed' | 'signed-out'; settles: string | null } | null>(null);
  const money = (amount: number, currency = monthly.currency) => formatWholeCurrency(amount, currency);
  const router = useRouter();
  // The month being asked about above is listed too, as not answered, before its row is kept. It is answered above, not here.
  const asked = monthly.ask && !months.some((kept) => kept.month === monthly.ask?.month) ? askedMonth(monthly.ask, monthly.today) : null;
  const listed = asked ? [asked, ...months] : months;
  const total = saidTotal(months);
  // A reader who adds nothing each month now sees what they said before and can clear it. No month opens to be answered or changed.
  const adds = monthly.usual > 0;
  const clearSaid = clearWords(months, adds ? money(monthly.usual) : null, asked, noGoal);
  // The page is read again when the question above is answered: the list then shows that answer too.
  useEffect(() => {
    setMonths(first);
    setNext(monthly.next);
  }, [first, monthly.next]);

  /** Reads the months again after a change, so the list and the next amount are what is kept. */
  const reread = useCallback(async (signal?: AbortSignal): Promise<DepositMonth[]> => {
    const got = await fetch(`${ROUTE}?today=${monthly.today}`, { signal });
    const read = (await got.json().catch(() => null)) as { ok?: boolean; history?: DepositMonth[]; next?: DepositDue | null } | null;
    if (got.status === 401) throw new Error('signed out');
    if (!got.ok || !read?.ok || !Array.isArray(read.history)) throw new Error('not read');
    setMonths(read.history);
    setNext(read.next ?? null);
    return read.history;
  }, [monthly.today]);
  const readAgain = useCallback(async (settles: string | null) => {
    setAgain({ at: 'reading', settles });
    try {
      const history = await reread(AbortSignal.timeout(ANSWER_LIMIT_MS));
      setAgain(null);
      // It was kept: the question for it goes, and what else this page says about the goal is read again.
      if (settles && history.some((kept) => kept.month === settles && kept.answer !== null)) {
        monthSettledHere(settles);
        router.refresh();
      }
    } catch (error) {
      setAgain({ at: error instanceof Error && error.message === 'signed out' ? 'signed-out' : 'failed', settles });
    }
  }, [reread, router]);
  useEffect(() => {
    const asked = (event: Event) => void readAgain((event as CustomEvent<string | null>).detail);
    window.addEventListener(MONTHS_ASKED_EVENT, asked);
    return () => window.removeEventListener(MONTHS_ASKED_EVENT, asked);
  }, [readAgain]);
  async function change(what: string, send: () => Promise<Response>, done: () => void) {
    setBusy(true);
    setFailed(null);
    try {
      const sent = await send();
      const kept = (await sent.json().catch(() => null)) as { ok?: boolean } | null;
      if (!sent.ok || !kept?.ok) throw new Error('not kept');
      await reread();
      done();
      // The question above, the card on Home and any copy of this page the browser keeps are read again.
      router.refresh();
    } catch {
      setFailed(what);
    } finally {
      setBusy(false);
    }
  }
  function openMonth(kept: DepositMonth) {
    setFailed(null);
    setPicked(kept.answer);
    setReason(kept.reason ?? '');
    setOpen(kept);
  }
  const save = () =>
    open && picked
      ? change(
          'Lyra could not keep that answer.',
          () => fetch(ROUTE, { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ today: monthly.today, month: open.month, answer: picked, ...(picked === 'skipped' && reason.trim() ? { reason: reason.trim() } : {}) }) }),
          () => {
            // A question still up for this month on this page goes: the list has its answer now.
            monthSettledHere(open.month);
            setOpen(null);
          },
        )
      : undefined;
  const clear = () =>
    change(
      'Lyra could not clear your months.',
      async () => {
        // The month being asked about above is kept as asked first, so it is the one that stays, as the sheet says.
        // If it cannot be kept, nothing is cleared: clearing then would keep an older month than the sheet named.
        if (asked) {
          const keptAsked = await fetch(ROUTE, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ today: monthly.today, month: asked.month }) });
          const said = (await keptAsked.json().catch(() => null)) as { ok?: boolean } | null;
          if (!keptAsked.ok || !said?.ok) throw new Error('not asked');
        }
        return fetch(ROUTE, { method: 'DELETE' });
      },
      () => {
        // The month that stays is not asked about again: a question still up for it on this page goes too.
        const stays = latestMonth(listed);
        if (stays) monthSettledHere(stays.month);
        setClearing(false);
      },
    );
  const trouble = failed ? <p role="alert" className="text-sub text-ink-2">{failed}</p> : null;

  if (again) {
    return (
      <div id="months" data-your-months={again.at} className="grid min-h-[320px] min-w-0 scroll-mt-20 content-start gap-[16px]">
        {again.at === 'reading' ? <p role="status" className="px-[4px] text-sub text-ink-3">Reading your months again...</p>
          : again.at === 'signed-out' ? <Notice kind="trouble" headline="You are signed out." lines={['Sign in to see your months.']} link={{ label: 'Sign in', href: '/auth/login' }} />
          : <>
              <Notice kind="trouble" headline={MONTHS_NOT_LOADED.headline} lines={[...MONTHS_NOT_LOADED.lines]} />
              <Action quiet wide onClick={() => void readAgain(again.settles)}>Try again</Action>
            </>}
      </div>
    );
  }
  return (
    <div id="months" data-your-months className="grid min-w-0 scroll-mt-20 gap-[16px]">
      {adds ? (
        <section aria-label="Your monthly amount" className={CARD}>
          <h2 className={TITLE}>Your monthly amount</h2>
          <p className={MORE}>{usualLine(monthly)}</p>
          {next ? <ul><PlainRow tall name={shortDay(next.dueOn)} second="Next" value={money(next.amount, next.currency)} /></ul> : null}
        </section>
      ) : null}
      {listed.length > 0 ? (
        <>
          <section aria-label="What you said" className={CARD}>
            <h2 className={TITLE}>What you said</h2>
            {total ? <p className={MORE}>{total}</p> : null}
            <ul>
              {listed.map((kept) => {
                const said = amountSaid(kept);
                return said === null ? (
                  <li key={kept.month} className="flex min-h-[52px] items-center gap-3 border-b border-line py-1.5 last:border-b-0">
                    <span className="min-w-0 flex-1">
                      <span className="block text-[16px] font-semibold leading-6 text-ink">{monthName(kept.month)}</span>
                      <span className="mt-0.5 block text-xs text-ink-3">{saidWords(kept)}</span>
                    </span>
                    {kept === asked || !adds ? null : <TextAction label="Answer" ariaLabel={`Answer for ${monthName(kept.month)}`} onClick={() => openMonth(kept)} />}
                  </li>
                ) : adds ? (
                  <PlainRow key={kept.month} tall chevron name={monthName(kept.month)} second={saidWords(kept)} value={money(said, kept.currency)} onClick={() => openMonth(kept)} />
                ) : (
                  <PlainRow key={kept.month} tall name={monthName(kept.month)} second={saidWords(kept)} value={money(said, kept.currency)} />
                );
              })}
            </ul>
          </section>
          {canClear(months) ? <p className="px-[4px]"><TextAction label="Clear these months" onClick={() => { setFailed(null); setClearing(true); }} /></p> : null}
        </>
      ) : (
        <section aria-label="What you said" className={CARD}>
          <EmptyState icon={CalendarDays} group="research" {...nothingAsked(next)} />
        </section>
      )}

      <Sheet open={open !== null} title={open ? monthName(open.month) : ''} onClose={() => setOpen(null)}>
        {open ? (
          <div className="grid gap-[12px]">
            <p className="text-sub text-ink-2"><Sentences plain headline={dueLine(open)} lines={open.answer ? [] : ['Not answered yet.']} /></p>
            {pathBeforeLines(open).length ? <p data-months="path-before" className="text-small text-ink-3"><Sentences plain headline={pathBeforeLines(open)[0]!} lines={pathBeforeLines(open).slice(1)} /></p> : null}
            <div className="-mx-4"><ChoiceList label={`What you did in ${monthName(open.month)}`} mark="pick" value={picked} onChange={setPicked} choices={answerChoices(open, monthly)} /></div>
            {picked === 'skipped' ? (
              <TextField label={<Sentences plain headline="What got in the way?" lines={['Only if you want to say']} />} value={reason} onChange={(typed) => setReason(typed.slice(0, MAX_REASON))} placeholder="e.g. car repairs" input={{ maxLength: MAX_REASON }} />
            ) : null}
            {trouble}
            <Action wide disabled={busy || !picked} onClick={() => void save()}>Save</Action>
          </div>
        ) : null}
      </Sheet>

      <Sheet open={clearing} title="Clear these months?" onClose={() => setClearing(false)}>
        <Notice kind="trouble" headline={clearSaid.headline} lines={clearSaid.lines} />
        {trouble ? <div className="mt-[12px]">{trouble}</div> : null}
        <div className="mt-4 grid gap-2">
          <Action quiet wide disabled={busy} className="font-semibold" onClick={() => void clear()}>Clear these months</Action>
          <Action quiet wide onClick={() => setClearing(false)}>Keep them</Action>
        </div>
      </Sheet>
    </div>
  );
}

/** The months could not be read (goal-monthly-v3.html, "Your months did not load"): said so, with nothing in their place. */
export function MonthsNotLoaded() {
  return (
    <div id="months" data-your-months="failed" className="grid min-w-0 scroll-mt-20 gap-[16px]">
      <Notice kind="trouble" headline={MONTHS_NOT_LOADED.headline} lines={[...MONTHS_NOT_LOADED.lines]} />
      <TryAgain />
    </div>
  );
}
