'use client';

import { useEffect, useState } from 'react';
import type { BookRate } from '@/lib/portfolio-totals';

/** The day's USD/AUD rate (and its trading day) from the portfolio frame route; null until it answers or if it cannot be read. */
export function useBookRate(enabled = true): BookRate | null {
  const [rate, setRate] = useState<BookRate | null>(null);
  useEffect(() => {
    if (!enabled) return undefined;
    let live = true;
    fetch('/api/portfolio/frame')
      .then(async (res) => (await res.json()) as { audPerUsd?: number | null; rateSession?: string | null })
      .then((body) => {
        if (live && typeof body.audPerUsd === 'number' && body.audPerUsd > 0 && body.rateSession) setRate({ audPerUsd: body.audPerUsd, session: body.rateSession });
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [enabled]);
  return rate;
}
