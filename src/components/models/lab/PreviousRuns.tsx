'use client';

import { useEffect, useState } from 'react';
import { ChevronRight } from 'lucide-react';
import { Action, ICON, ListCard, Notice, Tag, TextAction } from '@/components/ScreenKit';
import { loadRuns, clearRuns, type RunHistoryEntry } from '@/lib/models/lab-history';
import type { LabConfig } from '@/lib/models/lab';
import { sydneyDayTime } from '@/lib/models/lab-time';

/**
 * Previous runs - the user's own Model Lab history, read from local storage. Each row can be
 * reopened, which restores its exact configuration into the question. Honest: this is the browser's
 * record of runs you have executed, not a server ledger. Its rows and its empty page are drawn in
 * learn-model-lab-failed-run-v3.html: each run says what it surfaced, or the step it stopped at.
 */

export function PreviousRuns({
  onReplay,
  onSetUp,
  run,
}: {
  onReplay: (config: LabConfig) => void;
  onSetUp: () => void;
  /** Starts a run of the question as it stands. Left out when that question cannot be run. */
  run?: { label: string; start: () => void };
}) {
  const [runs, setRuns] = useState<RunHistoryEntry[]>([]);

  useEffect(() => {
    setRuns(loadRuns());
  }, []);

  if (runs.length === 0) {
    return (
      <div className="grid gap-3">
        <Notice headline="No runs yet" lines={['A run shows here when it ends, finished or stopped.']} />
        <Action wide onClick={run ? run.start : onSetUp}>
          {run ? run.label : 'Set up a run'}
        </Action>
      </div>
    );
  }

  return (
    <div>
      <div className="flex items-center justify-between gap-3">
        <p className="text-xs text-ink-3">
          {runs.length} run{runs.length === 1 ? '' : 's'} on this device
        </p>
        <TextAction
          label="Clear"
          ariaLabel="Clear previous runs"
          onClick={() => {
            clearRuns();
            setRuns([]);
          }}
        />
      </div>

      <ListCard label="Previous runs">
        {runs.map((r) => (
          <li key={r.id} className="border-b border-line last:border-b-0">
            <button type="button" onClick={() => onReplay(r.config)} className="flex min-h-[64px] w-full items-center gap-[12px] py-[10px] text-left">
              <span className="min-w-0 flex-1">
                <span className="block break-words text-body font-semibold text-ink">
                  {r.modelName}
                  {r.sample ? ' · sample set' : ''}
                </span>{' '}
                <span className="block text-sub text-ink-2">{sydneyDayTime(r.at)}</span>{' '}
                <span className="block break-words text-xs text-ink-3">
                  {r.outcomeLabel}
                  {/* A run that stopped at its first step never counted its companies. */}
                  {r.stoppedAt === 1 ? '' : ` · ${r.reviewed.toLocaleString('en-US')} considered`}
                </span>
              </span>{' '}
              <span className="shrink-0">
                {r.stoppedAt ? (
                  <Tag kind="caution">{`Stopped at ${r.stoppedAt}`}</Tag>
                ) : (
                  <Tag kind={r.surfaced > 0 ? 'good' : 'plain'}>{`${r.surfaced.toLocaleString('en-US')} surfaced`}</Tag>
                )}
              </span>
              <ChevronRight aria-hidden size={ICON.small} strokeWidth={ICON.stroke} className="shrink-0 text-ink-3" />
            </button>
          </li>
        ))}
      </ListCard>
    </div>
  );
}
