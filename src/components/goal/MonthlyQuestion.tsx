'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { Action, Notice, TextAction, kitLabelClass } from '@/components/ScreenKit';
import { TextField } from '@/components/ScreenKitForms';
import { Sentences } from '@/components/Sentences';
import { DEPOSIT_ANSWERS, MAX_REASON, type DepositAnswer } from '@/lib/goal-deposits';
import { answeredNote, askLabel, monthName, typedAmount, type MonthlyNow } from '@/lib/goal-monthly';

const ROUTE = '/api/account/goal/deposits';
const JSON_HEAD = { 'content-type': 'application/json' };
/** Where the months are kept, on Your goal. */
export const MONTHS_HREF = '/goal#months';
const PART = 'mt-[4px] grid gap-[12px] border-t border-line pt-[12px]';

/**
 * The monthly question in the goal card (goal-monthly-v3.html, frames 1 to 3c). Lyra cannot see a bank account, so
 * the day after the reader's own day it asks, one time: the card tells the route it has been shown, and a later visit
 * does not ask again. An answer is kept, and one note takes the question's place until the reader leaves the page.
 * After a skipped or doubled month the path starts again today: the goal is saved again from what the reader has now,
 * and the card is read again so its path line is the new one. After "I did add it" a different amount can be given.
 * The question is in the page as it is first drawn, so nothing under it moves until the reader presses an answer.
 */
export function MonthlyQuestion({ monthly }: { monthly: MonthlyNow }) {
  const { ask, today } = monthly;
  const [step, setStep] = useState<'ask' | 'why' | DepositAnswer>('ask');
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  /** The path started again, so the note says so. */
  const [restarted, setRestarted] = useState(false);
  /** The amount given in place of the agreed one, and the box it is typed in. */
  const [given, setGiven] = useState<number | null>(null);
  const [differing, setDiffering] = useState(false);
  const [typed, setTyped] = useState('');
  const [badAmount, setBadAmount] = useState(false);
  const router = useRouter();
  const note = useRef<HTMLDivElement>(null);
  const month = ask?.month;

  // Shown is shown: the route keeps the month as asked, so it is asked once.
  useEffect(() => {
    if (!month) return;
    void fetch(ROUTE, { method: 'POST', headers: JSON_HEAD, body: JSON.stringify({ today, month }) }).catch(() => {});
  }, [month, today]);
  // The buttons go when an answer is kept, so the focus moves to the words that replace them.
  useEffect(() => {
    if (step !== 'ask' && step !== 'why') note.current?.focus();
  }, [step]);

  if (!ask) return null;

  const put = async (url: string, body: unknown): Promise<boolean> => {
    const sent = await fetch(url, { method: 'PUT', headers: JSON_HEAD, body: JSON.stringify(body) });
    const kept = (await sent.json().catch(() => null)) as { ok?: boolean } | null;
    return sent.ok && kept?.ok === true;
  };
  async function keep(answer: DepositAnswer, why = '') {
    setBusy(true);
    setFailed(false);
    try {
      if (!(await put(ROUTE, { today, month, answer, ...(why.trim() ? { reason: why.trim() } : {}) }))) throw new Error('not kept');
      // The answer first, then the path: a path that could not be moved leaves the answer kept and the note without that line.
      if (answer !== 'added' && monthly.restart && (await put('/api/account/goal', monthly.restart.plan).catch(() => false))) {
        setRestarted(true);
        router.refresh();
      }
      setStep(answer);
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  }
  const trouble = failed ? <p role="alert" className="text-sub text-ink-2">Lyra could not keep that answer.</p> : null;

  if (step !== 'ask' && step !== 'why') {
    // "We'll double it next month" is twice the usual amount for the next one to come, and never more.
    const next = monthly.next && step === 'double_next' ? { ...monthly.next, amount: monthly.usual * 2, doubled: true } : monthly.next;
    const said = answeredNote(step, given === null ? ask : { ...ask, amount: given }, next, restarted && monthly.restart ? monthly.restart.lines : []);
    if (step !== 'added' || !monthly.differs) {
      return (
        <div ref={note} tabIndex={-1} data-monthly="kept" className={`${PART} outline-none`}>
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
        if (!(await put(ROUTE, { today, month, answer: 'added', amount }))) throw new Error('not kept');
        setGiven(amount);
        setDiffering(false);
      } catch {
        setFailed(true);
      } finally {
        setBusy(false);
      }
    };
    return (
      <div ref={note} tabIndex={-1} data-monthly="kept" className={`${PART} outline-none`}>
        <Notice headline={said.headline} lines={said.lines} />
        {differing ? (
          <form
            className="grid gap-[12px]"
            onSubmit={(event) => {
              event.preventDefault();
              void saveAmount();
            }}
          >
            <TextField label={`What you added for ${monthName(ask.month)}`} value={typed} onChange={setTyped} inputMode="decimal" placeholder="e.g. 350" error={badAmount ? 'Enter an amount above zero.' : undefined} input={{ enterKeyHint: 'done', maxLength: 16 }} />
            {failed ? <p role="alert" className="text-sub text-ink-2">Lyra could not keep that amount.</p> : null}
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
    );
  }

  if (step === 'why') {
    return (
      <form
        data-monthly="why"
        className={PART}
        onSubmit={(event) => {
          event.preventDefault();
          void keep('skipped', reason);
        }}
      >
        <div>
          <p className={kitLabelClass}>{askLabel(ask)}</p>
          <p className="mt-[4px] text-body font-semibold text-ink">{DEPOSIT_ANSWERS.skipped}</p>
        </div>
        <TextField
          label={<Sentences plain headline="What got in the way?" lines={['Only if you want to say']} />}
          value={reason}
          onChange={(typed) => setReason(typed.slice(0, MAX_REASON))}
          placeholder="e.g. car repairs"
          input={{ maxLength: MAX_REASON, enterKeyHint: 'done' }}
        />
        {trouble}
        <div className="grid grid-cols-2 gap-[8px]">
          <Action type="submit" quiet wide disabled={busy}>Save</Action>
          <Action quiet wide disabled={busy} onClick={() => void keep('skipped')}>No reason</Action>
        </div>
      </form>
    );
  }

  return (
    <div data-monthly="ask" className={PART}>
      <div>
        <p className={kitLabelClass}>{askLabel(ask)}</p>
        <p className="mt-[4px] text-body font-semibold text-ink">
          <span className="block">{ask.question[0]}</span>
          <span className="block">{ask.question[1]}</span>
        </p>
      </div>
      <Action quiet wide disabled={busy} onClick={() => void keep('added')}>{DEPOSIT_ANSWERS.added}</Action>
      <Action quiet wide disabled={busy} onClick={() => void keep('double_next')}>{DEPOSIT_ANSWERS.double_next}</Action>
      <Action quiet wide disabled={busy} onClick={() => setStep('why')}>{DEPOSIT_ANSWERS.skipped}</Action>
      {trouble}
      <p className="text-small text-ink-3">Lyra cannot see your bank, so it asks once.</p>
    </div>
  );
}
