'use client';

import { useEffect, useState } from 'react';
import { loadOnboardingSummary, ONBOARDING_SUMMARY_CHANGED_EVENT } from '@/lib/onboarding-summary';
import { oneNameLimit, type OneNameLimit } from '@/lib/size-limit';

/**
 * The one-name limit on a screen that serves an account and a device. An account's own limit is read by the
 * server and handed in. `onDevice` (Solo, or a visitor looking around) reads the setup answer kept in this
 * browser, after mount: the server cannot see it.
 */
export function useOneNameLimit(saved: number | null | undefined, onDevice: boolean): OneNameLimit {
  const [device, setDevice] = useState<number | undefined>();
  useEffect(() => {
    if (!onDevice) return;
    const read = () => setDevice(loadOnboardingSummary()?.capital?.maxPositionSizePct);
    read();
    window.addEventListener(ONBOARDING_SUMMARY_CHANGED_EVENT, read);
    return () => window.removeEventListener(ONBOARDING_SUMMARY_CHANGED_EVENT, read);
  }, [onDevice]);
  return oneNameLimit(onDevice ? (saved ?? device) : saved);
}
