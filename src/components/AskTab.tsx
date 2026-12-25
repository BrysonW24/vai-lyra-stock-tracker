'use client';

import Link from 'next/link';
import { Sparkles } from 'lucide-react';
import { useSyncExternalStore } from 'react';
import { ASK_PATH, rememberPage } from '@/components/chat/ask-from';
import { answerReady, onKeptChat } from '@/components/chat/kept-chat';
import { openLauncher } from '@/lib/launcher-events';

const BRAND = 'bg-[image:var(--lyra-brand-gradient)] text-[color:var(--lyra-on-brand)]';

/**
 * Ask, the one item of each bar in Lyra's own colours (ask-way-in-v3.html, A). On a phone it opens the Ask page. On a
 * laptop (`menu` and `rail`) the page being read stays in view and Ask opens as the panel beside it. A dot says an
 * answer came after the reader left the Ask page, and then every bar opens that page, where the answer is. `look` and
 * `word` are the bar's own classes for an item and its label.
 */
export function AskTab({ place, pathname, pageFigures = false, look = '', word }: {
  place: 'bar' | 'menu' | 'rail';
  pathname: string;
  pageFigures?: boolean;
  look?: string;
  word?: string;
}) {
  const ready = useSyncExternalStore(onKeptChat, answerReady, () => false);
  const current = pathname === ASK_PATH;
  const beside = place !== 'bar' && !current && !ready;
  const icon = <Sparkles aria-hidden size={18} strokeWidth={1.75} />;
  const dot = ready ? <span aria-hidden data-answer-ready className="absolute -right-[4px] -top-[4px] h-[14px] w-[14px] rounded-full border-2 border-panel bg-blue-info" /> : null;
  const className = place === 'menu'
    ? `relative inline-flex min-h-11 shrink-0 items-center gap-[6px] rounded-control px-[14px] text-sub font-semibold ${BRAND}`
    : `${look} ${current ? 'font-semibold text-blue-info' : 'text-ink-3'}`;
  const inside = place === 'menu' ? (
    <>
      {icon}
      <span>Ask</span>
      {dot}
    </>
  ) : (
    <>
      {/* Taller than the other icons, so it takes back the room above and below and the bar keeps its height. */}
      <span className={`relative grid h-[34px] w-[34px] shrink-0 place-items-center rounded-control ${place === 'bar' ? '-mb-[2px] -mt-[14px]' : ''} ${BRAND}`}>
        {icon}
        {dot}
      </span>
      <span {...(place === 'bar' ? { 'data-bar-label': 'Ask' } : { 'data-rail-label': '' })} className={word}>Ask</span>
    </>
  );
  if (beside) {
    return (
      <button type="button" data-count="ask-open" aria-label="Ask Lyra" aria-haspopup="dialog" onClick={() => openLauncher('chat')} className={className}>
        {inside}
      </button>
    );
  }
  return (
    <Link
      href={ASK_PATH}
      data-count="ask-open"
      aria-label={ready ? 'Ask Lyra, answer ready' : 'Ask Lyra'}
      aria-current={current ? 'page' : undefined}
      onClick={() => rememberPage(pathname, pageFigures)}
      className={className}
    >
      {inside}
    </Link>
  );
}
