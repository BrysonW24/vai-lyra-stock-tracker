import { useId } from 'react';

/** The kit's primary action, kept focusable so a reader can hear why Save is waiting. */
export function HoldingSubmit({ label, wait, busy }: { label: string; wait?: string; busy: boolean }) {
  const reason = useId();
  return (
    <div className="min-w-0 space-y-2">
      {wait && <p id={reason} className="text-xs leading-relaxed text-ink-3">{wait}</p>}
      <button
        type="submit"
        disabled={busy}
        aria-disabled={busy || !!wait}
        aria-describedby={wait ? reason : undefined}
        className="min-h-11 w-full rounded-control bg-[image:var(--lyra-brand-gradient)] px-4 py-1.5 text-body font-semibold text-[color:var(--lyra-on-brand)] hover:brightness-105 aria-disabled:cursor-not-allowed aria-disabled:opacity-60"
      >
        {busy ? 'Saving…' : label}
      </button>
    </div>
  );
}
