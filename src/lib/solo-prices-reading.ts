'use client';

/**
 * Whether Solo is still reading prices for the reader's own book. A holding has no price until that
 * read ends, and a screen must not print "$0.00" or "not priced" for it in the meantime: those read
 * as answers. `useSoloQuotes` marks the start and end of each read; a screen asks here.
 */
import { useSyncExternalStore } from 'react';

let reading = 0;
const listeners = new Set<() => void>();

function changed(by: number) {
  reading = Math.max(0, reading + by);
  listeners.forEach((listener) => listener());
}

/** Marks one read as started; call the returned function once when it ends. */
export function beginPriceRead(): () => void {
  let open = true;
  changed(1);
  return () => {
    if (!open) return;
    open = false;
    changed(-1);
  };
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useSoloPricesReading(): boolean {
  return useSyncExternalStore(subscribe, () => reading > 0, () => false);
}
