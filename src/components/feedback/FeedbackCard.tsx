'use client';

import { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { ICON } from '@/components/ScreenKit';
import { useTourOpen } from '@/components/useTourOpen';
import { FEEDBACK_POSTED_EVENT, feedbackCardDone, putFeedbackCardAway } from '@/lib/feedback/device';
import { openLauncher } from '@/lib/launcher-events';

const TITLE = 'Lyra is in beta: tell us what should change';

/**
 * Home's beta row, the last thing on the page (founder, 24 Dec: the first thing a reader sees is their
 * own money, not a card about feedback). One slim row that opens the same feedback sheet. The tour shows
 * once per device, so readers who joined before its last card see this instead. It stays until they
 * close it or send something. How feedback works, with its four steps, is one tap on: in the sheet's
 * own flow, on How it works and on Support.
 */
export function FeedbackCard() {
  const tourOpen = useTourOpen();
  // Hidden until this device has been read, so a card already put away never flashes.
  const [due, setDue] = useState(false);

  useEffect(() => {
    setDue(!feedbackCardDone());
    const posted = () => setDue(false);
    window.addEventListener(FEEDBACK_POSTED_EVENT, posted);
    return () => window.removeEventListener(FEEDBACK_POSTED_EVENT, posted);
  }, []);

  if (!due || tourOpen) return null;
  return (
    <section aria-label={TITLE} data-beta-row className="terminal-panel flex min-h-11 items-center gap-[12px] rounded-card px-[16px]">
      {/* The kit's text action in look, but free to wrap: at 375 these words are wider than the row. */}
      <button type="button" onClick={() => openLauncher('feedback')} className="min-h-11 min-w-0 flex-1 py-[8px] text-left text-sub font-medium text-blue-info hover:underline">
        {TITLE}
      </button>
      <button
        type="button"
        onClick={() => {
          putFeedbackCardAway();
          setDue(false);
        }}
        aria-label={`Close: ${TITLE}`}
        className="-mr-[12px] grid h-11 w-11 shrink-0 place-items-center rounded-control text-ink-2 transition hover:text-ink"
      >
        <X aria-hidden size={ICON.small} strokeWidth={ICON.stroke} />
      </button>
    </section>
  );
}
