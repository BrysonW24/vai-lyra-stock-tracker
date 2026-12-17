import Link from 'next/link';

interface OutcomeHistoryPanelProps {
  signalType: string;
  signalStatus: string;
}

/**
 * Past-similar-setups panel. Lyra does measure how past signals turned out (the labelled outcomes
 * behind /track-record), so this panel points there instead of claiming there is no backtest.
 * It shows no figures of its own: the per-status win rates and returns live on one page, so the
 * ticker page and the Track Record can never quote different numbers.
 */
export function OutcomeHistoryPanel({ signalType, signalStatus }: OutcomeHistoryPanelProps) {
  void signalType;
  const label = signalStatus.replaceAll('_', ' ');

  return (
    <section className="terminal-panel rounded-panel p-4">
      <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-ink-3">Past similar setups</p>
      <p className="mt-2 text-sm leading-5 text-ink-2">
        How past &quot;{label}&quot; signals actually turned out - win rate and median and average return after 1, 5, 20 and 60 days - is measured from real labelled outcomes.
      </p>
      <Link href="/track-record" className="mt-1 inline-flex min-h-[44px] items-center text-sm font-semibold text-accent underline underline-offset-2">
        See the measured results
      </Link>
      <p className="mt-3 text-[10px] text-ink-dim">Research data only. Past performance is not future results.</p>
    </section>
  );
}
