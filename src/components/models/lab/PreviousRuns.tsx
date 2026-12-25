'use client';

import { useEffect, useState } from 'react';
import { FlaskConical } from 'lucide-react';
import { Action, EmptyState, ListCard, TextAction } from '@/components/ScreenKit';
import { loadRuns, clearRuns, type RunHistoryEntry } from '@/lib/models/lab-history';
import type { LabConfig } from '@/lib/models/lab';
import { sydneyDay } from '@/lib/models/lab-time';

/**
 * Previous runs - the user's own Model Lab history, read from local storage. Each row can be
 * reopened, which restores its exact configuration into the question. Honest: this is the browser's
 * record of runs you have executed, not a server ledger. Empty is drawn in learn-model-lab-v3.html.
 */

function timeAgo(iso: string): string {
  const then = new Date(iso).getTime();
  const now = Date.now();
  const s = Math.max(0, Math.round((now - then) / 1000));
  if (s < 60) return `${s}s ago`;
  const m = Math.round(s / 60);
  if (m < 60) return `${m}m ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h}h ago`;
  return sydneyDay(iso);
}

export function PreviousRuns({ onReplay, onSetUp }: { onReplay: (config: LabConfig) => void; onSetUp?: () => void }) {
  const [runs, setRuns] = useState<RunHistoryEntry[]>([]);

  useEffect(() => {
    setRuns(loadRuns());
  }, []);

  if (runs.length === 0) {
    return (
      <div className="terminal-panel rounded-panel">
        <EmptyState
          icon={FlaskConical}
          group="research"
          line="No runs yet"
          second="A finished run is kept here, on this device."
          action={
            onSetUp ? (
              <Action quiet onClick={onSetUp}>
                Set up a run
              </Action>
            ) : undefined
          }
        />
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
          <li key={r.id} className="flex min-h-[64px] items-center justify-between gap-3 border-b border-line py-[10px] last:border-b-0">
            <span className="min-w-0">
              <span className="block break-words text-body font-semibold text-ink">{r.modelName}</span>
              <span className="block break-words text-sub text-ink-2">
                <span>{r.outcomeLabel}</span> · {timeAgo(r.at)}
              </span>
              <span className="block break-words text-xs text-ink-3">
                {r.universeLabel} · {r.reviewed.toLocaleString('en-US')} reviewed · {r.surfaced.toLocaleString('en-US')} surfaced
              </span>
              <span className="block text-xs text-ink-3 [overflow-wrap:anywhere]">{r.version}</span>
            </span>
            <TextAction label="Open" ariaLabel={`Open ${r.modelName}, ${r.outcomeLabel}, ${timeAgo(r.at)}`} onClick={() => onReplay(r.config)} />
          </li>
        ))}
      </ListCard>
    </div>
  );
}
