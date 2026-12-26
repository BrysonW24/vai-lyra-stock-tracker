'use client';

import { useEffect, useMemo, useState } from 'react';
import type { CompanySize } from '@/lib/company-size';
import type { CapTier } from '@/lib/preferences/profile';

/**
 * The size tier of each symbol, read from the reference list once there are sizes to order by.
 * With no sizes chosen nothing is fetched; a symbol the list does not know has no size. The answer's `tiers` are read,
 * never its `sizes`: those are in each company's own currency, and only the tiers have been turned into US dollars.
 */
export function useCompanySizes(symbols: readonly string[], enabled: boolean): (symbol: string) => CapTier | null {
  const [tiers, setTiers] = useState<Record<string, CompanySize>>({});
  const key = [...new Set(symbols.map((symbol) => symbol.toUpperCase()))].sort().slice(0, 40).join(',');
  useEffect(() => {
    if (!enabled || !key) return undefined;
    const controller = new AbortController();
    fetch(`/api/reference/stocks?symbols=${encodeURIComponent(key)}`, { signal: controller.signal })
      .then((res) => (res.ok ? res.json() : null))
      .then((body: { tiers?: Record<string, CompanySize> } | null) => {
        if (body?.tiers) setTiers(body.tiers);
      })
      .catch(() => undefined);
    return () => controller.abort();
  }, [key, enabled]);
  return useMemo(() => (symbol: string) => tiers[symbol.toUpperCase()]?.tier ?? null, [tiers]);
}
