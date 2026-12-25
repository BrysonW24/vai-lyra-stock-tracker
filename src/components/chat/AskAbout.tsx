'use client';

import { AskRow } from '@/components/ScreenKit';
import { openLauncher, type CardAsk } from '@/lib/launcher-events';

/**
 * "Ask about this", the last row of a card (ask-next-steps-v3.html, A1 to A4). The words come from
 * `card-questions.ts`, and a card with none has no row. The question can name a stock the reader holds, so it goes
 * to Ask in a window event and never in a web address.
 */
export function AskAbout({ ask }: { ask: CardAsk | null }) {
  return ask ? <AskRow question={ask.question} onAsk={(question) => openLauncher('chat', { ...ask, question })} /> : null;
}

/** The same row for a card whose own padding or list it would sit inside: it reaches both edges and draws one line. */
export function AskAboutAtFoot({ ask, padded = false }: { ask: CardAsk | null; padded?: boolean }) {
  return ask ? <div className={`[&>ul>li]:px-[16px] ${padded ? '-mx-[16px] -mb-[16px]' : ''}`}><AskAbout ask={ask} /></div> : null;
}
