'use client';

import { usePathname } from 'next/navigation';
import { useEffect } from 'react';
import { forgetOwner, isClosing, openedForAnother, ownerHasLeft, signedOutElsewhere } from '@/lib/device-owner';
import { fillFromAccount } from '@/lib/own-from-account';

/**
 * Loads the page again when it is no longer the page of whoever is here: another account has signed in since it was
 * opened, Sign out was pressed in another tab, or the browser brings it back whole (Back) after its owner signed out. After Sign out the welcome page is
 * where a visitor starts. Draws nothing.
 */
export function PageOwnerGuard() {
  const pathname = usePathname();
  useEffect(() => {
    if (pathname === '/welcome' && isClosing()) forgetOwner();
  }, [pathname]);
  useEffect(() => {
    void fillFromAccount(); // Settles whose page this is as it opens.
    const loadAgain = () => {
      document.documentElement.style.visibility = 'hidden';
      window.location.reload();
    };
    const back = (event: PageTransitionEvent) => {
      if (event.persisted && (openedForAnother() || ownerHasLeft())) loadAgain();
    };
    const seen = () => {
      if (document.visibilityState === 'visible' && (openedForAnother() || signedOutElsewhere())) loadAgain();
    };
    window.addEventListener('pageshow', back);
    window.addEventListener('focus', seen);
    document.addEventListener('visibilitychange', seen);
    return () => {
      window.removeEventListener('pageshow', back);
      window.removeEventListener('focus', seen);
      document.removeEventListener('visibilitychange', seen);
    };
  }, []);
  return null;
}
