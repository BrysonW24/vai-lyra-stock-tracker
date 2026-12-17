'use client';

import { useEffect, useState } from 'react';
import type { CompanySize, UsdRates } from '@/lib/company-size';

/**
 * Each symbol's size band (and its market value in US$ millions) from the weekly reference list, via the
 * `tiers` half of `/api/reference/stocks?symbols=`. Empty until it answers; a name the list does not know
 * is simply absent, never guessed.
 */
export function useCompanyTiers(symbols: readonly string[]): { tiers: Map<string, CompanySize>; usdPer: UsdRates } {
  const [tiers, setTiers] = useState<Map<string, CompanySize>>(new Map());
  const [usdPer, setUsdPer] = useState<UsdRates>({});
  const key = [...new Set(symbols.map((symbol) => symbol.toUpperCase()))].sort().slice(0, 40).join(',');
  useEffect(() => {
    if (!key) return undefined;
    const controller = new AbortController();
    fetch(`/api/reference/stocks?symbols=${encodeURIComponent(key)}`, { signal: controller.signal })
      .then((res) => (res.ok ? res.json() : null))
      .then((body: { tiers?: Record<string, CompanySize>; usdPer?: UsdRates } | null) => {
        if (body?.tiers) setTiers(new Map(Object.entries(body.tiers)));
        if (body?.usdPer) setUsdPer(body.usdPer);
      })
      .catch(() => undefined);
    return () => controller.abort();
  }, [key]);
  return { tiers, usdPer };
}
