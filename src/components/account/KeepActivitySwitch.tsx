'use client';

import { useEffect, useState } from 'react';
import { Sentences } from '@/components/Sentences';
import { Action, ListCard } from '@/components/ScreenKit';
import { SwitchRow } from '@/components/ScreenKitForms';
import { clearLocalRecent, localRecentOn, setLocalRecentOn } from '@/lib/recent-tickers';
import { isSupabaseConfigured } from '@/lib/supabase/client';

/** Said when the switch goes off: what stops, and what is still there. */
const OFF = ['New keeping has stopped.', 'What is already kept stays until you delete it.'];

const json = (method: string, body: unknown) => ({ method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

/**
 * Data and privacy's Suggestions card, as account-data.html draws it: one switch in the card, and the
 * delete as a quiet button under it. With an account they act on the account; on Solo, on what this
 * browser keeps. Switching off stops new keeping at once and leaves what is there until it is deleted,
 * which the note says when it is switched off; the delete asks for a second tap.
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
      setNote(next ? [] : OFF);
      return;
    }
    const response = await fetch('/api/account/capture', json('POST', { on: next })).catch(() => null);
    if (response?.ok) {
      setOn(next);
      setNote(next ? [] : OFF);
    } else setNote(['That did not save.', 'Try again.']);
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
    <>
      <ListCard title="Suggestions">
        <SwitchRow
          name={name}
          second={solo ? 'Kept in this browser, to make suggestions.' : 'Kept in Lyra, to make suggestions.'}
          checked={on === true}
          onChange={(next) => void choose(next)}
          disabled={on === null}
        />
      </ListCard>
      {/* account-data.html: the delete is its own quiet button under the card, and still asks twice. */}
      <Action quiet wide onClick={() => (confirming ? void erase() : setConfirming(true))}>
        {confirming ? 'Tap again to delete it' : 'Delete what was kept'}
      </Action>
      {note.length ? (
        <p role="status" className="px-1 text-xs text-ink-2">
          <Sentences plain headline={note[0]} lines={note.slice(1)} />
        </p>
      ) : null}
    </>
  );
}
