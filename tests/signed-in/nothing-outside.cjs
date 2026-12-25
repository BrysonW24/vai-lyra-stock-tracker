/**
 * Loaded into the copy of the app the chart pictures are taken from (playwright.signed-in.config.ts): a request to any
 * other machine fails at once, as it does with no connection. So the charts draw the made-up rows, the same every run.
 *
 * Nor does it share saved answers. Next keeps every price it is given in .next/cache/fetch-cache, and all the copies run
 * from that one folder, so the ordinary copy's real prices were read back here and sized the map: on a phone AVGO
 * joined "2 smaller". Here each saved answer is missing and none is written. This copy still keeps its own in memory.
 *
 * One question is answered: whether a made-up name has split its shares. None has. With no answer Portfolio sizes nothing.
 */
const realFetch = globalThis.fetch;
const HERE = new Set(['127.0.0.1', 'localhost']);
const asksForSplits = ({ hostname, searchParams }) => hostname === 'query1.finance.yahoo.com' && searchParams.get('interval') === '1mo' && Boolean(searchParams.get('events')?.includes('splits'));
const NO_SPLITS = { chart: { result: [{ meta: { currency: 'USD', exchangeTimezoneName: 'America/New_York' }, events: {} }] } };

globalThis.fetch = (input, init) => {
  const url = new URL(typeof input === 'string' ? input : (input.url ?? String(input)));
  if (asksForSplits(url)) return Promise.resolve(Response.json(NO_SPLITS));
  return HERE.has(url.hostname) ? realFetch(input, init) : Promise.reject(new TypeError(`fetch failed: ${url.hostname} is outside this machine`));
};

const files = require('node:fs').promises;
const isSavedAnswer = (file) => /[\\/]cache[\\/]fetch-cache[\\/]/.test(String(file));
const { readFile, writeFile } = files;
files.readFile = (file, ...rest) => (isSavedAnswer(file) ? Promise.reject(Object.assign(new Error(`ENOENT: ${file} is another copy's`), { code: 'ENOENT' })) : readFile.call(files, file, ...rest));
files.writeFile = (file, ...rest) => (isSavedAnswer(file) ? Promise.resolve() : writeFile.call(files, file, ...rest));
