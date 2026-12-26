'use client';

import { useCallback, useEffect, useState } from 'react';
import type { LimitRead } from '@/lib/fall-card';
import { FallLimitInput } from '@/lib/fall-limit';

const KEY = 'lyra.fall.limit';
/** Every card on the page that draws the limit: one saves it, and all of them draw the new one. */
const drawing = new Set<(limit: LimitRead) => void>();
const NOT_SAVED = ['That did not save.', 'Try again.'];

function onThisDevice(): LimitRead {
  try {
    const kept = window.localStorage.getItem(KEY);
    if (kept === null) return { state: 'none' };
    const read = FallLimitInput.safeParse({ limitPct: Number(kept) });
    return read.success ? { state: 'set', pct: read.data.limitPct } : { state: 'none' };
  } catch {
    return { state: 'nowhere' };
  }
}

async function ask(method: 'GET' | 'PUT' | 'DELETE', limitPct?: number): Promise<LimitRead> {
  try {
    const response = await fetch('/api/account/fall-limit', {
      method,
      ...(limitPct === undefined ? {} : { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ limitPct }) }),
    });
    const body = (await response.json()) as { ok?: boolean; unavailable?: boolean; limitPct?: number | null };
    if (body.unavailable) return { state: 'nowhere' };
    if (!response.ok || !body.ok) return { state: 'unread' };
    return typeof body.limitPct === 'number' ? { state: 'set', pct: body.limitPct } : { state: 'none' };
  } catch {
    return { state: 'unread' };
  }
}

/**
 * How deep a fall the reader said they would sit through. An account keeps it in Lyra's database; without one it stays
 * in this browser. Null while it is read. `save(null)` removes it. `save` answers with what went wrong, a sentence at a time, or null.
 */
export function useFallLimit(account: boolean): { limit: LimitRead | null; save: (pct: number | null) => Promise<string[] | null> } {
  const [limit, setLimit] = useState<LimitRead | null>(null);
  useEffect(() => {
    let live = true;
    Promise.resolve(account ? ask('GET') : onThisDevice()).then((read) => {
      if (live) setLimit(read);
    });
    drawing.add(setLimit);
    return () => {
      live = false;
      drawing.delete(setLimit);
    };
  }, [account]);
  const save = useCallback(async (pct: number | null) => {
    const wanted: LimitRead = pct === null ? { state: 'none' } : { state: 'set', pct };
    if (account) {
      const answer = await (pct === null ? ask('DELETE') : ask('PUT', pct));
      if (answer.state !== wanted.state) return NOT_SAVED;
    } else {
      try {
        if (pct === null) window.localStorage.removeItem(KEY);
        else window.localStorage.setItem(KEY, String(pct));
      } catch {
        return NOT_SAVED;
      }
    }
    for (const draw of drawing) draw(wanted);
    return null;
  }, [account]);
  return { limit, save };
}
