'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { GOAL_TARGET_ERROR, parseGoalTarget } from '@/lib/goal-target-amount';
import { Pencil } from 'lucide-react';

/**
 * Saving the reader's own money goal, shared by every goal editor so each saves the same way: posts to
 * /api/account/goal (RLS-scoped) and refreshes the server render so the progress re-anchors at once.
 * `clear` saves no target.
 */
export function useGoalTarget(currentTarget: number | null, startOpen = false) {
  const router = useRouter();
  const [open, setOpen] = useState(startOpen);
  const [value, setValue] = useState(currentTarget ? String(currentTarget) : '');
  const [saving, setSaving] = useState(false);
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
      });
      const json = await res.json();
      if (!json.ok) {
        setError(json.error || 'Could not save.');
        setSaving(false);
        return;
      }
      setSaving(false);
      setValue(targetAmount === null ? '' : String(targetAmount));
      setOpen(false);
      router.refresh();
    } catch {
      setError('Could not save.');
      setSaving(false);
    }
  };

  const edit = (next: string) => {
    setValue(next);
    setError(null);
  };

  return { open, setOpen, value, edit, saving, error, submit };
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
        className="inline-flex items-center gap-1 rounded border border-line-strong bg-panel px-1.5 py-0.5 font-mono text-[9px] uppercase tracking-[0.1em] text-ink-3 transition hover:text-ink-title"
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
        className="w-28 rounded border border-line-strong bg-panel px-2 py-1 font-mono text-xs text-ink focus:border-blue-focus focus:outline-none"
      />
      <button
        type="button"
        onClick={() => submit(false)}
        disabled={saving}
        className="rounded border border-positive/40 bg-positive-tint px-2 py-1 font-mono text-[10px] uppercase tracking-[0.1em] text-positive transition hover:brightness-125 disabled:opacity-50"
      >
        {saving ? 'Saving' : 'Save'}
      </button>
      {currentTarget && (
        <button type="button" onClick={() => submit(true)} disabled={saving} className="font-mono text-[10px] text-ink-3 transition hover:text-negative-soft">
          Clear
        </button>
      )}
      <button type="button" onClick={() => setOpen(false)} disabled={saving} className="font-mono text-[10px] text-ink-dim transition hover:text-ink-3">
        Cancel
      </button>
      {error && <span role="alert" className="w-full font-mono text-[9px] text-negative-soft">{error}</span>}
    </div>
  );
}
