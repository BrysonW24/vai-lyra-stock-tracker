import { useCallback, useEffect, useRef, useState } from 'react';
import { loadLocalHoldings } from '@/lib/local-portfolio';
import { loadLocalWatchlist } from '@/lib/local-watchlist';
import { createSupabaseBrowserClient, isSupabaseConfigured } from '@/lib/supabase/client';

/**
 * The tickers this reader holds or watches, for the feedback box to take out of a public post before it is
 * shown. `read` is false when the account's lists could not be read: the box then says so and posts nothing.
 * `signedOut` is why, when this page was opened for an account whose sign-in is no longer there.
 */
export type Own = { tickers: string[]; read: boolean; signedOut?: true };

/**
 * This page has seen a sign-in. One that ends elsewhere, or can no longer be renewed, is deleted without a word
 * (by the browser's client, or by the server on any request), and then looks just like a guest's. It is not one:
 * there is a list, and it was not read. A full page load starts again.
 */
let hadAccount = false;

/** The reader signed out here, on purpose: from now on they are a guest. */
export function forgetAccount(): void {
  hadAccount = false;
}

async function signIn(): Promise<'in' | 'guest' | 'ended' | 'unread'> {
  const client = isSupabaseConfigured() ? createSupabaseBrowserClient() : null;
  if (!client) return 'guest';
  const { data: { session }, error } = await client.auth.getSession();
  if (session || error) hadAccount = true;
  if (session) return 'in';
  return error ? 'unread' : hadAccount ? 'ended' : 'guest';
}

/** Asked when a page with a feedback box opens, so a sign-in that ends before the first post is still known. */
export function rememberAccount(): void {
  signIn().catch(() => {
    /* a read before a post asks again, and says so if it cannot */
  });
}

/** What this device holds for a reader with no account (Solo), which no server knows. */
function onDevice(): string[] {
  return [...loadLocalHoldings(), ...loadLocalWatchlist()].map((row) => row.symbol);
}

/** Never throws: a button waits on this, so a failure is an answer that says the lists were not read. */
export async function readOwn(): Promise<Own> {
  let local: string[] = [];
  try {
    local = onDevice();
    // Signed in only: Solo and a guest have no account lists, so the device's are all there is and nothing is asked.
    const who = await signIn();
    if (who === 'guest') return { tickers: local, read: true };
    if (who === 'ended') return { tickers: local, read: false, signedOut: true };
    if (who === 'unread') return { tickers: local, read: false };
    const res = await fetch('/api/feedback/own', { cache: 'no-store', signal: AbortSignal.timeout(5_000) });
    // The server found no sign-in: signed out on another device, which this browser learns only later.
    if (res.status === 401) return { tickers: local, read: false, signedOut: true };
    const data = (await res.json()) as { ok?: unknown; own?: unknown };
    if (data.ok === true && Array.isArray(data.own)) {
      return { tickers: [...local, ...data.own.filter((symbol): symbol is string => typeof symbol === 'string')], read: true };
    }
  } catch {
    /* said below */
  }
  return { tickers: local, read: false };
}

/**
 * The reader's own tickers, read each time `when` turns true (the sheet opens, the card is drawn). `own` is
 * null until the first read lands. `read` is that same read, for a button to wait on: one request, however
 * many ask. A read that failed is not kept, so the next press asks again.
 */
export function useOwn(when: boolean): { own: Own | null; read: () => Promise<Own> } {
  const [own, setOwn] = useState<Own | null>(null);
  const asked = useRef<Promise<Own> | null>(null);
  const read = useCallback(() => {
    if (asked.current) return asked.current;
    // An older read that lands after the sheet was opened again is not drawn over the newer one.
    const mine: Promise<Own> = readOwn().then((answer) => {
      if (asked.current === mine) {
        setOwn(answer);
        if (!answer.read) asked.current = null;
      }
      return answer;
    });
    asked.current = mine;
    return mine;
  }, []);
  useEffect(rememberAccount, []);
  useEffect(() => {
    if (!when) return;
    asked.current = null;
    void read();
  }, [when, read]);
  return { own, read };
}
