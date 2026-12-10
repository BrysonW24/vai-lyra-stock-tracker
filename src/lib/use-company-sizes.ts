'use client';

import { useEffect, useState } from 'react';
import type { CompanySize } from '@/lib/company-size';

/** Sizes for these symbols from the weekly reference list. Empty until it answers, and when the list is not switched on. */
export function useCompanySizes(symbols: readonly string[]): Map<string, CompanySize> {
  const [sizes, setSizes] = useState<Map<string, CompanySize>>(new Map());
  const key = [...new Set(symbols)].sort().join(',');
  useEffect(() => {
    if (!key) return;
    const controller = new AbortController();
    fetch(`/api/reference/stocks?symbols=${encodeURIComponent(key)}`, { signal: controller.signal })
      .then((res) => (res.ok ? res.json() : null))
      .then((body: { sizes?: Record<string, CompanySize> } | null) => {
        if (body?.sizes) setSizes(new Map(Object.entries(body.sizes)));
      })
      .catch(() => undefined);
    return () => controller.abort();
  }, [key]);
  return sizes;
}
