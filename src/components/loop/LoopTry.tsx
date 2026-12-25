'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { createPortal } from 'react-dom';
import { PretendTradeSheet } from '@/components/practice/PretendTradeSheet';
import { Action } from '@/components/ScreenKit';

/**
 * The one main button on the Test an idea page: "Try it with pretend money". The first of the two taps opens the
 * pretend trade sheet main already has, and the second buys with pretend money. No real order is placed anywhere.
 * When the sheet closes the page is read again, so a trade just made moves down to Trying now. The idea is the one
 * the evening message offers, so the trade keeps 'message' as where it came from. No name goes in an address.
 */
export function LoopTry({ symbol }: { symbol: string }) {
  const [open, setOpen] = useState(false);
  const router = useRouter();
  const close = () => {
    setOpen(false);
    router.refresh();
  };
  return (
    <>
      <Action wide onClick={() => setOpen(true)}>
        Try it with pretend money
      </Action>
      {/* Drawn at the page root: a frosted card would otherwise hold the fixed sheet inside itself. */}
      {open ? createPortal(<PretendTradeSheet symbol={symbol} cameFrom="message" onClose={close} />, document.body) : null}
    </>
  );
}
