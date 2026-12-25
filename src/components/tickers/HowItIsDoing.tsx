import { ChartOutline } from '@/components/ScreenKitCharts';
import { HowItIsDoingCard } from './HowItIsDoingCard';
import { pinsOn } from './numbered-dots';
import { dotsFor, readDoing } from './read-doing';
import { readNewRows } from './read-new';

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
 * Nothing is stored. The numbered dots are the rows under What is new that have a day on the line. A stock with under a month of closes has nothing to draw, so the card is left out; a read that
 * did not come back says so, because that is missing and not empty.
 */
export async function HowItIsDoing({ symbol }: { symbol: string }) {
  const [doing, items] = await Promise.all([readDoing(symbol), readNewRows(symbol).catch(() => [])]);
  if (!doing) {
    return (
      <section aria-label="How it is doing" data-testid="ticker-doing-unread" className={CARD}>
        {TITLE}
        <p className="text-sub text-ink-2">Its daily closes could not be read just now, so the chart is missing, not empty.</p>
      </section>
    );
  }
  const { views, indexName, own } = doing;
  if (views.length === 0) return null;
  const { dots } = dotsFor(symbol, doing, items);
  return <HowItIsDoingCard symbol={symbol} indexName={indexName} views={views} pins={views.map((view) => pinsOn(view, dots, own.dates))} />;
}
