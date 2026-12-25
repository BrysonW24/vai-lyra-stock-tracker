'use client';

import type { MouseEvent, ReactNode } from 'react';
import { handOver, handOverPlan, type HandOver, type PlanFigures } from '@/lib/hand-over';

type Handed = { to: HandOver; symbol: string } | { to: 'plan'; figures: PlanFigures };

/**
 * Around a kit link: following it hands the symbol, or the plan's figures, to the page it opens. A tap and the Enter key both arrive as a
 * click. A click that opens another tab hands nothing over, since this tab's page is not the one that opens.
 *
 * It has no box of its own. In a row or list that spaces or rules off its children, give it one with `className`,
 * or that line or gap goes missing.
 */
export function HandsOver({ className = 'contents', children, ...handed }: Handed & { className?: string; children: ReactNode }) {
  const pass = (event: MouseEvent) => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    if (handed.to === 'plan') handOverPlan(handed.figures);
    else handOver(handed.to, handed.symbol);
  };
  return <span className={className} onClickCapture={pass}>{children}</span>;
}
