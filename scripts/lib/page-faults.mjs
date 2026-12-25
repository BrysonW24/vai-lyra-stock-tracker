/**
 * What makes a page opened after a deploy a failed page: the server said no, the page is one of Lyra's own error
 * screens, the framework's bare one, or nothing was drawn. The reason is a fixed word from this file, so a public log
 * never repeats what the site drew or logged.
 *
 * The titles are the ones the app draws (src/app/error.tsx, src/app/global-error.tsx, src/app/not-found.tsx and
 * src/lib/chunk-reload.ts). src/components/__tests__/deploy-page-faults.test.tsx holds them to the app's own, so a
 * title that is reworded there cannot quietly stop being looked for here.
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

/** A visitor with no account is sent here from a page that needs one. */
export const WELCOME = '/welcome';

/**
 * Null when the page that opened is one this reader should get, or why it is not. Look around must get the page it
 * asked for: if its cookie stopped working every page would be the welcome page, and each would look fine. A visitor
 * with no account gets the page itself or the welcome page, and nothing else.
 */
export function landingFault({ reader, asked, landed }) {
  if (landed === asked) return null;
  if (reader === 'Look around') return 'Look around was sent on to another page';
  return landed === WELCOME ? null : 'a visitor was sent on to a page that is not the welcome page';
}

/**
 * Null for a page that is fine, or why it is not. `status` is the answer for the page itself after any redirect,
 * `text` is what a reader can see on it, `main` is the words of its main part where it has one (the menu and the
 * bars around it are words too, and a page stuck on loading still has those), and `logged` is what the page wrote
 * to its console.
 */
export function pageFault({ status, text, main = null, logged = [] }) {
  if (typeof status !== 'number') return 'the page gave no answer';
  if (status >= 400) return `the page answered ${status}`;
  const drawn = ERROR_SCREENS.find((screen) => text.includes(screen.words));
  if (drawn) return drawn.reason;
  if (logged.some((line) => line.includes(BOUNDARY_LOG))) return 'the page drew its error boundary, then went on';
  if ((main ?? text).trim().length < 40) return 'the page drew nothing to read';
  return null;
}
