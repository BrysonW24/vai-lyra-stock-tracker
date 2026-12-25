'use client';

import { useEffect } from 'react';
import { HOME_WIDE_QUERY, homeWideCookie } from '@/lib/home-width';

/**
 * Notes whether the screen is laptop width, on every page with the app's frame, so the next Home is drawn in the
 * right number of columns from its first paint (home-width.ts). Draws nothing. Kept right while the window is resized.
 */
export function HomeWidthNote() {
  useEffect(() => {
    const screen = window.matchMedia?.(HOME_WIDE_QUERY);
    if (!screen) return;
    const note = () => {
      document.cookie = homeWideCookie(screen.matches);
    };
    note();
    screen.addEventListener?.('change', note);
    return () => screen.removeEventListener?.('change', note);
  }, []);
  return null;
}
