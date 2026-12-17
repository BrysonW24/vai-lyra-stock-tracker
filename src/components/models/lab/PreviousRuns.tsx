'use client';

import { useEffect, useState } from 'react';
import { RotateCcw, Trash2 } from 'lucide-react';
import { loadRuns, clearRuns, type RunHistoryEntry } from '@/lib/models/lab-history';
import type { LabConfig } from '@/lib/models/lab';
import { sydneyDay } from '@/lib/models/lab-time';

/**
 * Previous runs - the user's own Model Lab history, read from local storage. Each row can be
 * reopened, which restores its exact configuration into the Run tab. Honest: this is the browser's
 * record of runs you have executed, not a server ledger.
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

export function PreviousRuns({ onReplay }: { onReplay: (config: LabConfig) => void }) {
  const [runs, setRuns] = useState<RunHistoryEntry[]>([]);

  useEffect(() => {
    setRuns(loadRuns());
  }, []);

  if (runs.length === 0) {
    return (
      <div className="terminal-panel rounded-2xl p-6 text-center">
        <p className="text-[14px] text-ink-2">No runs yet.</p>
        <p className="mt-1 text-[12px] text-ink-3">Runs you start in the Model Lab are saved here, on this device.</p>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <p className="text-[12px] text-ink-3">{runs.length} run{runs.length === 1 ? '' : 's'} on this device</p>
        <button
          type="button"
          onClick={() => {
            clearRuns();
            setRuns([]);
          }}
          className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-ink/10 px-3 text-xs text-ink-3 transition hover:border-negative-soft/30 hover:text-negative-soft"
        >
          <Trash2 size={12} /> Clear
        </button>
      </div>

      <ul className="space-y-2">
        {runs.map((r) => (
          <li key={r.id} className="terminal-panel-soft flex flex-wrap items-center gap-3 rounded-xl p-3">
            <div className="min-w-0 flex-1">
              <div className="flex items-baseline gap-2">
                <span className="text-[13px] font-semibold text-ink-title">{r.modelName}</span>
                <span className="text-[11px] text-ink-3">{r.outcomeLabel}</span>
              </div>
              <div className="mt-0.5 truncate text-[11px] text-ink-3">
                {r.universeLabel} · {r.reviewed.toLocaleString('en-US')} reviewed · {r.surfaced.toLocaleString('en-US')} surfaced ·{' '}
                <span className="font-mono">{r.version}</span>
              </div>
            </div>
            <span className="shrink-0 text-[11px] text-ink-dim">{timeAgo(r.at)}</span>
            <button
              type="button"
              onClick={() => onReplay(r.config)}
              className="inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-lg border border-ink/15 bg-ink/5 px-3 text-xs font-medium text-ink-title transition hover:bg-ink/10"
            >
              <RotateCcw size={12} /> Open
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
