'use client';

import type { MarketContextSnapshot } from '@/lib/market-context';
import { formatNumber } from '@/lib/format';
import { HomeTape, type TapeEntry } from '@/components/HomeTape';
import { readLine, useReaderZone } from '@/components/useReadClock';

export interface MarketContextStripProps {
  data: MarketContextSnapshot;
}

function figure(key: string, name: string, value: number | null | undefined, move: number | null | undefined, href: string, day?: string): TapeEntry | null {
  if (typeof value !== 'number' || !Number.isFinite(value)) return null;
  return { kind: 'figure', figure: { key, name, value: formatNumber(value, 0), move, href, day } };
}

/**
 * The Markets tape on Home, as revision 3 draws it: the S&P 500, the Nasdaq 100, the Dow, the
 * ASX 200 and gold, each with its move since the previous close. Every figure opens its source.
 * The VIX, the 10-year yield, oil and bitcoin are on World markets in Updates, which the tape's
 * name opens. A snapshot taken before the Nasdaq 100 was read shows the Composite, named "Nasdaq".
 * Each figure gives its own trading day: Sydney, New York and gold futures are often on different ones.
 * A line under it says where the figures came from and when. With nothing to show, the tape is left out.
 */
export function MarketContextStrip({ data }: MarketContextStripProps) {
  const zone = useReaderZone();
  const nasdaq =
    typeof data.ndxPrice === 'number'
      ? figure('ndx', 'Nasdaq 100', data.ndxPrice, data.ndxChangePct, 'https://finance.yahoo.com/quote/%5ENDX/', data.days?.ndx)
      : figure('ixic', 'Nasdaq', data.nasdaqPrice, data.nasdaqChangePct, 'https://finance.yahoo.com/quote/%5EIXIC/', data.days?.nasdaq);
  const entries = [
    figure('spx', 'S&P 500', data.sp500Price, data.sp500ChangePct, 'https://finance.yahoo.com/quote/%5EGSPC/', data.days?.sp500),
    nasdaq,
    figure('dji', 'Dow', data.dowPrice, data.dowChangePct, 'https://finance.yahoo.com/quote/%5EDJI/', data.days?.dow),
    figure('axjo', 'ASX 200', data.axjoPrice, data.axjoChangePct, 'https://finance.yahoo.com/quote/%5EAXJO/', data.days?.axjo),
    figure('gold', 'Gold', data.goldPrice, data.goldChangePct, 'https://finance.yahoo.com/quote/GC%3DF/', data.days?.gold),
  ].filter((entry): entry is TapeEntry => entry !== null);

  if (data.source === 'unavailable' || entries.length === 0) return null;
  return <HomeTape name="Markets" href="/updates" entries={entries} sample={data.source === 'sample'} read={data.source === 'live' ? readLine('Yahoo Finance', data.capturedAt, zone) : null} />;
}
