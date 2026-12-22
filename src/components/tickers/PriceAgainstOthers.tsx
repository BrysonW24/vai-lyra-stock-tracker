import { Sentences } from '@/components/Sentences';
import { priceLines } from '@/lib/price-context';
import { getPriceContext } from '@/lib/price-context-live';

/** What the price asks of the business, beside the other scanned names. Nothing at all when it cannot be compared. */
export async function PriceAgainstOthers({ symbol }: { symbol: string }) {
  const context = await getPriceContext(symbol);
  if (!context) return null;
  const [headline, ...lines] = priceLines(context);
  return (
    <section aria-label="Price against other names" className="mt-3 text-sub text-ink-2" data-testid="price-against-others">
      <Sentences headline={headline} lines={lines} headlineClassName="text-ink" />
    </section>
  );
}
