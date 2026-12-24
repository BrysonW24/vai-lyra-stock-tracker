'use client';

import type { MouseEvent, ReactNode } from 'react';
import { handOver, type HandOver } from '@/lib/hand-over';

/**
 * Around a kit link: following it hands the symbol to the page it opens. A tap and the Enter key both arrive as a
 * click. A click that opens another tab hands nothing over, since this tab's page is not the one that opens.
 */
export function HandsOver({ to, symbol, children }: { to: HandOver; symbol: string; children: ReactNode }) {
  const pass = (event: MouseEvent) => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    handOver(to, symbol);
  };
  return <span className="contents" onClickCapture={pass}>{children}</span>;
}
