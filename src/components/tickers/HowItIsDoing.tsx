import { ChartOutline } from '@/components/ScreenKitCharts';
import { readDailyCloses } from '@/lib/market/daily-closes';
import { HowItIsDoingCard } from './HowItIsDoingCard';
import { doingViews, indexFor } from './how-it-is-doing';

const CARD = 'terminal-panel grid gap-[8px] rounded-panel p-[16px]';
const TITLE = <h2 className="text-body font-[650] text-ink">How it is doing</h2>;

/** What the card's place shows while the closes are read. */
export function HowItIsDoingLoading() {
  return (
    <section aria-label="How it is doing" aria-busy="true" data-testid="ticker-doing-loading" className={CARD}>
      {TITLE}
      <p className="text-small text-ink-3">Reading its daily closes.</p>
      <ChartOutline />
    </section>
  );
}

/**
 * One stock's past year against its market's index, read from the public daily closes when the page is opened.
 * Nothing is stored. The five-year read is asked for because a one-year read starts a day after the day a year is
 * measured from. A stock with under a month of closes has nothing to draw, so the card is left out; a read that
 * did not come back says so, because that is missing and not empty.
 */
export async function HowItIsDoing({ symbol }: { symbol: string }) {
  const index = indexFor(symbol);
  const [own, market] = await Promise.all([
    readDailyCloses(symbol, '5y').catch(() => null),
    index ? readDailyCloses(index.symbol, '5y').catch(() => null) : null,
  ]);
  if (!own) {
    return (
      <section aria-label="How it is doing" data-testid="ticker-doing-unread" className={CARD}>
        {TITLE}
        <p className="text-sub text-ink-2">Its daily closes could not be read just now, so the chart is missing, not empty.</p>
      </section>
    );
  }
  const views = doingViews(symbol, own, index?.name ?? '', market);
  if (views.length === 0) return null;
  return <HowItIsDoingCard symbol={symbol} indexName={index?.name ?? ''} views={views} />;
}
