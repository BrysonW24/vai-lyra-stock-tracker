'use client';

import { useEffect, useState } from 'react';
import { GitHubMark } from '@/components/GitHubMark';
import { IconTile, TextAction } from '@/components/ScreenKit';
import { FlowSteps, OfferCard } from '@/components/ScreenKitCards';
import { useTourOpen } from '@/components/useTourOpen';
import { FEEDBACK_IN_FOUR } from '@/components/feedback/steps';
import { FEEDBACK_POSTED_EVENT, feedbackCardDone, putFeedbackCardAway } from '@/lib/feedback/device';
import { howItWorks } from '@/lib/how-it-works-links';
import { openLauncher } from '@/lib/launcher-events';

/**
 * Home's beta card (feedback.html, 4), under "Finish setting up". The tour shows once per device, so readers
 * who joined before its last card see this instead. It stays until they close it or send something.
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
    <OfferCard
      icon={<IconTile icon={GitHubMark} row />}
      title="Lyra is in beta: what should change?"
      line="Ask for a feature or a change, or report a bug."
      preview={<FlowSteps short label="How feedback works" steps={FEEDBACK_IN_FOUR} />}
      quiet
      action={{ label: 'Send feedback', onClick: () => openLauncher('feedback') }}
      under={<TextAction label="How it works" href={howItWorks('feedback')} />}
      onDismiss={() => {
        putFeedbackCardAway();
        setDue(false);
      }}
    />
  );
}
