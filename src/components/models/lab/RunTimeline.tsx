'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { Check, AlertTriangle, ChevronDown } from 'lucide-react';
import type { ModelFamily, RunResult, RunStage, StageState } from '@/lib/models/lab';

/**
 * Centre panel - Live model execution. An honest, staged reveal of the REAL pipeline that produced
 * the run. Each stage moves queued -> running -> complete (or warning) and shows the actual output
 * that stage produced - counts derived from real data, never invented. Idle mode previews the same
 * real stages queued (metrics read "-") before Run is pressed; completed mode renders the finished
 * run instantly (e.g. returning from another tab) without replaying the animation. The pacing is
 * presentation; the stages, their order, and their outputs are real. The caption states plainly
 * whether this is a live computation (Live models) or a replay of the shadow-live pipeline over an
 * illustrative universe (EW models), so nothing here pretends to scan companies that do not exist.
 */

const STEP_MS = 420;

export type TimelineMode = 'idle' | 'live' | 'completed';

function finalState(seed: StageState): StageState {
  return seed === 'warning' ? 'warning' : 'complete';
}

function nf(n: number): string {
  return n.toLocaleString('en-US');
}

function StageDot({ state }: { state: StageState }) {
  if (state === 'complete') {
    return (
      <span className="flex h-5 w-5 items-center justify-center rounded-full border border-positive/60 bg-positive/10">
        <Check size={11} className="text-positive" />
      </span>
    );
  }
  if (state === 'warning') {
    return (
      <span className="flex h-5 w-5 items-center justify-center rounded-full border border-accent/60 bg-accent/10">
        <AlertTriangle size={10} className="text-accent" />
      </span>
    );
  }
  if (state === 'running') {
    return (
      <span className="relative flex h-5 w-5 items-center justify-center">
        <span className="absolute h-5 w-5 animate-ping rounded-full border border-blue-info/50" />
        <span className="h-5 w-5 rounded-full border-2 border-blue-info/70 bg-blue-info/15" />
        <span className="absolute h-1.5 w-1.5 rounded-full bg-blue-info" />
      </span>
    );
  }
  return <span className="flex h-5 w-5 items-center justify-center rounded-full border border-ink/15 bg-ink/[0.02]" />;
}

function useCountUp(target: number, durationMs: number, active: boolean): number {
  const [value, setValue] = useState(0);
  const raf = useRef<number | null>(null);
  useEffect(() => {
    if (!active) return;
    let start: number | null = null;
    const tick = (t: number) => {
      if (start === null) start = t;
      const p = Math.min(1, (t - start) / durationMs);
      // easeOutCubic
      const eased = 1 - Math.pow(1 - p, 3);
      setValue(Math.round(target * eased));
      if (p < 1) raf.current = requestAnimationFrame(tick);
      else setValue(target);
    };
    raf.current = requestAnimationFrame(tick);
    return () => {
      if (raf.current) cancelAnimationFrame(raf.current);
    };
  }, [target, durationMs, active]);
  return value;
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
}: {
  run: RunResult;
  mode: TimelineMode;
  modelName: string;
  family: ModelFamily;
  caption: string;
  runId: string | null;
  startedAt: string | null;
  onDone: () => void;
}) {
  const [states, setStates] = useState<StageState[]>(() =>
    run.stages.map((s) => (mode === 'completed' ? finalState(s.state) : 'queued')),
  );
  const [elapsed, setElapsed] = useState(0);
  const [open, setOpen] = useState<string | null>(null);
  const [allLogsOpen, setAllLogsOpen] = useState(false);
  const [done, setDone] = useState(mode === 'completed');
  const [now, setNow] = useState(() => Date.now());

  const totalMs = run.stages.length * STEP_MS + 300;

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
      }, totalMs),
    );

    const started = performance.now();
    const clock = setInterval(() => setElapsed(performance.now() - started), 50);
    timers.push(setTimeout(() => clearInterval(clock), totalMs) as unknown as ReturnType<typeof setTimeout>);

    return () => {
      timers.forEach(clearTimeout);
      clearInterval(clock);
    };
    // Run once for this run instance (parent re-keys on each run).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Keep the "Started Xm ago" footer honest without a fast clock.
  useEffect(() => {
    if (!startedAt) return;
    const id = setInterval(() => setNow(Date.now()), 15_000);
    return () => clearInterval(id);
  }, [startedAt]);

  const idle = mode === 'idle';
  const finished = done || mode === 'completed';
  const active = mode === 'live';

  const passedC = useCountUp(run.summary.passed, totalMs, active);
  const surfacedC = useCountUp(run.summary.surfaced, totalMs, active);
  // 4th cell - the real per-stage workload the pipeline states in its own logs
  // (EW: 10 domains x names; radar: 5 drivers x names).
  const unitsPerName = family === 'ew' ? 10 : 5;
  const workC = useCountUp(run.summary.reviewed * unitsPerName, totalMs, active);

  // The size of the universe is known the moment a run starts, so it is shown at once, never counted up from 0.
  const reviewed = idle ? null : run.summary.reviewed;
  const passed = idle ? null : mode === 'completed' ? run.summary.passed : passedC;
  const surfaced = idle ? null : mode === 'completed' ? run.summary.surfaced : surfacedC;
  const work = idle ? null : mode === 'completed' ? run.summary.reviewed * unitsPerName : workC;

  const subtitle = idle
    ? `${modelName} ready - press Run to watch the pipeline work.`
    : run.summary.illustrative
      ? finished
        ? `${modelName} example run complete - every number below comes from the bundled example set, not from companies Lyra scanned.`
        : `${modelName} example run - stepping through stages already worked out on the bundled example set.`
      : finished
        ? `${modelName} complete - every number below is from ${run.summary.ranOn ? `the run on ${run.summary.ranOn}` : 'this run'}.`
        : `${modelName} replay - stepping through stages already worked out ${run.summary.ranOn ? `in the run on ${run.summary.ranOn}` : 'on your latest scan'}.`;

  return (
    <section className="terminal-panel rounded-2xl p-4">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-2">
        {/* The run computes synchronously before this animation begins - so the badge and
            timer describe a staged REPLAY of the completed pipeline, never live execution
            time (2026-08-11 audit). */}
        <div className="flex items-center gap-2">
          <h2 className="text-sm font-semibold text-ink-title">{run.summary.illustrative ? 'Run · sample set' : 'Model execution'}</h2>
          {idle ? (
            <span className="rounded-full bg-ink/10 px-2 py-0.5 text-xs font-medium text-ink-3">Idle</span>
          ) : finished ? (
            <span className="rounded-full bg-positive-tint px-2 py-0.5 text-xs font-medium text-positive ring-1 ring-positive/30">
              Complete
            </span>
          ) : (
            <span className="flex items-center gap-1 rounded-full bg-positive-tint px-2 py-0.5 text-xs font-medium text-positive ring-1 ring-positive/30">
              <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-positive" /> Replaying
            </span>
          )}
          {active ? <span className="font-mono text-xs tabular-nums text-ink-3">replay {(elapsed / 1000).toFixed(1)}s</span> : null}
        </div>
        <div className="glass-well rounded-xl px-3 py-1.5 text-right">
          <div className="text-xs uppercase tracking-wide text-ink-3">Universe</div>
          <div className="text-[13px] font-semibold tabular-nums text-ink-title">
            {reviewed == null ? '-' : `${nf(reviewed)} ${reviewed === 1 ? 'company' : 'companies'}`}
          </div>
        </div>
      </div>

      <p className="mt-1.5 text-[12px] text-ink-2">{subtitle}</p>
      <p className="mt-1 text-xs leading-relaxed text-ink-3">{caption}</p>

      {/* Stage stepper */}
      <ol className="mt-4 space-y-1">
        {run.stages.map((stage, i) => (
          <StageRow
            key={stage.id}
            stage={stage}
            state={states[i]}
            last={i === run.stages.length - 1}
            n={i + 1}
            open={allLogsOpen || open === stage.id}
            onToggle={() => setOpen((cur) => (cur === stage.id ? null : stage.id))}
          />
        ))}
      </ol>

      {/* Stats strip */}
      <div className="glass-well mt-4 grid grid-cols-2 gap-px overflow-hidden rounded-xl">
        <StatCell label="Companies considered" value={reviewed} />
        <StatCell label={family === 'ew' ? 'Domain scores computed' : 'Driver scores computed'} value={work} />
        <StatCell label={family === 'ew' ? 'Passing risk gates' : 'Cleared for ranking'} value={passed} tone={family === 'ew' ? 'emerald' : undefined} />
        <StatCell label="Surfaced candidates" value={surfaced} tone="emerald" />
      </div>

      {/* Footer */}
      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-ink/5 pt-2.5">
        <p className="min-w-0 break-words text-xs text-ink-3">
          {idle || !runId || !startedAt ? (
            'No run yet.'
          ) : (
            <>
              Started {timeAgo(startedAt, now)} · Run ID:{' '}
              <span className="font-mono text-xs text-ink-3" title={runId}>
                {runId.slice(0, 8)}
              </span>
              {' · '}
              <span className="font-mono text-xs text-ink-dim">{run.summary.version}</span>
            </>
          )}
        </p>
        {!idle ? (
          <button
            type="button"
            onClick={() => setAllLogsOpen((v) => !v)}
            className="inline-flex min-h-11 shrink-0 items-center text-xs font-medium text-blue-info transition hover:text-blue-info"
          >
            {allLogsOpen ? 'Hide run log' : 'View run log'}
          </button>
        ) : null}
      </div>
    </section>
  );
}

function StatCell({ label, value, tone }: { label: string; value: number | null; tone?: 'emerald' }) {
  return (
    <div className="bg-chrome/60 px-3 py-2.5">
      <div className={`text-lg font-bold tabular-nums ${value == null ? 'text-ink-dim' : tone === 'emerald' ? 'text-positive' : 'text-ink-title'}`}>
        {value == null ? '-' : nf(value)}
      </div>
      <div className="break-words text-xs uppercase tracking-wide text-ink-3">{label}</div>
    </div>
  );
}

function StageRow({
  stage,
  state,
  last,
  n,
  open,
  onToggle,
}: {
  stage: RunStage;
  state: StageState;
  last: boolean;
  n: number;
  open: boolean;
  onToggle: () => void;
}) {
  const statusId = useId();
  const revealed = state === 'complete' || state === 'warning' || state === 'running';
  // No per-stage second counts: doneAt was the REPLAY animation's timing, not a measured
  // pipeline duration - an unmeasured number rendered as one (2026-08-11 audit).
  const statusLine =
    state === 'complete'
      ? 'Completed'
      : state === 'warning'
        ? 'Completed with warnings'
        : state === 'running'
          ? 'Running'
          : 'Queued - starts when the run reaches this step';

  return (
    <li
      className={`relative rounded-xl border transition-all duration-300 ${
        state === 'running'
          ? 'border-blue-info/30 bg-blue-info/[0.06]'
          : state === 'complete' || state === 'warning'
            ? 'border-ink/8 bg-ink/[0.02]'
            : 'border-transparent bg-transparent'
      }`}
    >
      {!last ? <span aria-hidden className="absolute bottom-[-0.3rem] left-[1.36rem] top-[2.15rem] w-px bg-ink/8" /> : null}
      <button
        type="button"
        onClick={() => { if (revealed) onToggle(); }}
        aria-disabled={!revealed}
        aria-describedby={!revealed ? statusId : undefined}
        className="flex min-h-11 w-full items-center gap-3 px-3 py-2 text-left aria-disabled:cursor-default"
      >
        <span className="flex h-5 w-5 shrink-0 items-center justify-center">
          <StageDot state={state} />
        </span>
        <span className="min-w-0 flex-1">
          <span className={`block break-words text-[13px] ${state === 'queued' ? 'text-ink-dim' : 'text-ink-title'}`}>{n} {stage.label}</span>
          <span
            id={statusId}
            className={`block text-xs ${
              state === 'running' ? 'text-blue-info' : state === 'warning' ? 'text-accent' : state === 'complete' ? 'text-positive' : 'text-ink-dim'
            }`}
          >
            {statusLine}
          </span>
        </span>
        <span className="hidden max-w-[45%] shrink-0 break-words text-right text-xs tabular-nums text-ink-3 sm:block">
          {revealed ? stage.output : '-'}
        </span>
        {revealed ? (
          <ChevronDown size={13} className={`shrink-0 text-ink-dim transition-transform ${open ? 'rotate-180' : ''}`} />
        ) : null}
      </button>
      {open && revealed ? (
        <div className="border-t border-ink/5 px-3 py-2 pl-11">
          <p className="text-xs text-ink-2 sm:hidden">{stage.output}</p>
          {stage.logs && stage.logs.length ? (
            <>
              <p className="mt-1 text-xs font-semibold uppercase tracking-wide text-ink-dim">What this step did</p>
              <ul className="mt-1 space-y-0.5">
                {stage.logs.map((l, i) => (
                  <li key={i} className="flex gap-1.5 text-xs leading-relaxed text-ink-2">
                    <span className="text-ink-dim">·</span>
                    <span>{l}</span>
                  </li>
                ))}
              </ul>
            </>
          ) : null}
          <p className="mt-2 text-xs font-semibold uppercase tracking-wide text-ink-dim">Sources used</p>
          <div className="mt-1 flex flex-wrap gap-1">
            {stage.sources.map((src) => (
              <span key={src} className="rounded-md bg-ink/[0.04] px-1.5 py-0.5 text-xs text-ink-2">
                {src}
              </span>
            ))}
          </div>
        </div>
      ) : null}
    </li>
  );
}
