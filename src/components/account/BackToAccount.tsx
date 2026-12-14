'use client';

import { ChevronLeft } from 'lucide-react';
import { usePathname } from 'next/navigation';
import { Action, ICON } from '@/components/ScreenKit';

/** The way back to the Account list, on every screen under it and not on the list itself. */
export function BackToAccount() {
  if (usePathname() === '/account') return null;
  return (
    <Action quiet href="/account" className="px-3">
      <ChevronLeft aria-hidden size={ICON.small} strokeWidth={ICON.stroke} />
      Account
    </Action>
  );
}
