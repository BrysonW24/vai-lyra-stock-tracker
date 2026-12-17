/** A run's start, with a named zone and locale: the server and the reader's browser must print the same text. */
export const runTime = (iso: string) =>
  `${new Date(iso).toLocaleString('en-AU', { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit', timeZone: 'Australia/Sydney' })} Sydney`;
