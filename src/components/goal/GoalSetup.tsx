'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Flag } from 'lucide-react';
import { Action, EmptyState, HeadlineFigure, ListCard, Notice, PlainRow, RowActions, SourceLine, TextAction } from '@/components/ScreenKit';
import { ChartKeys } from '@/components/ScreenKitCharts';
import { Segmented, TextField } from '@/components/ScreenKitForms';
import { GoalPath } from '@/components/goal/GoalPath';
import { PICTURES_ROW_LINE, PICTURES_ROW_NAME, PICTURES_START_HREF } from '@/lib/goal-pictures-row';
import { formatWholeMoney } from '@/lib/format';
import { formatRate, type GoalKind, type GoalPlan, type GoalRead } from '@/lib/goal';
import { monthWords, roundly } from '@/lib/goal-chart';
import { pathPoints, readDraft, tidyBox, waysToLower, type GoalDraft, type LowerWay } from '@/lib/goal-setup';

/** Where saving and clearing both land: the goal's card on Home, open. */
const HOME_CARD = '/?goal=1#goal';
type Box = 'target' | 'by' | 'haveNow' | 'addMonthly';
/** A save that has said nothing for this long is taken as no answer. Saving again is safe: it writes the same goal. */
const SAVE_WAIT_MS = 20_000;
const BOXES: Box[] = ['target', 'by', 'haveNow', 'addMonthly'];
const CARD = 'terminal-panel rounded-panel';

/** The answer and its picture: what a figure needs, or what a rate would come to. */
export function GoalAnswer({ plan, read, plain = false }: { plan: GoalPlan; read: GoalRead; /** Drawn inside a card that is already there, so with none of its own. */ plain?: boolean }) {
  const card = plain ? '' : CARD;
  const money = (value: number) => formatWholeMoney(value, plan.currency);
  const points = pathPoints({ plan, read });
  const drawn = points && plan.targetDate && read.months && (read.status === 'needs' || read.status === 'stated' || read.status === 'additions_reach_it');
  if (!drawn) {
    return (
      <section aria-label="What it needs" className={`${card} grid gap-[4px] p-[16px]`}>
        <p className="text-body font-semibold text-ink">{read.lines[0]}</p>
        {read.lines.slice(1).map((line) => <p key={line} className="text-sub text-ink-2">{line}</p>)}
      </section>
    );
  }
  const figure =
    read.status === 'stated'
      ? { label: `${formatRate(plan.targetValue)} a year would come to`, value: money(roundly(read.endAmount!)), note: `By ${monthWords(plan.targetDate!)}, if every year matched it` }
      : read.status === 'needs'
        ? { label: "This target needs, from today's money", value: `${formatRate(read.yearlyPct!)} a year`, note: `Growth has to add ${money(read.fromGrowth!)}` }
        : { label: "This target needs, from today's money", value: 'No growth', note: 'What you add reaches it' };
  return (
    <section aria-label="What it needs" className={card || undefined}>
      <div className="px-[16px] pb-[8px] pt-[12px]"><HeadlineFigure {...figure} /></div>
      <GoalPath points={points} startDay={plan.startDate} endDay={plan.targetDate!} months={read.months!} currency={plan.currency} />
      <div className="px-[16px] pb-[12px]">
        <ChartKeys
          label="What the lines are"
          keys={[
            { name: read.status === 'stated' ? `Path at ${formatRate(plan.targetValue)} a year` : `Path to ${money(plan.targetValue)}`, slot: 'index' },
            { name: 'What you put in', value: money(read.paidIn!), slot: 'own' },
          ]}
        />
      </div>
    </section>
  );
}

export function LowerIt({ ways, onPick }: { ways: LowerWay[]; onPick: (way: LowerWay) => void }) {
  if (!ways.length) return null;
  return (
    <ListCard title={ways.length === 2 ? 'Two ways to lower it' : 'One way to lower it'}>
      {ways.map((way) => (
        <PlainRow key={way.name} tall chevron strong name={way.name} second={way.second} value={way.yearlyPct} valueNote="a year" onClick={() => onPick(way)} />
      ))}
    </ListCard>
  );
}

/** Set a goal, as goal-setup-v3.html draws it: the answer and its picture over the four boxes; beside them on a laptop. */
export function GoalSetup({ initial, currency, today, additionDay, saved, haveNowNote = null, haveNowFrom = null }: { initial: GoalDraft; currency: string; /** The reader's day, for the picture. */ today: string; /** The day of the month they add to it, if one is saved. */ additionDay: number | null; /** They already have a goal. */ saved: boolean; /** What the filled "Have now" leaves out, such as a holding with no price. */ haveNowNote?: string | null; /** Where the prices in the filled "Have now" are from, and which close. */ haveNowFrom?: string | null }) {
  const router = useRouter();
  const [draft, setDraft] = useState(initial);
  // A box says what is wrong once the reader leaves it, never halfway through a word.
  const [left, setLeft] = useState<Box[]>([]);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<{ headline: string; lines: string[]; signIn?: boolean } | null>(null);
  const now = readDraft(draft, today, currency);
  const plan = now.state === 'plan' ? now : null;
  const errors = now.state === 'waiting' ? now.errors : {};
  const wrong = (box: Box) => (left.includes(box) ? errors[box] : undefined);
  const rate = draft.kind === 'yearly_rate';

  const change = (next: Partial<GoalDraft>) => {
    setDraft((was) => ({ ...was, ...next }));
    setFailed(null);
  };
  const leave = (name: Box) => {
    if (!draft[name].trim()) return;
    setLeft((was) => (was.includes(name) ? was : [...was, name]));
    setDraft((was) => ({ ...was, [name]: tidyBox(name, was, currency) }));
  };
  const box = (name: Box) => ({
    value: draft[name],
    onChange: (value: string) => change({ [name]: value }),
    error: wrong(name) ?? (name === 'target' && left.length === BOXES.length && !draft.target.trim() ? (rate ? 'Enter a yearly rate, like 8.' : 'Enter an amount, like 250,000.') : undefined),
    input: { autoComplete: 'off', onBlur: () => leave(name) },
    compact: true,
  });

  const send = async (init: RequestInit, then: string) => {
    setBusy(true);
    setFailed(null);
    const answer = await fetch('/api/account/goal', { ...init, signal: AbortSignal.timeout(SAVE_WAIT_MS) })
      .then(async (res) => ({ ...((await res.json()) as { ok?: boolean; error?: string }), signIn: res.status === 401 }))
      .catch(() => null);
    if (answer?.ok) {
      router.push(then);
      router.refresh();
      return;
    }
    setBusy(false);
    // Only a refusal in the route's own words is a "no". Without them, or with no answer, it may have been saved.
    setFailed(answer?.error ? { headline: 'That did not save', lines: [answer.error, 'Nothing changed.'], signIn: answer.signIn } : { headline: 'No answer came back', lines: ['Lyra can\'t tell whether that saved.'] });
  };
  const save = () => {
    setLeft(BOXES);
    if (!plan) return;
    const day = new Date();
    // The reader's own calendar day, as the route asks.
    const startDate = `${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, '0')}-${String(day.getDate()).padStart(2, '0')}`;
    const { kind, targetValue, targetDate, startAmount, monthlyAddition } = plan.plan;
    void send({ method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ kind, targetValue, targetDate, startAmount, startDate, monthlyAddition, additionDay: additionDay ?? day.getDate() }) }, HOME_CARD);
  };

  return (
    <div className="grid gap-[16px] lg:grid-cols-[3fr_2fr] lg:items-start">
      <div className="grid min-w-0 gap-[16px]">
        {failed ? (
          <Notice kind="trouble" headline={failed.headline} lines={[...failed.lines, failed.signIn ? 'Your answers stay here until you leave this page.' : 'Your answers are still here.']} link={failed.signIn ? { label: 'Sign in', href: '/auth/login' } : undefined} />
        ) : plan ? (
          <GoalAnswer plan={plan.plan} read={plan.read} />
        ) : (
          <section className={CARD}><EmptyState icon={Flag} group="research" line={rate ? 'Type a yearly rate and a date to see what it comes to' : 'Type a target and a date to see what it needs'} /></section>
        )}
        {plan?.read.highLines.length && !failed ? <Notice kind="caution" headline={plan.read.highLines[0]!} lines={plan.read.highLines.slice(1)} /> : null}
        {plan && !failed ? <LowerIt ways={waysToLower(plan.plan)} onPick={(way) => change(way.fill)} /> : null}
        {/* One row under the answer (goal-teach-b-v3.html, frame 0). The pictures use the goal as saved, so before the first save they run on an example and say so. */}
        {plan && !failed ? (
          <ListCard>
            <PlainRow name={PICTURES_ROW_NAME} second={PICTURES_ROW_LINE} href={PICTURES_START_HREF} chevron />
          </ListCard>
        ) : null}
      </div>
      <form
        className="grid min-w-0 gap-[16px]"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          save();
        }}
      >
        <div className={`${CARD} grid gap-[16px] p-[16px]`}>
          <Segmented<GoalKind>
            label="What you are aiming for"
            value={draft.kind}
            // A figure is not a rate, so the box starts again.
            onChange={(kind) => kind !== draft.kind && change({ kind, target: '' })}
            options={[{ value: 'amount', label: 'A dollar amount' }, { value: 'yearly_rate', label: 'A growth rate' }]}
          />
          <div className="grid grid-cols-2 items-start gap-[12px]">
            <TextField label={rate ? 'Growth a year' : 'Target'} placeholder={rate ? 'e.g. 8%' : 'e.g. 250,000'} inputMode="decimal" {...box('target')} />
            <TextField label="By" placeholder="e.g. Jun 2034" {...box('by')} />
            <TextField label="Have now" placeholder="e.g. 5,000" inputMode="decimal" {...box('haveNow')} />
            <TextField label="Add each month" placeholder="e.g. 500" inputMode="decimal" {...box('addMonthly')} />
          </div>
          {haveNowNote && draft.haveNow === initial.haveNow ? <p className="text-small text-ink-3">{haveNowNote}</p> : null}
          {haveNowFrom && draft.haveNow === initial.haveNow ? <p data-have-now-from className="text-small text-ink-3">{haveNowFrom}</p> : null}
        </div>
        <Action type="submit" wide disabled={busy}>{busy ? 'Saving' : failed ? 'Try again' : 'Save goal'}</Action>
        {saved ? <RowActions><TextAction label="Clear goal" disabled={busy} onClick={() => void send({ method: 'DELETE' }, HOME_CARD)} /></RowActions> : null}
        <SourceLine words="The path is arithmetic, not a forecast · Lyra never moves money · Research, not advice" />
      </form>
    </div>
  );
}
