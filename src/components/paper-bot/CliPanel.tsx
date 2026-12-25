'use client';

import type { RefObject } from 'react';
import { Loader2, CornerDownLeft } from 'lucide-react';
import type { CliEntry } from './paper-bot-types';

const QUICK_CMDS = ['status', 'positions', 'pnl', 'propose NVDA 10', 'approve', 'execute', 'flags'];

interface CliPanelProps {
  log: CliEntry[];
  input: string;
  onInputChange: (value: string) => void;
  busy: boolean;
  onRun: (line: string) => void;
  endRef: RefObject<HTMLDivElement | null>;
  /** One line above the log, for something a reader should know before running a command. */
  note?: string;
}

/**
 * Command line - drives the same paper-only engine as the buttons. Pure presentational: it sits inside
 * the Command line row, which opens it, so it has no card or toggle of its own.
 */
export function CliPanel({ log, input, onInputChange, busy, onRun, endRef, note }: CliPanelProps) {
  return (
    <div className="space-y-2">
      {note ? <p className="text-xs text-ink-2">{note}</p> : null}
      <div className="max-h-44 overflow-y-auto rounded-cell border border-line bg-well p-2 font-mono text-xs leading-relaxed">
        {log.length === 0 ? (
          <p className="text-ink-3">
            Type <span className="text-pending">help</span> to list commands. It drives the same practice-only engine as the buttons.
          </p>
        ) : (
          log.map((e, i) => (
            <div key={i} className="mb-1">
              <p className="text-pending">&gt; {e.cmd}</p>
              {e.lines.map((ln, j) => (
                <p key={j} className={e.ok ? 'text-ink-2' : 'text-negative'} style={{ whiteSpace: 'pre-wrap' }}>{ln}</p>
              ))}
            </div>
          ))
        )}
        <div ref={endRef} />
      </div>
      <form onSubmit={(ev) => { ev.preventDefault(); onRun(input); }} className="flex items-center gap-2">
        <span aria-hidden className="font-mono text-sub text-pending">&gt;</span>
        <input
          value={input}
          onChange={(e) => onInputChange(e.target.value)}
          aria-label="Command"
          placeholder="help"
          disabled={busy}
          spellCheck={false}
          autoCapitalize="none"
          className="min-h-11 min-w-0 flex-1 rounded-cell border border-line-strong bg-panel px-2 font-mono text-body text-ink outline-none focus:border-blue-focus/50"
        />
        <button
          type="submit"
          disabled={busy || !input.trim()}
          aria-label="Run command"
          className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-cell border border-pending/40 bg-blue-tint text-pending disabled:opacity-50"
        >
          {busy ? <Loader2 aria-hidden size={16} className="animate-spin" /> : <CornerDownLeft aria-hidden size={16} />}
        </button>
      </form>
      <div className="flex flex-wrap gap-2">
        {QUICK_CMDS.map((c) => (
          <button
            key={c}
            type="button"
            onClick={() => onRun(c)}
            disabled={busy}
            className="inline-flex min-h-11 items-center rounded-full border border-line bg-chrome px-3 font-mono text-xs text-ink-2 transition hover:border-pending/40 hover:text-pending disabled:opacity-50"
          >
            {c}
          </button>
        ))}
      </div>
    </div>
  );
}
