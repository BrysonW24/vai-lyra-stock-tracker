'use client';

import { SourceLine } from '@/components/ScreenKit';
import { readLine, useReaderZone } from '@/components/useReadClock';

/**
 * The ticker page's source line: "Prices: Yahoo Finance, read 9:41pm · Research, not advice · How it
 * works". The read time is the reader's own clock. With no read (a figure that did not load) the line names no source.
 */
export function PriceSourceLine({ readAt, now }: { readAt: string | null; /** A test's fixed clock. */ now?: Date }) {
  return <SourceLine source={readLine('Prices: Yahoo Finance', readAt, useReaderZone(), now) ?? undefined} />;
}
