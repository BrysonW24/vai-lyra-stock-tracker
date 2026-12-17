'use client';

import { useEffect, useState } from 'react';
import { Sentences } from '@/components/Sentences';
import { ListCard } from '@/components/ScreenKit';
import { Toggle } from '@/components/Toggle';
import { ActRow } from '@/components/account/ActRow';
import { clearLocalRecent, localRecentOn, setLocalRecentOn } from '@/lib/recent-tickers';
import { isSupabaseConfigured } from '@/lib/supabase/client';

const json = (method: string, body: unknown) => ({ method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

/**
 * One switch and one delete row, in the Suggestions card of Data and privacy. With an account they act
 * on the account; on Solo, on what this browser keeps. Switching off stops new keeping at once and
 * leaves what is there until it is deleted; the delete asks for a second tap.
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

  const name = solo ? 'Keep the tickers I open and search' : 'Keep what I open, search and ask';
  return (
    <ListCard title="Suggestions">
      {/* The kit's switch row, with two muted lines where SwitchRow keeps one. */}
      <li className="flex min-h-[52px] items-center gap-[12px] border-b border-line py-1.5">
        <span className="min-w-0 flex-1">
          <span className="block text-body font-medium text-ink">{name}</span>
          <span className="block text-xs text-ink-3">{solo ? 'Kept in this browser, to make suggestions.' : 'Kept in Lyra, to make suggestions.'}</span>
          <span className="block text-xs text-ink-3">Switching it off stops new keeping at once.</span>
        </span>
        <Toggle checked={on === true} onChange={(next) => void choose(next)} label={name} disabled={on === null} largeTarget onClassName="bg-blue" offClassName="bg-line-strong" />
      </li>
      <ActRow
        name={confirming ? 'Tap again to delete it' : 'Delete what was kept'}
        second="What is already kept stays until you delete it."
        onClick={() => (confirming ? void erase() : setConfirming(true))}
        after={
          note.length ? (
            <p role="status" className="pb-2 text-xs text-ink-2">
              <Sentences plain headline={note[0]} lines={note.slice(1)} />
            </p>
          ) : null
        }
      />
    </ListCard>
  );
}
