'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Action, Notice, TextAction, kitLabelClass } from '@/components/ScreenKit';
import { TextField } from '@/components/ScreenKitForms';
import { Sentences } from '@/components/Sentences';
import { DEPOSIT_ANSWERS, MAX_REASON, type DepositAnswer } from '@/lib/goal-deposits';
import { ANSWER_NOT_SAVED, ANSWER_UNSURE, RESTART_AHEAD, answeredNote, askLabel, monthName, typedAmount, type MonthlyNow } from '@/lib/goal-monthly';

const ROUTE = '/api/account/goal/deposits';
const JSON_HEAD = { 'content-type': 'application/json' };
/** An answer slower than this is told as one that never came. */
const ANSWER_LIMIT_MS = 20_000;
/** Where the months are kept, on Your goal. */
export const MONTHS_HREF = '/goal#months';
const PART = 'mt-[4px] grid gap-[12px] border-t border-line pt-[12px]';
/** The same piece as a card of its own, at the top of Your goal. */
const CARD_PART = 'terminal-panel grid gap-[12px] rounded-panel px-4 py-[12px]';
/** The month this device last answered. A page the browser kept from before the answer (Back) would otherwise ask it again. */
const ANSWERED_KEY = 'lyra.goal.monthAnswered';
function answeredHere(month: string): boolean {
  try {
    return window.sessionStorage.getItem(ANSWERED_KEY) === month;
  } catch {
    return false;
  }
}
function rememberAnswered(month: string): void {
  try {
    window.sessionStorage.setItem(ANSWERED_KEY, month);
  } catch {
    /* Nowhere to remember it: the page is read again below, which is what matters. */
  }
}

/** Said on this page when the months list answers a month, or keeps one as not answered. */
const SETTLED_EVENT = 'lyra:goal-month-settled';
/** The months list has settled this month: a question still up for it on this page goes, so it cannot write over what the list kept. */
export function monthSettledHere(month: string): void {
  try {
    window.dispatchEvent(new CustomEvent<string>(SETTLED_EVENT, { detail: month }));
  } catch {
    /* A browser with no events of its own: the page is read again after the change, which is what matters. */
  }
}

/**
 * The monthly question (goal-monthly-v3.html, frames 1 to 3c), in the goal card on Home and, the same piece, at the
 * top of Your goal. Lyra cannot see a bank account, so the day after the reader's own day it asks, one time across
 * both places: once the question has been on the screen the route keeps the month as asked, and a later visit does
 * not ask again. A question further down a page the reader never scrolled to has not been asked. An answer is kept,
 * the page is read again so no other place still asks, and one note takes the question's place until the reader
 * leaves. The question is in the page as it is first drawn, so nothing under it moves until the reader presses.
 *
 * After a skipped or doubled month the path starts again from what the reader has today. The question says so before
 * an answer is given. The route does it, from the goal as it is saved at that moment, and keeps the earlier start on
 * the month; the note then says the path started again. After "I did add it" a different amount can be given.
 */
export function MonthlyQuestion({ monthly: latest, card = false }: { monthly: MonthlyNow; /** A card of its own, not a part of one. */ card?: boolean }) {
  // As first drawn: the page is read again once an answer is kept, and the note stays where the question was.
  const [monthly] = useState(latest);
  const { ask, today } = monthly;
  const router = useRouter();
  const question = useRef<HTMLDivElement>(null);
  const [gone, setGone] = useState(false);
  const [step, setStep] = useState<'ask' | 'why' | DepositAnswer>('ask');
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  /** `unsure`: no answer came back, so it may have been kept. */
  const [failed, setFailed] = useState<false | 'refused' | 'unsure'>(false);
  /** What the route said when it started the path again: the lines for the note. */
  const [restarted, setRestarted] = useState<string[]>([]);
  /** The amount given in place of the agreed one, and the box it is typed in. */
  const [given, setGiven] = useState<number | null>(null);
  const [differing, setDiffering] = useState(false);
  const [typed, setTyped] = useState('');
  const [badAmount, setBadAmount] = useState(false);
  const note = useRef<HTMLDivElement>(null);
  const month = ask?.month;
  /** The Different amount part: the box takes the focus when it opens, and its button takes it back when it closes. */
  const amountPart = useRef<HTMLDivElement>(null);
  const wasDiffering = useRef(false);
  useEffect(() => {
    if (differing) amountPart.current?.querySelector('input')?.focus();
    else if (wasDiffering.current) amountPart.current?.querySelector('button')?.focus();
    wasDiffering.current = differing;
  }, [differing]);

  // Before the first paint, so a page kept from before the answer never shows the question again.
  useLayoutEffect(() => {
    if (month && answeredHere(month)) setGone(true);
  }, [month]);
  // The months list on this page answered this month, or cleared down to it: the question goes, here and on a kept copy.
  useEffect(() => {
    if (!month) return;
    const settled = (event: Event) => {
      if ((event as CustomEvent<string>).detail !== month) return;
      rememberAnswered(month);
      setGone(true);
    };
    window.addEventListener(SETTLED_EVENT, settled);
    return () => window.removeEventListener(SETTLED_EVENT, settled);
  }, [month]);
  // Asked means seen: the route is told once at least half of the question is on the screen, and keeps the month as asked.
  useEffect(() => {
    if (!month || gone) return;
    const tell = () => void fetch(ROUTE, { method: 'POST', headers: JSON_HEAD, body: JSON.stringify({ today, month }) }).catch(() => {});
    const seen = question.current;
    // A browser that cannot say what is on the screen: drawn counts as asked, so it is still asked once.
    if (typeof IntersectionObserver === 'undefined' || !seen) return tell();
    const watch = new IntersectionObserver(
      (entries) => {
        if (!entries.some((entry) => entry.isIntersecting)) return;
        watch.disconnect();
        tell();
      },
      { threshold: 0.5 },
    );
    watch.observe(seen);
    return () => watch.disconnect();
  }, [month, today, gone]);
  // The buttons go when an answer is kept, so the focus moves to the words that replace them.
  useEffect(() => {
    if (step !== 'ask' && step !== 'why') note.current?.focus();
  }, [step]);

  if (!ask || gone) return null;
  const part = card ? CARD_PART : PART;

  /** Sends an answer. What the route kept, or null when it kept nothing. It throws when no whole answer came back. */
  const put = async (body: unknown): Promise<{ restarted?: unknown } | null> => {
    const sent = await fetch(ROUTE, { method: 'PUT', headers: JSON_HEAD, body: JSON.stringify(body), signal: AbortSignal.timeout(ANSWER_LIMIT_MS) });
    const kept = (await sent.json().catch(() => null)) as { ok?: boolean; restarted?: unknown } | null;
    if (sent.ok && !kept) throw new Error('the answer was cut off');
    return sent.ok && kept?.ok === true ? kept : null;
  };
  async function keep(answer: DepositAnswer, why = '') {
    setBusy(true);
    setFailed(false);
    try {
      // With a skipped or doubled month goes what the reader has today: the route starts the path again from it.
      const kept = await put({ today, month, answer, ...(why.trim() ? { reason: why.trim() } : {}), ...(answer !== 'added' && monthly.restart ? { amountNow: monthly.restart.amountNow } : {}) });
      if (!kept) return setFailed('refused');
      if (Array.isArray(kept.restarted)) setRestarted(kept.restarted.filter((line): line is string => typeof line === 'string'));
      if (month) rememberAnswered(month);
      setStep(answer);
      // The other place that asks, the path line, and any copy of this page the browser keeps are read again.
      router.refresh();
    } catch {
      setFailed('unsure');
    } finally {
      setBusy(false);
    }
  }
  const words = failed === 'unsure' ? ANSWER_UNSURE : ANSWER_NOT_SAVED;
  const trouble = failed ? <Notice kind="trouble" headline={words.headline} lines={[...words.lines]} link={failed === 'unsure' ? { label: 'See your months', href: MONTHS_HREF } : undefined} /> : null;
  // Said before an answer is given, wherever a skipped or doubled month would move the path.
  const ahead = monthly.restart ? <p className="text-small text-ink-3">{RESTART_AHEAD}</p> : null;

  if (step !== 'ask' && step !== 'why') {
    // "We'll double it next month" is twice the usual amount for the next one to come, and never more.
    const next = monthly.next && step === 'double_next' ? { ...monthly.next, amount: monthly.usual * 2, doubled: true } : monthly.next;
    const said = answeredNote(step, given === null ? ask : { ...ask, amount: given }, next, restarted);
    if (step !== 'added' || !monthly.differs) {
      return (
        <div ref={note} tabIndex={-1} data-monthly="kept" className={`${part} outline-none`}>
          <Notice headline={said.headline} lines={said.lines} link={{ label: 'See your months', href: MONTHS_HREF }} />
        </div>
      );
    }
    const saveAmount = async () => {
      const amount = typedAmount(typed);
      setBadAmount(amount === null);
      if (amount === null) return;
      setBusy(true);
      setFailed(false);
      try {
        if (!(await put({ today, month, answer: 'added', amount }))) return setFailed('refused');
        setGiven(amount);
        setDiffering(false);
        // Your months, on this page or a kept copy, list the amount and the total as they now are.
        router.refresh();
      } catch {
        setFailed('unsure');
      } finally {
        setBusy(false);
      }
    };
    return (
      <div ref={note} tabIndex={-1} data-monthly="kept" className={`${part} outline-none`}>
        <Notice headline={said.headline} lines={said.lines} />
        <div ref={amountPart} className="contents">
          {differing ? (
            <form
              className="grid gap-[12px]"
              onSubmit={(event) => {
                event.preventDefault();
                void saveAmount();
              }}
            >
              <TextField label={`What you added for ${monthName(ask.month)}`} value={typed} onChange={setTyped} inputMode="decimal" placeholder="e.g. 350" error={badAmount ? 'Enter an amount above zero.' : undefined} input={{ enterKeyHint: 'done', maxLength: 16 }} />
              {failed ? <p role="alert" className="text-sub text-ink-2">{failed === 'unsure' ? "No answer came back, so Lyra can't tell whether that amount saved." : 'Lyra could not keep that amount.'}</p> : null}
              <div className="grid grid-cols-2 gap-[8px]">
                <Action type="submit" quiet wide disabled={busy}>Save</Action>
                <Action quiet wide disabled={busy} onClick={() => { setDiffering(false); setFailed(false); setBadAmount(false); }}>Cancel</Action>
              </div>
            </form>
          ) : (
            <p className="flex flex-wrap gap-x-[16px]">
              <TextAction label="Different amount" onClick={() => setDiffering(true)} />
              <TextAction label="See your months" href={MONTHS_HREF} />
            </p>
          )}
        </div>
      </div>
    );
  }

  if (step === 'why') {
    return (
      <form
        data-monthly="why"
        className={part}
        onSubmit={(event) => {
          event.preventDefault();
          void keep('skipped', reason);
        }}
      >
        <div>
          <p className={kitLabelClass}>{askLabel(ask)}</p>
          <p className="mt-[4px] text-body font-semibold text-ink">{DEPOSIT_ANSWERS.skipped}</p>
        </div>
        {trouble}
        <TextField
          label={<Sentences plain headline="What got in the way?" lines={['Only if you want to say']} />}
          value={reason}
          onChange={(typed) => setReason(typed.slice(0, MAX_REASON))}
          placeholder="e.g. car repairs"
          input={{ maxLength: MAX_REASON, enterKeyHint: 'done' }}
        />
        <div className="grid grid-cols-2 gap-[8px]">
          <Action type="submit" quiet wide disabled={busy}>Save</Action>
          <Action quiet wide disabled={busy} onClick={() => void keep('skipped')}>No reason</Action>
        </div>
        {ahead}
      </form>
    );
  }

  return (
    <div ref={question} data-monthly="ask" className={part}>
      <div>
        <p className={kitLabelClass}>{askLabel(ask)}</p>
        <p className="mt-[4px] text-body font-semibold text-ink">
          <span className="block">{ask.question[0]}</span>
          <span className="block">{ask.question[1]}</span>
        </p>
      </div>
      {trouble}
      <Action quiet wide disabled={busy} onClick={() => void keep('added')}>{DEPOSIT_ANSWERS.added}</Action>
      <Action quiet wide disabled={busy} onClick={() => void keep('double_next')}>{DEPOSIT_ANSWERS.double_next}</Action>
      <Action quiet wide disabled={busy} onClick={() => setStep('why')}>{DEPOSIT_ANSWERS.skipped}</Action>
      <p className="text-small text-ink-3">Lyra cannot see your bank, so it asks once.</p>
      {ahead}
    </div>
  );
}
