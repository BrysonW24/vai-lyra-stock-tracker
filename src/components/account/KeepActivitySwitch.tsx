'use client';

import { useCallback, useEffect, useState } from 'react';
import { Sentences } from '@/components/Sentences';
import { Action, ListCard } from '@/components/ScreenKit';
import { SwitchRow } from '@/components/ScreenKitForms';
import { SKELETON } from '@/components/phone/Figure';
import { LOCAL_RECENT_KEY, clearLocalRecent, localRecentOn, setLocalRecentOn } from '@/lib/recent-tickers';
import { isSupabaseConfigured } from '@/lib/supabase/client';

/** Said when the switch goes off: what stops, and what is still there. */
const OFF = ['New keeping has stopped.', 'What is already kept stays until you delete it.'];

/** Whether this browser still holds what was kept. A browser whose storage will not open counts as still holding it: nothing is known. */
function stillKept(): boolean {
  try {
    return window.localStorage.getItem(LOCAL_RECENT_KEY) !== null;
  } catch {
    return true;
  }
}

const json = (method: string, body: unknown) => ({ method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

/**
 * Data and privacy's Suggestions card, as account-data-v3.html draws it: one switch in the card, and the
 * delete as a quiet button under it. With an account they act on the account; on Solo, on what this
 * browser keeps. Switching off stops new keeping at once and leaves what is there until it is deleted,
 * which two lines in the card say for as long as it is off; the delete asks for a second tap.
 */
export function KeepActivitySwitch({ onUnsaved }: { /** Told when a change did not save, and again when it did: the page says so at its top. */ onUnsaved?: (unsaved: boolean) => void }) {
  const solo = !isSupabaseConfigured();
  /** Null until it has been read. */
  const [on, setOn] = useState<boolean | null | 'unreadable'>(null);
  /** What the reader chose that did not save, for Try again. */
  const [unsaved, setUnsaved] = useState<boolean | null>(null);
  const [confirming, setConfirming] = useState(false);
  /** One sentence to an item, so each gets its own line. */
  const [note, setNote] = useState<string[]>([]);

  const read = useCallback(() => {
    if (solo) {
      setOn(localRecentOn());
      return;
    }
    let live = true;
    setOn(null);
    fetch('/api/account/capture')
      .then((response) => response.json())
      .then((body: { ok?: boolean; on?: boolean }) => {
        if (live && body.ok) setOn(Boolean(body.on));
        else if (live) setOn('unreadable');
      })
      .catch(() => live && setOn('unreadable'));
    return () => {
      live = false;
    };
  }, [solo]);
  useEffect(() => read(), [read]);

  async function choose(next: boolean) {
    setNote([]);
    if (solo) {
      setLocalRecentOn(next);
      // Read back, so the switch never shows a choice this browser did not keep.
      const kept = localRecentOn() === next;
      if (kept) setOn(next);
      setUnsaved(kept ? null : next);
      onUnsaved?.(!kept);
      return;
    }
    const response = await fetch('/api/account/capture', json('POST', { on: next })).catch(() => null);
    if (response?.ok) {
      setOn(next);
      setUnsaved(null);
      onUnsaved?.(false);
    } else {
      setUnsaved(next);
      onUnsaved?.(true);
    }
  }

  async function erase() {
    setConfirming(false);
    if (solo) {
      clearLocalRecent();
      setNote(stillKept() ? ['That did not delete.', 'Try again.'] : ['Deleted.']);
      return;
    }
    const response = await fetch('/api/account/knows', json('DELETE', { item: 'noticed' })).catch(() => null);
    setNote(response?.ok ? ['Deleted.'] : ['That did not delete.', 'Try again.']);
  }

  const name = solo ? 'Keep the tickers I open and search' : 'Keep what I open, search and ask';
  return (
    <>
      <ListCard title="Suggestions">
        {on === null ? (
          // Never a switch drawn off before it is known.
          <li aria-busy="true" aria-label="Loading this setting" className="flex min-h-[52px] items-center py-1.5">
            <span aria-hidden className={`block h-[36px] w-full ${SKELETON}`} />
          </li>
        ) : on === 'unreadable' ? (
          <SwitchRow name={name} second="This setting could not be read just now." action={{ label: 'Try again', onClick: () => void read() }} />
        ) : (
          <SwitchRow
            name={name}
            second={solo ? 'Kept in this browser, to make suggestions.' : 'Kept in Lyra, to make suggestions.'}
            checked={on}
            onChange={(next) => void choose(next)}
          />
        )}
        {on === false ? (
          <li role="status" className="pb-[12px] text-xs text-ink-3">
            <Sentences plain headline={OFF[0]} lines={OFF.slice(1)} />
          </li>
        ) : null}
      </ListCard>
      {/* account-data-v3.html: the delete is its own quiet button under the card, and still asks twice. */}
      <Action quiet wide onClick={() => (confirming ? void erase() : setConfirming(true))}>
        {confirming ? 'Tap again to delete it' : 'Delete what was kept'}
      </Action>
      {unsaved !== null ? (
        <Action quiet wide onClick={() => void choose(unsaved)}>
          Try again
        </Action>
      ) : null}
      {note.length ? (
        <p role="status" className="px-1 text-xs text-ink-2">
          <Sentences plain headline={note[0]} lines={note.slice(1)} />
        </p>
      ) : null}
    </>
  );
}
