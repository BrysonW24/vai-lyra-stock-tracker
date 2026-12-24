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

/** As long as the read of the lists gets: renewing a sign-in can wait on the network, and has no limit of its own. */
const SIGN_IN_MS = 5_000;

/** Whether there is a sign-in, and whose: null for a guest, and left out when it could not be told or has ended. */
type SignIn = { state: 'in' | 'guest' | 'ended' | 'unread'; who?: string | null };

async function signIn(): Promise<SignIn> {
  const client = isSupabaseConfigured() ? createSupabaseBrowserClient() : null;
  if (!client) return { state: 'guest', who: null };
  // An answer that comes after the limit still counts as having seen a sign-in.
  const asking = client.auth.getSession().then((answer) => {
    if (answer.data.session || answer.error) hadAccount = true;
    return answer;
  });
  let timer: ReturnType<typeof setTimeout> | undefined;
  const limit = new Promise<null>((resolve) => {
    timer = setTimeout(() => resolve(null), SIGN_IN_MS);
  });
  const answer = await Promise.race([asking, limit]).finally(() => clearTimeout(timer));
  if (!answer) return { state: 'unread' };
  const { data: { session }, error } = answer;
  if (session) return { state: 'in', who: session.user?.id ?? '' };
  if (error) return { state: 'unread' };
  return hadAccount ? { state: 'ended' } : { state: 'guest', who: null };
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
  return (await readFor()).own;
}

/** The same read, with whose sign-in it was made under. */
async function readFor(): Promise<{ own: Own; who?: string | null }> {
  let local: string[] = [];
  let who: string | null | undefined;
  try {
    local = onDevice();
    // Signed in only: Solo and a guest have no account lists, so the device's are all there is and nothing is asked.
    const at = await signIn();
    who = at.who;
    if (at.state === 'guest') return { own: { tickers: local, read: true }, who };
    if (at.state === 'ended') return { own: { tickers: local, read: false, signedOut: true }, who };
    if (at.state === 'unread') return { own: { tickers: local, read: false } };
    const res = await fetch('/api/feedback/own', { cache: 'no-store', signal: AbortSignal.timeout(5_000) });
    // The server found no sign-in: signed out on another device, which this browser learns only later.
    if (res.status === 401) return { own: { tickers: local, read: false, signedOut: true }, who };
    const data = (await res.json()) as { ok?: unknown; own?: unknown };
    if (data.ok === true && Array.isArray(data.own)) {
      return { own: { tickers: [...local, ...data.own.filter((symbol): symbol is string => typeof symbol === 'string')], read: true }, who };
    }
  } catch {
    /* said below */
  }
  return { own: { tickers: local, read: false }, who };
}

/**
 * The reader's own tickers, read each time `when` turns true (the sheet opens, the card is drawn). `own` is
 * null until the first read lands. `read` is that same read, for a button to wait on: one request, however
 * many ask, even when the button is pressed before this page has started one. A read that failed is not kept, so
 * the next press asks again. A read that belongs to an earlier sign-in is not used.
 */
export function useOwn(when: boolean): { own: Own | null; read: () => Promise<Own> } {
  const [own, setOwn] = useState<Own | null>(null);
  const asked = useRef<ReturnType<typeof readFor> | null>(null);
  const ask = useCallback(() => {
    if (asked.current) return asked.current;
    // An older read that lands after the sheet was opened again is not drawn over the newer one.
    const mine: ReturnType<typeof readFor> = readFor().then((answer) => {
      if (asked.current === mine) {
        setOwn(answer.own);
        if (!answer.own.read) asked.current = null;
      }
      return answer;
    });
    asked.current = mine;
    return mine;
  }, []);
  const read = useCallback(async (): Promise<Own> => {
    const mine = ask();
    const { own: answer, who } = await mine;
    if (!answer.read) return answer;
    // The lists belong to the sign-in they were read for.
    const now = await signIn().catch((): SignIn => ({ state: 'unread' }));
    if (now.who !== undefined && now.who === who) return answer;
    const unread: Own = { tickers: answer.tickers, read: false, ...(now.state === 'ended' ? { signedOut: true as const } : {}) };
    if (asked.current === mine) {
      asked.current = null;
      setOwn(unread);
    }
    return unread;
  }, [ask]);
  useEffect(rememberAccount, []);
  useEffect(() => {
    if (!when) return;
    void ask();
    // Dropped when the box closes, not when it opens, so a read that a quick press has already started is kept.
    return () => {
      asked.current = null;
    };
  }, [when, ask]);
  return { own, read };
}
