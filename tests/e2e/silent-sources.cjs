/**
 * Loaded into one copy of the app (playwright.config.ts) before it starts: the public sources below take a
 * request and never answer it, the way USAspending and the ABS did on the walk of 25 Dec 2026. A request ends
 * only when the app gives up on it. The app itself is not told, so what it shows is what a reader would see.
 */
const SILENT = new Set(['api.usaspending.gov', 'data.api.abs.gov.au', 'www.rba.gov.au']);
const realFetch = globalThis.fetch;

globalThis.fetch = (input, init) => {
  const url = new URL(typeof input === 'string' ? input : (input.url ?? String(input)));
  if (!SILENT.has(url.hostname)) return realFetch(input, init);
  const signal = init?.signal ?? input.signal;
  return new Promise((_resolve, reject) => {
    signal?.addEventListener('abort', () => reject(signal.reason), { once: true });
  });
};
