'use client';

import { useCallback, useEffect, useState } from 'react';
import { Flag } from 'lucide-react';
import { Action, EmptyState, KeyValueRow, Notice } from '@/components/ScreenKit';
import { Chips, Segmented, TextField } from '@/components/ScreenKitForms';
import { GoalAnswer } from '@/components/goal/GoalSetup';
import { RoadCredits, RoadFailed, RoadPicture, RoadSource } from '@/components/goal/RoadViews';
import { SKELETON } from '@/components/phone/Figure';
import { CURRENCIES } from '@/lib/account';
import { MAX_FALL_LIMIT_PCT, MIN_FALL_LIMIT_PCT } from '@/lib/fall-limit';
import { formatWholeCurrency } from '@/lib/format';
import { formatRate, readGoal, type GoalKind } from '@/lib/goal';
import { monthWords } from '@/lib/goal-chart';
import type { SavedGoal } from '@/lib/goal-input';
import type { GoalRoad } from '@/lib/goal-road';
import { draftFrom, readDraft, tidyBox, type GoalDraft } from '@/lib/goal-setup';
import { localDayIso } from '@/lib/local-day';

type Currency = (typeof CURRENCIES)[number];
type Box = 'target' | 'by' | 'haveNow' | 'addMonthly';
const BOXES: Box[] = ['target', 'by', 'haveNow', 'addMonthly'];
const CARD = 'terminal-panel rounded-panel';
const EMPTY: GoalDraft = { kind: 'amount', target: '', by: '', haveNow: '', addMonthly: '' };
const JSON_HEADERS = { 'Content-Type': 'application/json' };

/** What the account holds when the question opens. A currency or a limit that is not saved is null, never a guess. */
interface Held {
  currency: string | null;
  goal: SavedGoal | null;
  fall: number | null;
}

type Answer = { ok?: boolean; error?: string } | null;
const answer = (request: Promise<Response>): Promise<Answer> => request.then((res) => res.json() as Promise<Answer>).catch(() => null);

/** The account's currency, goal and fall limit. Null when any of the three could not be read. */
async function readHeld(): Promise<Held | null> {
  const get = (url: string) => fetch(url, { cache: 'no-store' }).then((res) => (res.ok ? (res.json() as Promise<unknown>) : null)).catch(() => null);
  const [account, goal, fall] = (await Promise.all([get('/api/account'), get('/api/account/goal'), get('/api/account/fall-limit')])) as [
    { account?: { profile?: { base_currency?: string | null } | null } } | null,
    { ok?: boolean; goal?: SavedGoal | null } | null,
    { ok?: boolean; limitPct?: number | null } | null,
  ];
  if (!account?.account || !goal?.ok || !fall?.ok) return null;
  const code = account.account.profile?.base_currency;
  return {
    currency: typeof code === 'string' && /^[A-Z]{3}$/.test(code) ? code : null,
    goal: goal.goal ?? null,
    fall: typeof fall.limitPct === 'number' ? fall.limitPct : null,
  };
}

/** A saved goal in a line: "A$120,000 by Dec 2034", or the rate a year it states. */
function goalWords(goal: SavedGoal): string {
  const figure = goal.kind === 'yearly_rate' ? `${formatRate(goal.targetValue)} a year` : formatWholeCurrency(goal.targetValue, goal.currency);
  return goal.targetDate ? `${figure} by ${monthWords(goal.targetDate)}` : figure;
}

/**
 * How the market has done over a stretch this long, for the goal just saved. Home's own card links to other pages
 * where there is nothing to draw, and a reader part-way through setup is sent straight back from them, so here every
 * state is words or Try again: the way to change the goal is the question's own Change it.
 */
function SetupRoad({ amountNow, currency }: { amountNow: number; currency: string }) {
  const [road, setRoad] = useState<GoalRoad | 'reading' | 'failed'>('reading');
  const read = useCallback(
    async (still: () => boolean) => {
      const next = await fetch('/api/account/goal/road', { method: 'POST', headers: JSON_HEADERS, body: JSON.stringify({ amountNow, currency }) })
        .then(async (res) => (res.ok ? ((await res.json()) as { road?: GoalRoad }).road : null) ?? ('failed' as const))
        .catch(() => 'failed' as const);
      if (still()) setRoad(next);
    },
    [amountNow, currency],
  );
  useEffect(() => {
    let here = true;
    void read(() => here);
    return () => {
      here = false;
    };
  }, [read]);

  if (road === 'reading') {
    return (
      <div role="status" className="grid gap-[12px] p-[16px]">
        <span className="sr-only">Loading the market history</span>
        <span aria-hidden data-skeleton className={`block h-[34px] w-1/2 ${SKELETON}`} />
        <span aria-hidden data-skeleton className={`block h-[176px] ${SKELETON}`} />
      </div>
    );
  }
  if (road === 'failed') {
    return (
      <RoadFailed
        headline="The road did not load."
        retry={
          <Action
            quiet
            wide
            onClick={() => {
              setRoad('reading');
              void read(() => true);
            }}
          >
            Try again
          </Action>
        }
      />
    );
  }
  if (road.status === 'nothing') {
    return <div className="grid gap-[2px] px-[16px] pb-[12px] pt-[8px]">{road.lines.map((line) => <p key={line} className="text-sub text-ink-2">{line}</p>)}</div>;
  }
  if (road.status === 'too_few') return <p className="px-[16px] pb-[12px] pt-[8px] text-sub text-ink-2">Your goal is too far away to draw a range.</p>;
  return (
    <>
      <RoadPicture road={road} noWayOut />
      <div className="grid gap-[4px] px-[16px] pb-[12px] pt-[8px]">
        <RoadSource road={road} noWayOut />
        <RoadCredits road={road} prices={road.todaysMoney} />
      </div>
    </>
  );
}

/**
 * The goal question in setup, as join-in-five-v3.html draws it: the answer and its picture over the four boxes, in one card,
 * the reader's own limit with nothing filled in for them, and once saved, how the market has done over a stretch
 * this long. Asked of a signed-in reader only, since a goal is kept on the account. Skip is the header's.
 */
export function GoalQuestion({ onNext }: { /** On to the next question. */ onNext: () => void }) {
  const [held, setHeld] = useState<Held | 'reading' | 'unread'>('reading');
  const [picked, setPicked] = useState<Currency | null>(null);
  const [draft, setDraft] = useState<GoalDraft>(EMPTY);
  const [limit, setLimit] = useState('');
  const [limitWrong, setLimitWrong] = useState('');
  // A box says what is wrong once the reader leaves it, never halfway through a word.
  const [left, setLeft] = useState<Box[]>([]);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<{ headline: string; lines: string[] } | null>(null);
  /** The goal saved on this visit, or the one the account already had: the saved frame is drawn from it. */
  const [saved, setSaved] = useState<SavedGoal | null>(null);
  const [limitMissed, setLimitMissed] = useState(false);

  const read = useCallback(async (still: () => boolean) => {
    const next = await readHeld();
    if (!still()) return;
    setHeld(next ?? 'unread');
    if (next?.goal) setSaved(next.goal);
    if (next?.fall) setLimit(`${next.fall}`);
  }, []);
  useEffect(() => {
    let here = true;
    void read(() => here);
    return () => {
      here = false;
    };
  }, [read]);

  if (held === 'reading') {
    return (
      <div role="status" className="grid gap-[12px]">
        <span className="sr-only">Reading your account</span>
        <span aria-hidden data-skeleton className={`block h-[188px] ${SKELETON}`} />
        <span aria-hidden data-skeleton className={`block h-[176px] ${SKELETON}`} />
        <span aria-hidden data-skeleton className={`block h-[52px] ${SKELETON}`} />
      </div>
    );
  }
  if (held === 'unread') {
    return (
      <div className="grid gap-[12px]">
        <Notice kind="trouble" headline="Your account could not be read just now." lines={['Nothing was changed.', 'You can set a goal later from Home.']} />
        <Action
          quiet
          block
          onClick={() => {
            setHeld('reading');
            void read(() => true);
          }}
        >
          Try again
        </Action>
      </div>
    );
  }

  if (saved) {
    const needs = readGoal(saved);
    return (
      <div className="grid gap-[12px]">
        <section aria-label="Your goal" className={CARD}>
          <ul className="px-[16px]">
            <KeyValueRow label="Goal saved" value={goalWords(saved)} second={needs.status === 'needs' && needs.yearlyPct !== null ? `Needs ${formatRate(needs.yearlyPct)} a year` : undefined} />
            <KeyValueRow label="Deepest fall you would sit through" value={held.fall ? `${held.fall}%` : 'Not set'} />
          </ul>
        </section>
        {limitMissed ? <Notice kind="caution" headline="Your limit was not changed." lines={['Your goal was saved.', 'You can change the limit later.']} /> : null}
        <section aria-label="Against the market" className={CARD}>
          <h2 className="px-[16px] pt-[12px] text-body font-[650] text-ink">Against the market</h2>
          <SetupRoad amountNow={saved.startAmount} currency={saved.currency} />
        </section>
        <Action block onClick={onNext}>Next</Action>
        <Action
          quiet
          block
          onClick={() => {
            setDraft(draftFrom({ goal: saved, currency: saved.currency, haveNow: null, monthly: null, figure: null }));
            setLeft([]);
            setFailed(null);
            setLimitMissed(false);
            setSaved(null);
          }}
        >
          Change it
        </Action>
      </div>
    );
  }

  const currency = held.currency ?? picked;
  const now = currency ? readDraft(draft, localDayIso(new Date()), currency) : null;
  const plan = now?.state === 'plan' ? now : null;
  const errors = now?.state === 'waiting' ? now.errors : {};
  const rate = draft.kind === 'yearly_rate';
  const change = (next: Partial<GoalDraft>) => {
    setDraft((was) => ({ ...was, ...next }));
    setFailed(null);
  };
  const leave = (name: Box) => {
    if (!currency || !draft[name].trim()) return;
    setLeft((was) => (was.includes(name) ? was : [...was, name]));
    setDraft((was) => ({ ...was, [name]: tidyBox(name, was, currency) }));
  };
  const box = (name: Box) => ({
    value: draft[name],
    onChange: (value: string) => change({ [name]: value }),
    error: (left.includes(name) ? errors[name] : undefined) ?? (name === 'target' && left.length === BOXES.length && !draft.target.trim() ? (rate ? 'Enter a yearly rate, like 8.' : 'Enter an amount, like 250,000.') : undefined),
    input: { autoComplete: 'off', onBlur: () => leave(name) },
    compact: true,
  });

  const save = async () => {
    setLeft(BOXES);
    if (!plan || !currency) return;
    const typed = limit.trim().replace(/%\s*$/, '');
    const limitPct = typed ? Number(typed) : null;
    if (limitPct !== null && !(Number.isInteger(limitPct) && limitPct >= MIN_FALL_LIMIT_PCT && limitPct <= MAX_FALL_LIMIT_PCT)) {
      setLimitWrong(`Enter a whole percent from ${MIN_FALL_LIMIT_PCT} to ${MAX_FALL_LIMIT_PCT}, or leave it blank.`);
      return;
    }
    setBusy(true);
    setFailed(null);
    let account = held;
    // A currency is saved only where the account has none. One already saved is never changed from here.
    if (account.currency === null) {
      const set = await answer(fetch('/api/account', { method: 'POST', headers: JSON_HEADERS, body: JSON.stringify({ baseCurrency: currency }) }));
      if (!set?.ok) {
        setBusy(false);
        setFailed({ headline: 'Your goal was not saved.', lines: ['Your currency could not be saved first.'] });
        return;
      }
      account = { ...account, currency };
      setHeld(account);
    }
    const day = new Date();
    // The reader's own calendar day, as the route asks.
    const startDate = `${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, '0')}-${String(day.getDate()).padStart(2, '0')}`;
    const { kind, targetValue, targetDate, startAmount, monthlyAddition } = plan.plan;
    const additionDay = day.getDate();
    const kept = await answer(fetch('/api/account/goal', { method: 'PUT', headers: JSON_HEADERS, body: JSON.stringify({ kind, targetValue, targetDate, startAmount, startDate, monthlyAddition, additionDay }) }));
    if (!kept?.ok) {
      setBusy(false);
      // No answer is not a "no": it may have been saved before the connection went.
      setFailed(kept ? { headline: 'Your goal was not saved.', lines: [kept.error, 'Nothing changed.'].filter((line): line is string => Boolean(line)) } : { headline: 'No answer came back', lines: ['Lyra can\'t tell whether that saved.'] });
      return;
    }
    let missed = false;
    if (limitPct !== account.fall) {
      // A blank box over a saved limit clears it, as the line under the box says.
      const limited = await answer(
        limitPct === null
          ? fetch('/api/account/fall-limit', { method: 'DELETE' })
          : fetch('/api/account/fall-limit', { method: 'PUT', headers: JSON_HEADERS, body: JSON.stringify({ limitPct }) }),
      );
      if (limited?.ok) setHeld({ ...account, fall: limitPct });
      else missed = true;
    }
    setLimitMissed(missed);
    setBusy(false);
    setSaved({ kind, targetValue, targetDate, startAmount, startDate, monthlyAddition, currency, additionDay });
  };

  return (
    <form
      className="grid min-w-0 gap-[12px]"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        void save();
      }}
    >
      {held.currency === null ? (
        <div className="grid gap-[8px]">
          <p className="text-sub text-ink-2">Your goal needs a currency, and Lyra does not guess one.</p>
          <Chips<Currency> label="Your currency" value={picked} onChange={setPicked} options={CURRENCIES.map((code) => ({ value: code, label: code }))} />
        </div>
      ) : null}
      {failed ? <Notice kind="trouble" headline={failed.headline} lines={[...failed.lines, 'Your answers are still here.']} /> : null}
      <section aria-label="Your goal" className={`${CARD} min-w-0`}>
        {plan ? (
          <GoalAnswer plain plan={plan.plan} read={plan.read} />
        ) : (
          <EmptyState icon={Flag} line={!currency ? 'Choose your currency to start' : rate ? 'Type a yearly rate and a date to see what it comes to' : 'Type a target and a date to see what it needs'} />
        )}
        <fieldset disabled={!currency || busy} className="grid min-w-0 gap-[16px] px-[16px] pb-[16px]">
          <Segmented<GoalKind>
            label="What you are aiming for"
            fit
            value={draft.kind}
            // A figure is not a rate, so the box starts again.
            onChange={(kind) => kind !== draft.kind && change({ kind, target: '' })}
            options={[{ value: 'amount', label: 'An amount' }, { value: 'yearly_rate', label: 'A rate a year' }]}
          />
          <div className="grid grid-cols-2 items-start gap-[12px]">
            <TextField label={rate ? 'Growth a year' : 'Target'} placeholder={rate ? 'e.g. 8%' : 'e.g. 120,000'} inputMode="decimal" {...box('target')} />
            <TextField label="By" placeholder="e.g. Dec 2034" {...box('by')} />
            <TextField label="Have now" placeholder="e.g. 5,000" inputMode="decimal" {...box('haveNow')} />
            <TextField label="Add a month" placeholder="e.g. 400" inputMode="decimal" {...box('addMonthly')} />
          </div>
        </fieldset>
        {plan ? (
          <div className="px-[16px] pb-[16px]">
            <p className="text-small text-ink-3">{BOXES.every((name) => draft[name].trim()) ? 'Arithmetic on your four answers.' : 'Arithmetic on your answers.'}</p>
            <p className="text-small text-ink-3">Not a forecast.</p>
          </div>
        ) : null}
      </section>
      <fieldset disabled={!currency || busy} className={`${CARD} grid min-w-0 gap-[8px] p-[16px]`}>
        <h2 className="text-body font-[650] text-ink">Your limit</h2>
        <p className="text-sub text-ink-2">Lyra flags this.</p>
        <p className="text-sub text-ink-2">It never trades.</p>
        <TextField
          label="Deepest fall you would sit through"
          value={limit}
          onChange={(value) => {
            setLimit(value);
            setLimitWrong('');
          }}
          inputMode="numeric"
          error={limitWrong || undefined}
          // Portfolio measures this limit from the highest close so far, not from today, so the hint says so.
          hint="Below your peak, like 20%"
          input={{ autoComplete: 'off' }}
          compact
        />
        <p className="text-small text-ink-3">Leave it blank and no limit is set.</p>
      </fieldset>
      <Action type="submit" block disabled={!currency || busy}>{busy ? 'Saving' : failed ? 'Try again' : 'Save and go on'}</Action>
    </form>
  );
}
