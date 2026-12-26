'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { GOAL_TARGET_ERROR, parseGoalTarget } from '@/lib/goal-target-amount';
import { Pencil } from 'lucide-react';

/** A save slower than this is told as one with no answer. */
const SAVE_LIMIT_MS = 20_000;

/**
 * Saving the reader's own money goal, shared by every goal editor so each saves the same way: posts to
 * /api/account/goal (RLS-scoped) and refreshes the server render so the progress re-anchors at once.
 * `clear` saves no target. `saved` is true once a goal has been saved from here, until it is cleared.
 */
export function useGoalTarget(currentTarget: number | null, startOpen = false) {
  const router = useRouter();
  const [open, setOpen] = useState(startOpen);
  const [value, setValue] = useState(currentTarget ? String(currentTarget) : '');
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (clear: boolean) => {
    const targetAmount = clear ? null : parseGoalTarget(value);
    if (targetAmount === undefined) {
      setError(GOAL_TARGET_ERROR);
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const res = await fetch('/api/account/goal', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ targetAmount }),
        signal: AbortSignal.timeout(SAVE_LIMIT_MS),
      });
      const json = await res.json();
      if (!json.ok) {
        setError(json.error || 'Could not save.');
        setSaving(false);
        return;
      }
      setSaving(false);
      setSaved(targetAmount !== null);
      setValue(targetAmount === null ? '' : String(targetAmount));
      setOpen(false);
      router.refresh();
    } catch {
      // No answer is not a "no": it may have been saved before the connection went.
      setError("No answer came back, so Lyra can't tell whether that saved.");
      setSaving(false);
    }
  };

  const edit = (next: string) => {
    setValue(next);
    setError(null);
  };

  return { open, setOpen, value, edit, saving, saved, error, submit };
}

/**
 * Inline editor for the user's OWN money goal. Lets them anchor the whole cockpit to a real number
 * ("$50,000") instead of the milestone-ladder default.
 */
export function GoalTargetEditor({ currentTarget }: { currentTarget: number | null }) {
  const { open, setOpen, value, edit, saving, error, submit } = useGoalTarget(currentTarget);

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="inline-flex min-h-11 md:min-h-7 md:[@media(pointer:coarse)]:min-h-11 items-center gap-1 rounded border border-line-strong bg-panel px-1.5 py-0.5 font-mono text-xs uppercase tracking-[0.1em] text-ink-3 transition hover:text-ink-title"
      >
        <Pencil size={9} /> {currentTarget ? 'Edit target' : 'Set your target'}
      </button>
    );
  }

  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <input
        type="text"
        aria-label="Goal target amount"
        aria-invalid={Boolean(error)}
        inputMode="decimal"
        autoFocus
        value={value}
        onChange={(e) => edit(e.target.value)}
        placeholder="e.g. 50000"
        className="min-h-11 md:min-h-7 md:[@media(pointer:coarse)]:min-h-11 w-28 rounded border border-line-strong bg-panel px-2 py-1 font-mono text-xs text-ink focus:border-blue-focus focus:outline-none"
      />
      <button
        type="button"
        onClick={() => submit(false)}
        disabled={saving}
        className="min-h-11 md:min-h-7 md:[@media(pointer:coarse)]:min-h-11 rounded border border-positive/40 bg-positive-tint px-2 py-1 font-mono text-xs uppercase tracking-[0.1em] text-positive transition hover:brightness-125 disabled:opacity-50"
      >
        {saving ? 'Saving' : 'Save'}
      </button>
      {currentTarget && (
        <button type="button" onClick={() => submit(true)} disabled={saving} className="inline-flex min-h-11 md:min-h-7 md:[@media(pointer:coarse)]:min-h-11 items-center font-mono text-xs text-ink-3 transition hover:text-negative-soft">
          Clear
        </button>
      )}
      <button type="button" onClick={() => setOpen(false)} disabled={saving} className="inline-flex min-h-11 md:min-h-7 md:[@media(pointer:coarse)]:min-h-11 items-center font-mono text-xs text-ink-dim transition hover:text-ink-3">
        Cancel
      </button>
      {error && <span role="alert" className="w-full font-mono text-xs text-negative-soft">{error}</span>}
    </div>
  );
}
