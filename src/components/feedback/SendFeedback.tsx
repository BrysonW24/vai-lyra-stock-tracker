'use client';

import { useState } from 'react';
import { MessageSquareText } from 'lucide-react';
import { FeedbackWidget } from '@/components/FeedbackWidget';
import { Action, ICON } from '@/components/ScreenKit';

/** "Send feedback", with its own sheet, so it works on a page with no app shell (Support) too. */
export function SendFeedback({ wide, quiet }: { wide?: boolean; quiet?: boolean }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Action wide={wide} quiet={quiet} onClick={() => setOpen(true)}>
        <MessageSquareText aria-hidden size={ICON.small} strokeWidth={ICON.stroke} /> Send feedback
      </Action>
      <FeedbackWidget open={open} onClose={() => setOpen(false)} />
    </>
  );
}
