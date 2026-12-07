import { CloudOff, Inbox } from 'lucide-react';

/**
 * The honest stand-in when a live read failed. It exists so a failure is never drawn as an empty
 * book ("you hold nothing") or filled with sample rows.
 */
export function DataUnavailable({ what = 'your data' }: { what?: string }) {
  return (
    <section role="alert" className="terminal-panel mx-auto max-w-xl rounded-panel p-5 text-center">
      <CloudOff size={22} className="mx-auto text-negative" />
      <h2 className="mt-2 text-sm font-semibold text-ink">Data unavailable</h2>
      <p className="mt-1.5 text-xs leading-relaxed text-ink-3">
        Lyra could not load {what} just now. Nothing has been lost or changed, and nothing here is a
        sample. Reload in a minute.
      </p>
    </section>
  );
}

/** A live feed with no rows: not an error, and not a reason to show examples. */
export function NothingSyncedYet({ what }: { what: string }) {
  return (
    <section className="terminal-panel mx-auto max-w-xl rounded-panel p-5 text-center">
      <Inbox size={22} className="mx-auto text-ink-3" />
      <h2 className="mt-2 text-sm font-semibold text-ink">No {what} yet</h2>
      <p className="mt-1.5 text-xs leading-relaxed text-ink-3">
        Nothing has synced for this page. It fills in after a nightly sync brings real rows - no examples are shown in
        the meantime.
      </p>
    </section>
  );
}

/** Pages that are only meaningful with the live scan or the user's own rows behind them. */
const DATA_ROUTES = [
  '/portfolio', '/watchlist', '/radar', '/wire', '/plan', '/trades', '/tickers', '/twin', '/charts',
  '/comparison', '/simulation', '/strategy-lab', '/small-caps', '/paper-bot', '/saved',
];

export function needsLiveData(pathname: string): boolean {
  return pathname === '/' || DATA_ROUTES.some((route) => pathname === route || pathname.startsWith(`${route}/`));
}
