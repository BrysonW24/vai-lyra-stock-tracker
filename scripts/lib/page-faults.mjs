/**
 * What makes a page opened after a deploy a failed page: the server said no, the page is one of Lyra's own error
 * screens, the framework's bare one, or nothing was drawn. The reason is a fixed word from this file, so a public log
 * never repeats what the site drew or logged.
 *
 * The titles are the ones the app draws (src/app/error.tsx, src/app/global-error.tsx, src/app/not-found.tsx and
 * src/lib/chunk-reload.ts). scripts/lib/__tests__/page-faults.test.mjs holds them to the app's own, so a title that
 * is reworded there cannot quietly stop being looked for here.
 */
export const ERROR_SCREENS = [
  { words: 'This page hit a problem', reason: 'the page drew its error boundary' },
  { words: 'Lyra could not start', reason: 'the whole app drew its error screen' },
  { words: 'Lyra could not load part of this page', reason: 'the page could not load its own files' },
  { words: 'That page does not exist', reason: 'the page was not found' },
  { words: 'Application error', reason: "the page drew the framework's bare error screen" },
  { words: 'Internal Server Error', reason: "the page drew the server's bare error screen" },
];

/** What the route error boundary logs when it is drawn, even if it then reloads the page (src/app/error.tsx). */
export const BOUNDARY_LOG = '[lyra] route error boundary';

/**
 * Null for a page that is fine, or why it is not. `status` is the answer for the page itself after any redirect,
 * `text` is what a reader can see on it, and `logged` is what the page wrote to its console.
 */
export function pageFault({ status, text, logged = [] }) {
  if (typeof status !== 'number') return 'the page gave no answer';
  if (status >= 400) return `the page answered ${status}`;
  const drawn = ERROR_SCREENS.find((screen) => text.includes(screen.words));
  if (drawn) return drawn.reason;
  if (logged.some((line) => line.includes(BOUNDARY_LOG))) return 'the page drew its error boundary, then went on';
  if (text.trim().length < 40) return 'the page drew nothing to read';
  return null;
}
