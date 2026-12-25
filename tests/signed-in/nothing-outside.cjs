/**
 * Loaded into the copy of the app the chart pictures are taken from (playwright.signed-in.config.ts): a request to any
 * other machine fails at once, as it does with no connection. So the charts draw the made-up rows, the same every run.
 */
const realFetch = globalThis.fetch;
const HERE = new Set(['127.0.0.1', 'localhost']);

globalThis.fetch = (input, init) => {
  const url = new URL(typeof input === 'string' ? input : (input.url ?? String(input)));
  return HERE.has(url.hostname) ? realFetch(input, init) : Promise.reject(new TypeError(`fetch failed: ${url.hostname} is outside this machine`));
};
