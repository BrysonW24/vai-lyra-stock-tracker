'use client';

import { useState } from 'react';
import { MessageSquareText } from 'lucide-react';
import { FeedbackWidget } from '@/components/FeedbackWidget';
import { Action, ICON } from '@/components/ScreenKit';

/**
 * "Send feedback", with its own sheet, so it works on a page with no app shell (Support) too. With `onOpen` it
 * is the button alone and the page keeps the one sheet: Your feedback redraws around the button when a post
 * lands, and a sheet that lived beside it would close with "Posted" unread.
 */
export function SendFeedback({ wide, quiet, onOpen }: { wide?: boolean; quiet?: boolean; onOpen?: () => void }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Action wide={wide} quiet={quiet} onClick={onOpen ?? (() => setOpen(true))}>
        <MessageSquareText aria-hidden size={ICON.small} strokeWidth={ICON.stroke} /> Send feedback
      </Action>
      {onOpen ? null : <FeedbackWidget open={open} onClose={() => setOpen(false)} />}
    </>
  );
}
