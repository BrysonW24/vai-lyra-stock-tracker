'use client';

import { useEffect, useState } from 'react';
import { Sentences } from '@/components/Sentences';
import { clearLocalRecent, localRecentOn, setLocalRecentOn } from '@/lib/recent-tickers';
import { isSupabaseConfigured } from '@/lib/supabase/client';
import { TAP } from '@/lib/tap';

const json = (method: string, body: unknown) => ({ method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

/**
 * One switch and one delete button. With an account they act on the account; on Solo, on what this
 * browser keeps. Switching off stops new keeping at once and leaves what is there until it is deleted.
 */
export function KeepActivitySwitch() {
  const solo = !isSupabaseConfigured();
  /** Null until it has been read, or when it cannot be. */
  const [on, setOn] = useState<boolean | null>(null);
  const [confirming, setConfirming] = useState(false);
  /** One sentence to an item, so each gets its own line. */
  const [note, setNote] = useState<string[]>([]);

  useEffect(() => {
    if (solo) {
      setOn(localRecentOn());
      return;
    }
    let live = true;
    fetch('/api/account/capture')
      .then((response) => response.json())
      .then((body: { ok?: boolean; on?: boolean }) => {
        if (live && body.ok) setOn(Boolean(body.on));
        else if (live) setNote(['This setting could not be read just now.']);
      })
      .catch(() => live && setNote(['This setting could not be read just now.']));
    return () => {
      live = false;
    };
  }, [solo]);

  async function choose(next: boolean) {
    setNote([]);
    if (solo) {
      setLocalRecentOn(next);
      setOn(next);
      return;
    }
    const response = await fetch('/api/account/capture', json('POST', { on: next })).catch(() => null);
    if (response?.ok) setOn(next);
    else setNote(['That did not save.', 'Try again.']);
  }

  async function erase() {
    setConfirming(false);
    if (solo) {
      clearLocalRecent();
      setNote(['Deleted.']);
      return;
    }
    const response = await fetch('/api/account/knows', json('DELETE', { item: 'noticed' })).catch(() => null);
    setNote(response?.ok ? ['Deleted.'] : ['That did not delete.', 'Try again.']);
  }

  return (
    <div className="space-y-2 rounded-cell border border-line-strong bg-panel p-3">
      <label className={`flex items-center gap-2 text-sm font-semibold text-ink ${TAP}`}>
        <input type="checkbox" checked={on === true} disabled={on === null} onChange={(event) => void choose(event.target.checked)} />
        {solo ? 'Keep the tickers I open and search' : 'Keep what I open, search and ask'}
      </label>
      <p className="text-xs leading-relaxed text-ink-2">
        <Sentences
          plain
          headline={solo ? 'Kept in this browser, to make suggestions.' : 'Kept in Lyra, to make suggestions.'}
          lines={['Switching it off stops new keeping at once.', 'What is already kept stays until you delete it.']}
        />
      </p>
      <button
        type="button"
        onClick={() => (confirming ? void erase() : setConfirming(true))}
        className="inline-flex min-h-11 items-center rounded-cell border border-negative/40 bg-negative/10 px-3 py-2 text-xs font-medium text-negative"
      >
        {confirming ? 'Tap again to delete it' : 'Delete what was kept'}
      </button>
      {note.length ? (
        <p role="status" className="text-xs text-ink-2">
          <Sentences plain headline={note[0]} lines={note.slice(1)} />
        </p>
      ) : null}
    </div>
  );
}
