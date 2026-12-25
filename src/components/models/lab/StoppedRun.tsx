'use client';

import { CircleAlert, RotateCw } from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';
import { Action, ICON, ListCard, Notice } from '@/components/ScreenKit';
import { StepStrip } from '@/components/ScreenKitForms';
import { Funnel, funnelCounts, STEP_MS, StageRow } from '@/components/models/lab/RunTimeline';
import type { ModelFamily, RunStopped } from '@/lib/models/lab';
import { sydneyDayTime } from '@/lib/models/lab-time';

/**
 * A run that stopped part way, as learn-model-lab-failed-run-v3.html draws it: what stopped and where, one button,
 * the steps with the red one, how far the companies got, and what is kept. A step that finished still opens to its
 * own log. Nothing from a half run is surfaced: no name is shown. Run again goes through the steps from the first
 * before it says it stopped, or a run that stops at the same step would look like a button that did nothing. On a
 * laptop the stopped run is on the left and how far it got on the right.
 */

/** "Step 1", "Steps 1 and 2", "Steps 1 to 4". */
const finished = (n: number) => (n === 1 ? 'Step 1' : n === 2 ? 'Steps 1 and 2' : `Steps 1 to ${n}`);

export function StoppedRun({ stopped, family, stoppedAt, onRunAgain, again: startedAgain = false, children }: {
  stopped: RunStopped;
  family: ModelFamily;
  stoppedAt: string;
  onRunAgain: () => void;
  /** Run again was pressed: its steps are gone through first. */
  again?: boolean;
  children?: ReactNode;
}) {
  const [open, setOpen] = useState<string | null>(null);
  const { steps, done, at, about, reviewed } = stopped;
  // The step being gone through, counted from 0; null once it has stopped.
  const [going, setGoing] = useState<number | null>(startedAgain ? 0 : null);
  useEffect(() => {
    if (going === null) return;
    const timer = setTimeout(() => setGoing(going + 1 < at ? going + 1 : null), STEP_MS);
    return () => clearTimeout(timer);
  }, [going, at]);
  const step = steps[at - 1]!.label;
  const again = (
    <Action wide onClick={onRunAgain}>
      <RotateCw aria-hidden size={ICON.small} strokeWidth={ICON.stroke} className="shrink-0" />
      Run again
    </Action>
  );

  /** What a step says of itself, while they are gone through and once the run has stopped. */
  const stateOf = (i: number) => {
    const finishedAs = done[i]?.state === 'warning' ? 'warning' : 'complete';
    if (going !== null) return i < going ? finishedAs : i === going ? 'running' : 'queued';
    return done[i] ? finishedAs : i === at - 1 ? 'stopped' : 'not-run';
  };

  return (
    <div className="grid grid-cols-1 gap-3 lg:grid-cols-[minmax(0,26rem)_minmax(0,1fr)] lg:items-start">
      <div className="grid min-w-0 gap-3">
        {going === null ? (
          <>
            <Notice
              kind="trouble"
              icon={CircleAlert}
              headline={`The run stopped at step ${at} of ${steps.length}`}
              lines={[`${step} could not be worked out.`, 'No company was surfaced.']}
              facts={[`Stopped ${sydneyDayTime(stoppedAt)}`]}
            />
            <div className="lg:hidden">{again}</div>
          </>
        ) : (
          <Notice headline="Starting again" lines={['From step 1.']} />
        )}
        <ListCard title={about.illustrative ? 'Run · sample set' : 'Model execution'} titleLook="label">
          <li className="pb-[8px] pt-[4px]">
            <StepStrip done={going ?? done.length} of={steps.length} stopped={going === null} label="Steps done" />
          </li>
          {steps.map(({ id, label }, i) => (
            <StageRow
              key={id}
              stage={done[i] ?? { id, label, sources: [], output: '', state: 'queued' }}
              state={stateOf(i)}
              n={i + 1}
              open={open === id}
              onToggle={() => setOpen((cur) => (cur === id ? null : id))}
            />
          ))}
        </ListCard>
        {going === null ? <div className="hidden lg:block">{again}</div> : null}
      </div>
      <div className="grid min-w-0 gap-3">
        <Funnel
          title={going === null ? 'How far it got' : 'So far'}
          missing={going === null ? 'Not reached' : undefined}
          source={about.source}
          counts={funnelCounts(family, { reviewed, passed: null, surfaced: null }, (n) => (going ?? done.length) > n)}
        />
        {going === null ? (
          <>
            <ListCard label="What was kept">
              <KeptRow bad name="Why it stopped" lines={[`${step} could not be worked out from the data on this page.`, 'If it stops here again, reload the page to read the data fresh.']} />
              <KeptRow name="What is kept" lines={[...(done.length ? [`${finished(done.length)}, shown here.`] : []), 'This run in Previous runs, on this device.']} />
              <KeptRow name="What is not" lines={['No company is surfaced or saved.']} />
            </ListCard>
            <div className="lg:hidden">{again}</div>
          </>
        ) : null}
        {children}
      </div>
    </div>
  );
}

/** One line of why a run stopped, or what it kept or lost. */
function KeptRow({ name, lines, bad = false }: { name: string; lines: string[]; bad?: boolean }) {
  return (
    <li className="flex gap-[12px] border-b border-line py-[10px] last:border-b-0">
      <span aria-hidden className={`mt-[7px] h-[8px] w-[8px] shrink-0 rounded-full ${bad ? 'bg-negative' : 'bg-ink-3'}`} />
      <span className="min-w-0">
        <span className="block text-body font-semibold text-ink">{name}</span>
        {lines.map((line) => (
          <span key={line} className="block text-sub text-ink-2">
            {line}
          </span>
        ))}
      </span>
    </li>
  );
}
