'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { accountSave } from '@/lib/account-save';
import { changeDeviceNotNow, changeNotNow, deviceNotNow, normaliseNotNow, type NotNowChange } from '@/lib/not-now';

export interface NotNow {
  /** Null until the list has been read, so a row put away yesterday does not flash up first. */
  putAway: ReadonlySet<string> | null;
  /** The last "Not now" could not be kept, and its row is back. */
  notKept: boolean;
  notNow: (key: string) => void;
  /** Forget the keys whose fact is no longer true. Call it only when every fact was read in full. */
  settle: (trueNow: readonly string[]) => void;
  /** Show every row that was put away. */
  showAgain: () => void;
}

/** False for a refusal, for nowhere to keep it and for no connection alike: nothing was kept. */
async function keepInAccount(change: NotNowChange): Promise<boolean> {
  try {
    const response = await accountSave('/api/preferences', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ notNow: change }) });
    return response.ok && ((await response.json()) as { ok?: boolean }).ok === true;
  } catch {
    return false;
  }
}

/** What the reader put away: in the account when signed in, on this device for everyone else. */
export function useNotNow(account: boolean): NotNow {
  const [kept, setKept] = useState<string[] | null>(null);
  const [notKept, setNotKept] = useState(false);
  // Saves go one at a time: each one reads the profile and writes it back, so two at once would lose one.
  const queue = useRef<Promise<unknown>>(Promise.resolve());

  useEffect(() => {
    setNotKept(false);
    if (!account) {
      setKept(deviceNotNow());
      return;
    }
    let live = true;
    setKept(null);
    fetch('/api/preferences', { cache: 'no-store' })
      .then((response) => (response.ok ? response.json() : null))
      .catch(() => null)
      // A list that could not be read hides nothing: a row shown twice is better than one missed.
      .then((body: { profile?: { notNow?: unknown } } | null) => live && setKept(normaliseNotNow(body?.profile?.notNow)));
    return () => {
      live = false;
    };
  }, [account]);

  const change = useCallback(
    (what: NotNowChange) => {
      setKept((now) => changeNotNow(now, what));
      const saved = account ? queue.current.then(() => keepInAccount(what)) : Promise.resolve(changeDeviceNotNow(what));
      queue.current = saved;
      return saved;
    },
    [account],
  );

  const notNow = useCallback(
    (key: string) => {
      setNotKept(false);
      void change({ add: key }).then((ok) => {
        if (ok) return;
        setKept((now) => changeNotNow(now, { drop: [key] }));
        setNotKept(true);
      });
    },
    [change],
  );

  const settle = useCallback(
    (trueNow: readonly string[]) => {
      const gone = (kept ?? []).filter((key) => !trueNow.includes(key));
      // Not kept this time is no loss: the same keys are found gone on the next visit.
      if (gone.length) void change({ drop: gone });
    },
    [change, kept],
  );

  const showAgain = useCallback(() => {
    if (kept?.length) void change({ drop: kept });
  }, [change, kept]);

  return { putAway: kept && new Set(kept), notKept, notNow, settle, showAgain };
}
