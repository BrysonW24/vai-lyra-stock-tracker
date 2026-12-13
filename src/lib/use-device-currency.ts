'use client';

import { useEffect, useState } from 'react';
import { loadOnboardingSummary } from '@/lib/onboarding-summary';

/** The currency this device's reader said their cash is in. Read after mount: the server cannot see it. */
export function useDeviceCurrency(solo: boolean): string | undefined {
  const [currency, setCurrency] = useState<string>();
  useEffect(() => {
    if (solo) setCurrency(loadOnboardingSummary()?.capital?.baseCurrency?.toUpperCase());
  }, [solo]);
  return currency;
}
