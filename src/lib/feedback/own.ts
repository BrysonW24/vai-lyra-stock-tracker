import { useEffect, useState } from 'react';
import { loadLocalHoldings } from '@/lib/local-portfolio';
import { loadLocalWatchlist } from '@/lib/local-watchlist';
import { createSupabaseBrowserClient, isSupabaseConfigured } from '@/lib/supabase/client';

/**
 * The tickers this reader holds or watches, for the feedback box to take out of a public post before it is
 * shown. `read` is false when the account's lists could not be read: the box then says it could not check.
 */
export type Own = { tickers: string[]; read: boolean };

/** What this device holds for a reader with no account (Solo), which no server knows. */
function onDevice(): string[] {
  return [...loadLocalHoldings(), ...loadLocalWatchlist()].map((row) => row.symbol);
}

export async function readOwn(): Promise<Own> {
  const local = onDevice();
  try {
    // Signed in only: Solo and a guest have no account lists, so the device's are all there is and nothing is asked.
    const client = isSupabaseConfigured() ? createSupabaseBrowserClient() : null;
    const session = client ? (await client.auth.getSession()).data.session : null;
    if (!session) return { tickers: local, read: true };
    const res = await fetch('/api/feedback/own', { cache: 'no-store', signal: AbortSignal.timeout(5_000) });
    const data = (await res.json()) as { ok?: unknown; own?: unknown };
    if (data.ok === true && Array.isArray(data.own)) {
      return { tickers: [...local, ...data.own.filter((symbol): symbol is string => typeof symbol === 'string')], read: true };
    }
  } catch {
    /* said below */
  }
  return { tickers: local, read: false };
}

/** The reader's own tickers while `when` holds. Null until they are read. */
export function useOwn(when: boolean): Own | null {
  const [own, setOwn] = useState<Own | null>(null);
  useEffect(() => {
    if (!when) return;
    let live = true;
    void readOwn().then((answer) => {
      if (live) setOwn(answer);
    });
    return () => {
      live = false;
    };
  }, [when]);
  return own;
}
