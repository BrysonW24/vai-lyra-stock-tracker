'use client';

import { useEffect, useRef, useState } from 'react';
import { Action, Notice, kitLabelClass } from '@/components/ScreenKit';
import { TextField } from '@/components/ScreenKitForms';
import { Sentences } from '@/components/Sentences';
import { DEPOSIT_ANSWERS, MAX_REASON, type DepositAnswer } from '@/lib/goal-deposits';
import { answeredNote, askLabel, type MonthlyNow } from '@/lib/goal-monthly';

const ROUTE = '/api/account/goal/deposits';
const JSON_HEAD = { 'content-type': 'application/json' };
/** Where the months are kept, on Your goal. */
export const MONTHS_HREF = '/goal#months';
const PART = 'mt-[4px] grid gap-[12px] border-t border-line pt-[12px]';

/**
 * The monthly question in the goal card (goal-monthly-v3.html, frames 1 to 3c). Lyra cannot see a bank account, so
 * the day after the reader's own day it asks, one time: the card tells the route it has been shown, and a later visit
 * does not ask again. An answer is kept, and one note takes the question's place until the reader leaves the page.
 * The question is in the page as it is first drawn, so nothing under it moves until the reader presses an answer.
 */
export function MonthlyQuestion({ monthly }: { monthly: MonthlyNow }) {
  const { ask, today } = monthly;
  const [step, setStep] = useState<'ask' | 'why' | DepositAnswer>('ask');
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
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

  async function keep(answer: DepositAnswer, why = '') {
    setBusy(true);
    setFailed(false);
    try {
      const sent = await fetch(ROUTE, { method: 'PUT', headers: JSON_HEAD, body: JSON.stringify({ today, month, answer, ...(why.trim() ? { reason: why.trim() } : {}) }) });
      const kept = (await sent.json().catch(() => null)) as { ok?: boolean } | null;
      if (!sent.ok || !kept?.ok) throw new Error('not kept');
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
    const said = answeredNote(step, ask, next);
    return (
      <div ref={note} tabIndex={-1} data-monthly="kept" className={`${PART} outline-none`}>
        <Notice headline={said.headline} lines={said.lines} link={{ label: 'See your months', href: MONTHS_HREF }} />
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
