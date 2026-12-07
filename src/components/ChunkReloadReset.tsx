'use client';

import { useEffect } from 'react';
import { clearAfterGoodLoad, SETTLED_MS } from '@/lib/chunk-reload';

/** Clears the reload marker once this page has proved itself, so a later deploy can reload it again. */
export function ChunkReloadReset() {
  useEffect(() => {
    const timer = window.setTimeout(() => clearAfterGoodLoad(), SETTLED_MS);
    return () => window.clearTimeout(timer);
  }, []);
  return null;
}
