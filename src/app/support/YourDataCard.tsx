'use client';

import Link from 'next/link';
import { useEffect, useState, type ReactNode } from 'react';
import { ChevronRight, Trash2 } from 'lucide-react';
import { ICON, IconTile, ListCard, Notice } from '@/components/ScreenKit';
import { createSupabaseBrowserClient, isSupabaseConfigured } from '@/lib/supabase/client';
import { ARROW, ROW, SUPPORT_EMAIL } from './rows';

/**
 * Whether this browser holds a session. False until it is read, and on Solo, which has no accounts.
 * A failed read stays false, which keeps the email route on screen.
 */
function useSignedIn(): boolean {
  const [signedIn, setSignedIn] = useState(false);
  useEffect(() => {
    const client = isSupabaseConfigured() ? createSupabaseBrowserClient() : null;
    if (!client) return;
    let live = true;
    client.auth
      .getSession()
      .then(({ data }) => {
        if (live) setSignedIn(Boolean(data.session));
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, []);
  return signedIn;
}

/** Every word the old "Deleting your data" card said, in its order, with the address as the notice's link. */
const SIGNED_OUT_LINES = [
  'Signed in, you can delete it yourself in Account, Data and privacy.',
  'If you have an account, email us from your registered address and we will delete it and confirm when it is done.',
  'If you have not created an account, your data is saved on your device.',
  'Removing the app removes it.',
  'Some of it is sent to our server while you use the app, such as a ticker to price it.',
  'The privacy policy says what is sent and when.',
];

/**
 * The last card, with Delete your data switched by session as support-v3.html draws it (ruling 21 Dec).
 * Signed in, the row goes to Account, Data and privacy, where the delete is. Signed out, it says Sign in
 * first and goes to sign in, and the "Signed out?" notice under the card keeps every word of the
 * deletion meaning. The page is built signed out, so asking for deletion stays reachable without
 * signing in or any script: Apple reviews this page.
 *
 * Solo is built with no accounts, so there is nothing to sign in to: its row always goes to Data and
 * privacy, where its delete (the device wipe) is. The notice speaks of an account, so Solo has none.
 */
export function YourDataCard({ children }: { children: ReactNode }) {
  // Fixed when the page is built, so the HTML is already right before any script runs.
  const accounts = isSupabaseConfigured();
  const signedIn = useSignedIn();
  const deleteHere = !accounts || signedIn;
  return (
    <>
      <ListCard label="Your data and the legal pages">
        <li className="border-b border-line last:border-b-0">
          <Link href={deleteHere ? '/account/data' : '/auth/login'} className={`${ROW} transition hover:bg-panel`}>
            <IconTile icon={Trash2} row />
            <span className="min-w-0 flex-1 py-2">
              <span className="block">Delete your data</span>
              <span className="block text-xs font-normal leading-normal text-ink-3">{deleteHere ? 'Account, Data and privacy' : 'Sign in first'}</span>
            </span>
            <ChevronRight aria-hidden size={ICON.small} strokeWidth={ICON.stroke} className={ARROW} />
          </Link>
        </li>
        {children}
      </ListCard>
      {deleteHere ? null : (
        <Notice headline="Signed out?" lines={SIGNED_OUT_LINES} link={{ label: SUPPORT_EMAIL, href: `mailto:${SUPPORT_EMAIL}` }} />
      )}
    </>
  );
}
