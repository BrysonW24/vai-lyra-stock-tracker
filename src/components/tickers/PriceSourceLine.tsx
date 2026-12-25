'use client';

import { SourceLine } from '@/components/ScreenKit';
import { readLine, useReaderZone } from '@/components/useReadClock';

/**
 * The ticker page's source line, as ticker-v3.html ends the page: "Prices: Yahoo Finance, read 9:41pm · Filings: SEC ·
 * Contracts: USAspending · Research, not advice · How it works". The read time is the reader's own clock. With no
 * read (a figure that did not load) the line names no source of prices. A stored scan keeps its bar's time and not a
 * read's, so it gives `at` instead: "Prices: Yahoo Finance, Fri close". `also` is where the page's other rows came
 * from; each stays on one line.
 */
export function PriceSourceLine({ readAt, at, also = [], now }: { readAt: string | null; at?: string; also?: readonly string[]; /** A test's fixed clock. */ now?: Date }) {
  const read = readLine('Prices: Yahoo Finance', readAt, useReaderZone(), now);
  const prices = at ? `Prices: Yahoo Finance, ${at}` : read;
  const sources = [...(prices ? [prices] : []), ...also.map((source) => source.replace(/ /g, '\u00a0'))];
  return <SourceLine source={sources.length > 0 ? sources.join('\u00a0· ') : undefined} />;
}
