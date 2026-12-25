'use client';

import type { MarketContextSnapshot } from '@/lib/market-context';
import { formatNumber } from '@/lib/format';
import { dayInWords } from '@/lib/local-day';
import { readClock } from '@/lib/ticker-screen';
import { HomeTape, type TapeEntry } from '@/components/HomeTape';
import { readLine, useReaderZone } from '@/components/useReadClock';

export interface MarketContextStripProps {
  data: MarketContextSnapshot;
}

type Market = keyof NonNullable<MarketContextSnapshot['movingAt']>;

/**
 * When a figure is from: "Wed 23 Dec close" once its session has finished, "at 1:05am" while it is still
 * trading. A snapshot from before the times were kept gives the day alone, since it cannot say which it is.
 */
function whenOf(data: MarketContextSnapshot, market: Market, zone: string): string | undefined {
  const day = data.days?.[market];
  const moving = readClock(data.movingAt?.[market], zone);
  if (moving) return `at ${moving}`;
  if (!day) return undefined;
  return data.movingAt ? `${dayInWords(day)} close` : dayInWords(day);
}

/**
 * The Markets tape on Home, as revision 3 draws it: the S&P 500, the Nasdaq 100, the Dow, the
 * ASX 200 and gold, each with its move since the previous close. Every figure opens its source.
 * The VIX, the 10-year yield, oil and bitcoin are on World markets in Updates, which the tape's
 * name opens. A snapshot taken before the Nasdaq 100 was read shows the Composite, named "Nasdaq".
 * Each figure says when it is from: Sydney, New York and gold futures are often on different days, and gold
 * is usually still trading, so its price here is not the last close the Commodities page shows.
 * A line under it says where the figures came from and when. With nothing to show, the tape is left out.
 */
export function MarketContextStrip({ data }: MarketContextStripProps) {
  const zone = useReaderZone();
  const figure = (market: Market, key: string, name: string, value: number | null | undefined, move: number | null | undefined, href: string): TapeEntry | null => {
    if (typeof value !== 'number' || !Number.isFinite(value)) return null;
    return { kind: 'figure', figure: { key, name, value: formatNumber(value, 0), move, href, when: whenOf(data, market, zone) } };
  };
  const nasdaq =
    typeof data.ndxPrice === 'number'
      ? figure('ndx', 'ndx', 'Nasdaq 100', data.ndxPrice, data.ndxChangePct, 'https://finance.yahoo.com/quote/%5ENDX/')
      : figure('nasdaq', 'ixic', 'Nasdaq', data.nasdaqPrice, data.nasdaqChangePct, 'https://finance.yahoo.com/quote/%5EIXIC/');
  const entries = [
    figure('sp500', 'spx', 'S&P 500', data.sp500Price, data.sp500ChangePct, 'https://finance.yahoo.com/quote/%5EGSPC/'),
    nasdaq,
    figure('dow', 'dji', 'Dow', data.dowPrice, data.dowChangePct, 'https://finance.yahoo.com/quote/%5EDJI/'),
    figure('axjo', 'axjo', 'ASX 200', data.axjoPrice, data.axjoChangePct, 'https://finance.yahoo.com/quote/%5EAXJO/'),
    figure('gold', 'gold', 'Gold', data.goldPrice, data.goldChangePct, 'https://finance.yahoo.com/quote/GC%3DF/'),
  ].filter((entry): entry is TapeEntry => entry !== null);

  if (data.source === 'unavailable' || entries.length === 0) return null;
  return <HomeTape name="Markets" href="/updates" entries={entries} sample={data.source === 'sample'} read={data.source === 'live' ? readLine('Yahoo Finance', data.capturedAt, zone) : null} />;
}
