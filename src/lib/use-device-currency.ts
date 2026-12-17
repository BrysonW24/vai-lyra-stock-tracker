'use client';

import { useEffect, useState } from 'react';
import { soloCurrency } from '@/lib/solo-currency';

/** The currency this device's reader chose, from "Your money" or the profile (see solo-currency). Read after mount: the server cannot see it. */
export function useDeviceCurrency(solo: boolean): string | undefined {
  const [currency, setCurrency] = useState<string>();
  useEffect(() => {
    if (solo) setCurrency(soloCurrency() ?? undefined);
  }, [solo]);
  return currency;
}
