'use client';

import { useEffect, useState } from 'react';
import { fxFromAudUsd, type FxRates } from '@/lib/portfolio-totals';

/** "2026-12-10" as "10 Dec", the day shown beside every converted figure. */
export function dayWords(session: string): string {
  return new Date(`${session}T00:00:00Z`).toLocaleDateString('en-AU', { day: 'numeric', month: 'short', timeZone: 'UTC' });
}

/** The day's rates from the portfolio frame route; null until it answers, or if it has no usable rate. */
export function useBookRate(enabled = true): FxRates | null {
  const [fx, setFx] = useState<FxRates | null>(null);
  useEffect(() => {
    if (!enabled) return undefined;
    let live = true;
    fetch('/api/portfolio/frame')
      .then(async (res) => (await res.json()) as { audPerUsd?: number | null; rateSession?: string | null })
      .then((body) => {
        if (live && typeof body.audPerUsd === 'number' && body.audPerUsd > 0 && body.rateSession) setFx(fxFromAudUsd(1 / body.audPerUsd, dayWords(body.rateSession)));
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [enabled]);
  return fx;
}
