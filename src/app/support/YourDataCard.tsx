'use client';

import Link from 'next/link';
import { useEffect, useState, type ReactNode } from 'react';
import { ChevronRight } from 'lucide-react';
import { ICON, ListCard, Notice } from '@/components/ScreenKit';
import { createSupabaseBrowserClient, isSupabaseConfigured } from '@/lib/supabase/client';
import { ARROW, ROW, SUPPORT_EMAIL } from './rows';

/**
 * Whether this browser holds a session. False until it is read, and in demo mode, which has no accounts.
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
 * The last card, with Delete your data switched by session as support.html draws it (ruling 21 Dec).
 * Signed in, the row goes to Account, Data and privacy, where the delete is. Signed out, it says Sign in
 * first and goes to sign in, and the "Signed out?" notice under the card keeps every word of the
 * deletion meaning. The page is built signed out, so asking for deletion stays reachable without
 * signing in or any script: Apple reviews this page.
 */
export function YourDataCard({ children }: { children: ReactNode }) {
  const signedIn = useSignedIn();
  return (
    <>
      <ListCard label="Your data and the legal pages">
        <li className="border-b border-line last:border-b-0">
          <Link href={signedIn ? '/account/data' : '/auth/login'} className={`${ROW} transition hover:bg-panel`}>
            <span className="min-w-0 py-2">
              <span className="block">Delete your data</span>
              <span className="block text-xs font-normal leading-normal text-ink-3">{signedIn ? 'Account, Data and privacy' : 'Sign in first'}</span>
            </span>
            <ChevronRight aria-hidden size={ICON.small} strokeWidth={ICON.stroke} className={ARROW} />
          </Link>
        </li>
        {children}
      </ListCard>
      {signedIn ? null : (
        <Notice headline="Signed out?" lines={SIGNED_OUT_LINES} link={{ label: SUPPORT_EMAIL, href: `mailto:${SUPPORT_EMAIL}` }} />
      )}
    </>
  );
}
