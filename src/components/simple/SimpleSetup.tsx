'use client';

import Link from 'next/link';
import { useEffect, useId, useMemo, useRef, useSyncExternalStore, type ReactNode } from 'react';
import { Check, ArrowRight, ChevronDown, SquareCheckBig } from 'lucide-react';
import { Action, IconTile, Tag } from '@/components/ScreenKit';
import type { SetupStatus } from '@/lib/setup-status';
import { useSetupHoldsGradient } from '@/components/GradientTaken';
import { isFirstDay } from '@/lib/home-gradient';
import type { Beat } from '@/lib/onboarding-beat';
import { CHANGE_SETUP_HREF, FINISH_SETUP_ID } from '@/lib/onboarding-beat';
import { loadLocalHoldings, PORTFOLIO_CHANGED_EVENT } from '@/lib/local-portfolio';
import { loadLocalWatchlist, WATCHLIST_CHANGED_EVENT } from '@/lib/local-watchlist';
import { loadOnboardingSummary, ONBOARDING_SUMMARY_CHANGED_EVENT } from '@/lib/onboarding-summary';
import { isSupabaseConfigured } from '@/lib/supabase/client';
import { SKELETON } from '@/components/phone/Figure';

/**
 * "Finish setting up" (rows 514, 523, 451; founder, 11 Dec). Setup asks what you own and, on an account, your
 * goal. What it did not ask, or was skipped, is listed here with what answering it unlocks, and a count
 * of what is done. Each row opens that one question and comes back home; every question also stays
 * in Change my setup.
 *
 * Truth comes from getSetupStatus() (real per-user DB state), with what this browser keeps for a reader
 * who is not signed in layered on top, and the setup summary's list of skipped questions. A setup finished before skipping
 * existed has no such list, so only the four questions this card always showed are listed for it.
 */

/** The guide's row for someone who finished setup and has never traded. */
export const CONTINUE_BASICS = { label: 'Continue the basics', href: '/education?track=beginner' };

const LEARN_BASICS = { label: 'Learn the basics (5 min)', href: '/education' };

interface DeviceAnswers {
  holdings: number;
  watch: number;
  profile: boolean;
  skipped: Beat[] | null;
  onboarded: boolean;
}

/** As text, so the same answers are the same value to React. */
function readDevice(): string {
  const answers = loadOnboardingSummary();
  return JSON.stringify({
    holdings: loadLocalHoldings().length,
    watch: loadLocalWatchlist().length,
    profile: Boolean(answers && (answers.experienceLevel || answers.riskComfort || answers.tradedBefore === 'no')),
    skipped: answers?.skipped ?? null,
    onboarded: Boolean(answers?.onboarded),
  } satisfies DeviceAnswers);
}

function onDeviceChange(changed: () => void) {
  const events = [ONBOARDING_SUMMARY_CHANGED_EVENT, PORTFOLIO_CHANGED_EVENT, WATCHLIST_CHANGED_EVENT];
  for (const name of events) window.addEventListener(name, changed);
  return () => {
    for (const name of events) window.removeEventListener(name, changed);
  };
}

/** Which words of the early script (lib/setup-first-draw) show or hide a part of the first drawing. */
interface Marks {
  'data-setup-if'?: string;
  'data-setup-unless'?: string;
}

function GuideRow({ guide, ...marks }: { guide: { label: string; href: string } } & Marks) {
  return (
    <Link {...marks} href={guide.href} className="flex min-h-11 items-center gap-3 px-4 py-2.5 transition hover:bg-panel/60">
      <span className="min-w-0 flex-1">
        <span className="block text-base font-medium text-ink-title">{guide.label}</span>
        <span className="block text-sm leading-snug text-ink-2">Start with the plain-English investing guide.</span>
      </span>
      <ArrowRight size={16} className="shrink-0 text-ink-3" aria-hidden />
    </Link>
  );
}

function SetupLink({ href, label, ...marks }: { href: string; label: string } & Marks) {
  return (
    <Link {...marks} href={href} className="flex min-h-11 items-center text-sm font-medium text-accent underline-offset-2 hover:underline">
      {label}
    </Link>
  );
}

function StepDone({ label, ...marks }: { label: string } & Marks) {
  return (
    <div {...marks} className="flex min-h-11 items-center gap-3 px-4 py-2.5">
      <span className="grid size-7 shrink-0 place-items-center rounded-full bg-positive-tint text-positive">
        <Check size={16} strokeWidth={2} aria-hidden />
      </span>
      <span className="min-w-0 flex-1 text-body font-semibold text-ink">{label}</span>
      <Tag kind="good">Done</Tag>
    </div>
  );
}

function StepToDo({ item, at, ...marks }: { item: Item; at: number } & Marks) {
  return (
    <Link {...marks} href={item.href} className="flex min-h-11 items-center gap-3 px-4 py-2.5 transition hover:bg-panel/60">
      <span aria-hidden className="grid size-7 shrink-0 place-items-center rounded-full bg-well text-sub font-semibold text-ink-2">{at}</span>
      <span className="min-w-0 flex-1">
        <span className="block text-body font-semibold text-ink">{item.label}</span>
        <span className="block text-sm leading-snug text-ink-2">{item.unlocks}</span>
      </span>
      <ArrowRight size={16} className="shrink-0 text-ink-3" aria-hidden />
    </Link>
  );
}

interface Item {
  /** A setup question, or the money goal, which has its own page. */
  id: Beat | 'goal';
  label: string;
  unlocks: string;
  href: string;
  done: boolean;
}

const GUIDE_ONLY = 'flex min-h-11 items-center px-4 text-sm font-medium text-ink-title underline-offset-2 hover:underline';

export function SimpleSetup({
  status,
  footer,
  onHide,
  visitor = false,
  guide,
}: {
  status: SetupStatus;
  /** Shown under the row, open or closed, and on its own once setup is done. */
  footer?: ReactNode;
  /** Home's own copy of the row can be put away. */
  onHide?: () => void;
  /** Not signed up yet, on a Lyra with accounts: alerts cannot be set, so they are not counted. */
  visitor?: boolean;
  /** The beginner walkthrough, for someone who has not set up or says they have never traded. */
  guide?: { label: string; href: string };
}) {
  const stepsLabel = useId();
  // Solo has no backend to send anything from, so it must not offer alerts.
  const soloMode = !isSupabaseConfigured();
  // Null in the page the server sends, and while the app takes that page over.
  const kept = useSyncExternalStore(onDeviceChange, readDevice, () => null);
  const local = useMemo(() => (kept === null ? null : (JSON.parse(kept) as DeviceAnswers)), [kept]);

  // Show the first steps to a reader with nothing added yet: by the account when signed in, else by
  // this browser's own book. A returning reader can open the same compact row.
  // The server's drawing is for someone new: this browser's names close it before the first paint.
  const firstDay = isFirstDay(status, local ?? { holdings: 0, watch: 0 });
  useSetupHoldsGradient(firstDay);

  // Setup's last screen sends its reader to this row, so it opens and is brought into view once it is drawn for them.
  const steps = useRef<HTMLDetailsElement>(null);
  const drawn = local !== null;
  useEffect(() => {
    if (!drawn || !steps.current || window.location.hash !== `#${FINISH_SETUP_ID}`) return;
    steps.current.open = true;
    steps.current.scrollIntoView?.({ block: 'start' });
  }, [drawn]);

  const skipped = local?.skipped ?? null;
  const skippedHere = (beat: Beat) => Boolean(skipped?.includes(beat));
  const beat = (id: Beat) => `/onboarding?beat=${id}&only=1`;

  const all: (Item & { always: boolean })[] = [
    {
      id: 'holdings',
      label: 'Add what you own',
      unlocks: 'The AI reads your actual positions instead of guessing.',
      href: beat('holdings'),
      done: status.hasPortfolio || (!status.signedIn && (local?.holdings ?? 0) > 0),
      always: true,
    },
    {
      id: 'watchlist',
      label: 'Add names to watch',
      unlocks: soloMode ? 'Lyra scores them next to what you own.' : 'You get told when one of them sets up.',
      href: beat('watchlist'),
      done: status.hasWatchlist || (!status.signedIn && (local?.watch ?? 0) > 0),
      always: true,
    },
    {
      id: 'profile',
      label: 'Set your experience and risk',
      unlocks: 'Tunes every read, the AI too, to your experience and the risk you can sit through.',
      href: beat('profile'),
      done: !skippedHere('profile') && (status.profileComplete || (!status.signedIn && Boolean(local?.profile))),
      always: true,
    },
    // The goal card on Home waits for a goal, so this is the way to the first one. Left out where it was not read.
    ...(status.goal ? [{
      id: 'goal' as const,
      label: 'Set a money goal',
      unlocks: 'Home then shows how far along you are.',
      href: '/goal/set',
      done: status.goal === 'saved',
      always: true,
    }] : []),
    {
      id: 'markets',
      label: 'Pick markets and company sizes',
      unlocks: 'The AI leans on the company sizes you care about.',
      href: beat('markets'),
      done: !skippedHere('markets'),
      always: false,
    },
    {
      id: 'strategy',
      label: 'How you pick a name',
      unlocks: 'The AI reads each setup against the rules you chose.',
      href: beat('strategy'),
      done: !skippedHere('strategy'),
      always: false,
    },
    {
      id: 'capital',
      label: 'Your money',
      unlocks: 'The AI checks an idea against your cash, in your currency.',
      href: beat('capital'),
      done: !skippedHere('capital'),
      always: false,
    },
    {
      id: 'alerts',
      label: 'Alert channels and times',
      unlocks: 'Nothing worth acting on waits for you to open the app.',
      href: '/account/notifications',
      done: status.hasNotifications,
      always: true,
    },
  ];
  // The first drawing holds the questions that may have been skipped too, shown only where setup kept that list.
  const items = all.filter((i) => (i.always || local === null || skipped !== null) && (i.id !== 'alerts' || (!soloMode && !visitor)));

  const doneCount = items.filter((i) => i.done).length;
  /** How a step is drawn, and before the browser is read, under which of the early script's words. */
  const step = (item: (typeof items)[number], i: number) => {
    const asked = item.id === 'profile' || !item.always;
    // On the account or in this browser, only a step setup asks about can turn out done before it is read.
    if (local !== null || !asked || (item.id === 'profile' && status.signedIn && !status.profileComplete)) {
      return item.done ? <StepDone label={item.label} /> : <StepToDo item={item} at={i + 1} />;
    }
    if (item.id === 'profile' && !status.signedIn) {
      return <><StepDone label={item.label} data-setup-if="profile" /><StepToDo item={item} at={i + 1} data-setup-unless="profile" /></>;
    }
    return <><StepDone label={item.label} data-setup-unless={`skip-${item.id}`} /><StepToDo item={item} at={i + 1} data-setup-if={`skip-${item.id}`} /></>;
  };
  // Fully set up: the block disappears rather than lingering as a green wall.
  if (local !== null && doneCount === items.length) {
    if (!footer && !guide) return null;
    // Setup is done, but the walkthrough and the account line stay reachable.
    return (
      <div className="overflow-hidden rounded-panel border border-line bg-panel">
        {guide ? (
          <Link href={guide.href} className={GUIDE_ONLY}>
            {guide.label}
          </Link>
        ) : null}
        {footer}
      </div>
    );
  }

  // Someone who has not been through setup yet starts it; everyone else changes it.
  const fresh = !status.signedIn && !local?.onboarded;
  // Setup opens where its reader left off by itself. Only Solo needs the word, past its "already set up" cookie.
  const start = soloMode ? '/onboarding?resume=1' : '/onboarding';

  // On a first day the open row ends in its next step as Home's one gradient button ("Add what you
  // own", the First day frame); Connect Telegram turns quiet beside it (src/lib/home-gradient.ts).
  const next = firstDay ? items.find((item) => !item.done) : undefined;

  // The first drawing's marks. With an account line under it only the row itself goes; otherwise the whole panel does.
  const first = local === null;
  const away = onHide ? 'away' : '';
  const accountDone = status.signedIn && status.hasPortfolio && status.hasWatchlist && status.hasNotifications && status.profileComplete && status.goal !== 'none';
  const panel: Marks & { 'data-setup-visitor'?: string } = !first ? {} : visitor ? { 'data-setup-visitor': '' } : { 'data-setup-unless': soloMode && !status.signedIn ? `${away} set-up` : away, ...(accountDone ? { 'data-setup-if': 'skipped' } : {}) };
  const row: Marks = first && visitor ? { 'data-setup-unless': `${away} finished` } : {};
  return (
    <div {...panel} className="terminal-panel overflow-hidden rounded-panel">
    {first && visitor ? (
      <div data-setup-if="finished" data-setup-unless={away}>
        <Link data-setup-if="basics" href={CONTINUE_BASICS.href} className={GUIDE_ONLY}>
          {CONTINUE_BASICS.label}
        </Link>
      </div>
    ) : null}
    <details ref={steps} id={FINISH_SETUP_ID} {...row} data-setup-closes={first && !status.signedIn ? '' : undefined} className="group scroll-mt-20" open={firstDay}>
      <summary className="flex min-h-11 cursor-pointer list-none items-center gap-3 px-4 py-1.5 [&::-webkit-details-marker]:hidden">
        <IconTile icon={SquareCheckBig} group="learn" />
        <span className="min-w-0 flex-1">
          <span className="block text-body font-semibold leading-[1.4] text-ink">Finish setting up</span>
          {/* A count before the browser is read would be wrong (phone standard 3a). Its line is kept, so nothing moves. */}
          {first ? (
            <span aria-busy="true" className="relative block text-xs">
              &nbsp;
              <span data-skeleton className={`absolute left-0 top-1/2 block h-3 w-16 -translate-y-1/2 ${SKELETON}`} />
              <span className="sr-only">Loading</span>
            </span>
          ) : (
            <span className="block text-xs tabular-nums text-ink-3">{doneCount} of {items.length} done</span>
          )}
        </span>
        <ChevronDown size={16} aria-hidden className="text-ink-3 transition-transform group-open:rotate-180" />
      </summary>
      <p className="border-t border-line/70 px-4 pt-3 text-sm leading-relaxed text-ink-2">
        None of this is required. Each answer takes about a minute and makes every read yours.
      </p>

      {/* The guide and the Paper Bot are links, not steps: no step circle. The count in the header is
          the rows under Steps and nothing else (walk 0.446.0: 2 of 4 done over six rows). */}
      <ul className="mt-3 divide-y divide-line/70 border-t border-line/70">
        <li>
          {first && guide ? (
            <>
              <GuideRow guide={guide} data-setup-unless="set-up" />
              <GuideRow guide={CONTINUE_BASICS} data-setup-if="basics" />
              <GuideRow guide={LEARN_BASICS} data-setup-if="set-up" data-setup-unless="basics" />
            </>
          ) : (
            <GuideRow guide={guide ?? LEARN_BASICS} />
          )}
        </li>
        {status.signedIn ? (
          <li>
            <Link href="/paper-bot" className="flex min-h-11 items-center gap-3 px-4 py-2.5 transition hover:bg-panel/60">
              <span className="min-w-0 flex-1">
                <span className="block text-base font-medium text-ink-title">Try the Paper Bot</span>
                <span className="block text-sm leading-snug text-ink-2">Review a simulated trade before you approve it.</span>
              </span>
              <ArrowRight size={16} className="shrink-0 text-ink-3" aria-hidden />
            </Link>
          </li>
        ) : null}
      </ul>
      <p id={stepsLabel} className="border-t border-line/70 px-4 pt-3 text-xs font-semibold uppercase tracking-[0.08em] text-ink-3">Steps</p>
      <ul aria-labelledby={stepsLabel} className="divide-y divide-line/70">
        {items.map((item, i) => (
          <li key={item.id} data-setup-if={first && !item.always ? 'lists' : undefined}>
            {step(item, i)}
          </li>
        ))}
      </ul>
      {next ? (
        <div className="px-4 pb-4 pt-1">
          <Action wide href={next.href}>
            {next.label}
          </Action>
        </div>
      ) : null}
      <div className="flex items-center justify-between gap-3 border-t border-line/70 px-4">
        {first && fresh ? <SetupLink href={CHANGE_SETUP_HREF} label="Change my setup" data-setup-if="set-up" /> : null}
        {fresh ? <SetupLink href={start} label="Set up Lyra" data-setup-unless={first ? 'set-up' : undefined} /> : <SetupLink href={CHANGE_SETUP_HREF} label="Change my setup" />}
        {onHide ? (
          <button type="button" onClick={onHide} className="min-h-11 px-1 text-sm text-ink-3 underline-offset-2 hover:underline">
            Hide this
          </button>
        ) : null}
      </div>
    </details>
    {footer}
    </div>
  );
}
