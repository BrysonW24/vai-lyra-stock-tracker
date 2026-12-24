'use client';

import Link from 'next/link';
import type { ReactNode } from 'react';
import { paperBotOfferHref, sendPaperBotOffer, type PaperBotOffer } from '@/lib/trading/paper-bot-link';

/**
 * A link that opens the Paper Bot's draft on a company. It fills the draft and nothing more. A name the reader
 * holds or watches stays off the address (src/lib/trading/paper-bot-link.ts).
 */
export function PaperBotOfferLink({ symbol, quantity, fromReadersBook, className, children }: PaperBotOffer & { className?: string; children: ReactNode }) {
  const offer = { symbol, quantity, fromReadersBook };
  return (
    <Link href={paperBotOfferHref(offer)} onClick={() => sendPaperBotOffer(offer)} className={className}>
      {children}
    </Link>
  );
}
