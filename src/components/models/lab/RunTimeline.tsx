'use client';

import { useEffect, useId, useState, type ReactNode } from 'react';
import { ChevronDown } from 'lucide-react';
import { ICON, KeyValueLine, kitLabelClass, ListCard, Tag, TextAction } from '@/components/ScreenKit';
import { OpeningRow, StepStrip } from '@/components/ScreenKitForms';
import type { ModelFamily, RunResult, RunStage, StageState } from '@/lib/models/lab';

/**
 * A run, as learn-model-lab-v3.html draws it: a strip of how far it has got, its steps in order, and
 * what is left at each. The steps, their order and every count are the run's own; only the pacing is
 * presentation, because the run is worked out before it is stepped through. A count shows a dash until
 * the step that makes it is done. What the drawing leaves out (what the run was over, its caption, its
 * ID and version, and each step's log and sources) is one tap down. On a wide screen the steps are on the
 * left; what is left, and whatever the page hands in as `children`, are on the right.
 */

export const STEP_MS = 420;

export type TimelineMode = 'live' | 'completed';

function finalState(seed: StageState): StageState {
  return seed === 'warning' ? 'warning' : 'complete';
}

const isDone = (state: StageState) => state === 'complete' || state === 'warning';

function nf(n: number): string {
  return n.toLocaleString('en-US');
}

function timeAgo(iso: string, nowMs: number): string {
  const s = Math.max(0, Math.round((nowMs - new Date(iso).getTime()) / 1000));
  if (s < 60) return `${s}s ago`;
  const m = Math.round(s / 60);
  if (m < 60) return `${m}m ago`;
  return `${Math.round(m / 60)}h ago`;
}

export function RunTimeline({
  run,
  mode,
  modelName,
  family,
  caption,
  runId,
  startedAt,
  onDone,
  children,
}: {
  run: RunResult;
  mode: TimelineMode;
  modelName: string;
  family: ModelFamily;
  caption: string;
  runId: string | null;
  startedAt: string | null;
  onDone: () => void;
  children?: ReactNode;
}) {
  const [states, setStates] = useState<StageState[]>(() =>
    run.stages.map((s) => (mode === 'completed' ? finalState(s.state) : 'queued')),
  );
  const [open, setOpen] = useState<string | null>(null);
  const [allLogsOpen, setAllLogsOpen] = useState(false);
  const [done, setDone] = useState(mode === 'completed');
  const [now, setNow] = useState(() => Date.now());

  // StrictMode-safe: no started guard - the cleanup clears every timer, so the dev double-mount
  // simply restarts the reveal from zero instead of freezing it. Deps are [] on purpose: one reveal
  // per mounted run instance (the parent re-keys per run).
  useEffect(() => {
    if (mode !== 'live') return;
    setStates(run.stages.map(() => 'queued'));
    const timers: ReturnType<typeof setTimeout>[] = [];

    run.stages.forEach((stage, i) => {
      timers.push(
        setTimeout(() => {
          setStates((prev) => prev.map((s, idx) => (idx === i ? 'running' : s)));
        }, i * STEP_MS),
      );
      timers.push(
        setTimeout(
          () => {
            setStates((prev) => prev.map((s, idx) => (idx === i ? finalState(stage.state) : s)));
          },
          i * STEP_MS + STEP_MS * 0.62,
        ),
      );
    });

    timers.push(
      setTimeout(() => {
        setDone(true);
        onDone();
      }, run.stages.length * STEP_MS + 300),
    );

    return () => timers.forEach(clearTimeout);
    // Run once for this run instance (parent re-keys on each run).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Keep the "Started Xm ago" line honest without a fast clock.
  useEffect(() => {
    if (!startedAt) return;
    const id = setInterval(() => setNow(Date.now()), 15_000);
    return () => clearInterval(id);
  }, [startedAt]);

  const finished = done || mode === 'completed';
  const { reviewed, passed, surfaced, illustrative, ranOn, version } = run.summary;

  const subtitle = illustrative
    ? finished
      ? `${modelName} example run complete - every number below comes from the bundled example set, not from companies Lyra scanned.`
      : `${modelName} example run - stepping through stages already worked out on the bundled example set.`
    : finished
      ? `${modelName} complete - every number below is from ${ranOn ? `the run on ${ranOn}` : 'this run'}.`
      : `${modelName} replay - stepping through stages already worked out ${ranOn ? `in the run on ${ranOn}` : 'on your latest scan'}.`;

  const stepsDone = states.filter(isDone).length;
  const total = run.stages.length;
  /** A count is known once the step that makes it is done, or the whole run is. */
  const after = (step: number) => finished || (states[step] !== undefined && isDone(states[step]));
  const counts = funnelCounts(family, { reviewed, passed, surfaced: finished ? surfaced : null }, after);

  return (
    <div className="grid grid-cols-1 gap-3 lg:grid-cols-[minmax(0,26rem)_minmax(0,1fr)] lg:items-start">
      <ListCard title={illustrative ? 'Run · sample set' : 'Model execution'} titleLook="label">
        <li className="pb-[8px] pt-[4px]">
          <StepStrip done={stepsDone} of={total} label="Steps done" />
        </li>
        {run.stages.map((stage, i) => (
          <StageRow
            key={stage.id}
            stage={stage}
            state={states[i]!}
            n={i + 1}
            blocked={reviewed - passed}
            open={allLogsOpen || open === stage.id}
            onToggle={() => setOpen((cur) => (cur === stage.id ? null : stage.id))}
          />
        ))}
        <OpeningRow name="About this run">
          <div className="grid gap-2">
            <p>{subtitle}</p>
            {caption ? <p className="text-ink-3">{caption}</p> : null}
            <KeyValueLine label="Universe" value={`${nf(reviewed)} ${reviewed === 1 ? 'company' : 'companies'}`} />
            {startedAt ? <KeyValueLine label="Started" value={timeAgo(startedAt, now)} /> : null}
            {runId ? <KeyValueLine label="Run ID" value={runId.slice(0, 8)} /> : null}
            {/* A long name with no spaces: it wraps under itself, where a KeyValueLine would not. */}
            <p className="break-words text-ink-3 [overflow-wrap:anywhere]">{version}</p>
            <div>
              <TextAction label={allLogsOpen ? 'Hide run log' : 'View run log'} onClick={() => setAllLogsOpen((v) => !v)} />
            </div>
          </div>
        </OpeningRow>
      </ListCard>

      <div className="grid min-w-0 gap-3">
        <Funnel title={finished ? 'What is left' : 'So far'} counts={counts} source={run.summary.source} />
        {children}
      </div>
    </div>
  );
}

type FunnelCount = { name: string; value: number | null; last?: boolean };

/** The four counts of a run. `after(n)` says whether the step at `n`, counted from 0, is done: a count is null until its step is. */
export function funnelCounts(
  family: ModelFamily,
  { reviewed, passed, surfaced }: { reviewed: number | null; passed: number | null; surfaced: number | null },
  after: (step: number) => boolean,
): FunnelCount[] {
  // The engine gives every company its score at step 2 and stops names at step 5; the radar scores at step 3 and ranks at step 4.
  const [scoredAt, passedAt] = family === 'ew' ? [1, 4] : [2, 3];
  return [
    // The size of the universe is known the moment a run starts.
    { name: 'Companies considered', value: reviewed },
    { name: 'Scores worked out', value: after(scoredAt) ? reviewed : null },
    { name: family === 'ew' ? 'Passing the risk gates' : 'Cleared for ranking', value: after(passedAt) ? passed : null },
    { name: 'Surfaced', value: surfaced, last: true },
  ];
}

/**
 * What is left at each point of the run, each bar as wide as its share of the companies it began with. `missing` is
 * what a count that will never come says ("Not reached"); without it a dash means not yet.
 */
export function Funnel({ title, counts, missing, source }: { title: string; counts: FunnelCount[]; missing?: string; /** Whose figures the counts are, and their day. */ source?: string }) {
  const from = counts[0]?.value ?? 0;
  return (
    <ListCard title={title} titleLook="label" foot={source ? [source] : undefined}>
      {counts.map(({ name, value, last }) => (
        <li key={name} className="grid gap-[6px] pb-[12px] text-sub text-ink-2">
          <span className="flex justify-between gap-[8px]">
            {name}
            <span className="whitespace-nowrap font-semibold tabular-nums text-ink">
              {value === null && missing ? (
                missing
              ) : value === null ? (
                <>
                  <span aria-hidden>-</span>
                  <span className="sr-only">not yet</span>
                </>
              ) : (
                nf(value)
              )}
            </span>
          </span>
          <span aria-hidden className="block h-[8px] overflow-hidden rounded-full bg-track">
            <span className={`block h-full rounded-full ${last ? 'bg-ink' : 'bg-ink-3'}`} style={{ width: `${value && from > 0 ? Math.min(100, (value / from) * 100) : 0}%` }} />
          </span>
        </li>
      ))}
    </ListCard>
  );
}

const QUEUED = 'Queued - starts when the run reaches this step';

/** One step of a run. A step that has something to show opens to it; `stopped` and `not-run` are for a run that failed. */
export function StageRow({ stage, state, n, blocked, open, onToggle }: {
  stage: RunStage;
  state: StageState | 'stopped' | 'not-run';
  n: number;
  /** How many names the risk gates stopped. Leave out when the run ended before it was counted. */
  blocked?: number;
  open: boolean;
  onToggle: () => void;
}) {
  const statusId = useId();
  const failed = state === 'stopped' || state === 'not-run';
  // A step being replayed towards the point where the run stopped has nothing to open to.
  const revealed = state !== 'queued' && !failed && stage.output !== '';
  const number = <span className="grid h-[28px] w-[28px] shrink-0 place-items-center rounded-full bg-blue-tint text-sub font-bold text-blue-info">{n}</span>;
  const name = <span className="min-w-[84px] flex-1 break-words text-body font-semibold text-ink">{stage.label}</span>;

  if (failed) {
    return (
      <li className="flex min-h-[52px] items-center gap-[12px] border-b border-line py-1.5 last:border-b-0">
        {number} {name} <Tag kind={state === 'stopped' ? 'caution' : 'plain'}>{state === 'stopped' ? 'Stopped' : 'Not run'}</Tag>
      </li>
    );
  }

  return (
    <li className="border-b border-line last:border-b-0">
      <button
        type="button"
        onClick={() => {
          if (revealed) onToggle();
        }}
        aria-expanded={revealed ? open : undefined}
        aria-disabled={!revealed}
        aria-describedby={state === 'queued' ? statusId : undefined}
        className="flex min-h-[52px] w-full items-center gap-[12px] py-1.5 text-left aria-disabled:cursor-default"
      >
        {number}{' '}
        {/* The name keeps room for its longest words: a tag that will not fit beside it goes under it. */}
        <span className="flex min-w-0 flex-1 flex-wrap items-center gap-x-[12px] gap-y-[2px]">
          {name}
          {state === 'complete' ? (
            <Tag kind="good">Done</Tag>
          ) : state === 'warning' ? (
            // A step ends this way only when a risk gate stopped a name.
            <Tag kind="caution">{blocked ? `${blocked} blocked` : 'Some blocked'}</Tag>
          ) : state === 'running' ? (
            <Tag>Running</Tag>
          ) : (
            <span id={statusId} className="sr-only">
              {QUEUED}
            </span>
          )}
        </span>
        {revealed ? (
          <ChevronDown aria-hidden size={ICON.small} strokeWidth={ICON.stroke} className={`shrink-0 text-ink-3 transition-transform ${open ? 'rotate-180' : ''}`} />
        ) : null}
      </button>
      {open && revealed ? (
        <div className="pb-[12px] pl-[40px] text-sub text-ink-2">
          <p>{stage.output}</p>
          {stage.logs?.length ? (
            <>
              <p className={`mt-2 ${kitLabelClass}`}>What this step did</p>
              <ul className="mt-1 list-disc space-y-1 pl-4">
                {stage.logs.map((line) => (
                  <li key={line}>{line}</li>
                ))}
              </ul>
            </>
          ) : null}
          <p className={`mt-2 ${kitLabelClass}`}>Sources used</p>
          <p className="mt-1">{stage.sources.join(', ')}</p>
        </div>
      ) : null}
    </li>
  );
}
