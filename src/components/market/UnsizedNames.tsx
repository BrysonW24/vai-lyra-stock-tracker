import { ListCard, TickerRow } from '@/components/ScreenKit';
import { OpeningRow } from '@/components/ScreenKitForms';
import { formatListingPrice } from '@/lib/format';
import type { UnsizedName } from '@/lib/market/heat-map';
import { priceFrom } from '@/lib/market/heat-words';

/** The names a map has no size for, each with why. Behind one row, so the count on the card can be looked into. */
export function UnsizedNames({ names }: { names: UnsizedName[] }) {
  if (names.length === 0) return null;
  return (
    <ListCard label="Not sized">
      <OpeningRow name={`${names.length} not sized`} second="No company value" chevron="right">
        <ul>
          {names.map(({ symbol, company, price, priceDay, why }) => (
            <TickerRow key={symbol} symbol={symbol} company={company} value={formatListingPrice(price, symbol)} sub={priceFrom(priceDay)} href={`/tickers/${symbol}`} prefetch={false} below={<p className="text-xs text-ink-3">{why}</p>} />
          ))}
        </ul>
      </OpeningRow>
    </ListCard>
  );
}
