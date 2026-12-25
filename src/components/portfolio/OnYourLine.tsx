'use client';

import { useState } from 'react';
import { PlainRow, RowActions, TextAction, kitLabelClass } from '@/components/ScreenKit';
import { PinShape } from '@/components/ScreenKitCharts';
import { Sentences } from '@/components/Sentences';
import type { LineEvent, OnYourLine as Read } from '@/lib/line-marks';

/** Rows before "Show all": a few years of quarterly dividends is a long list. */
const SHOWN = 5;

/** What a row opens: the holding in place on a phone or on its page, and the saved sales for a sale. */
export interface WaysIn {
  onOpen?: (symbol: string) => void;
  hrefOf?: (symbol: string) => string | undefined;
}

/**
 * "On your line", as portfolio-v3.html lists it under the first card: everything that happened on the line, the newest
 * first, each with the shape its mark has on the chart. What it says is worked out in `@/lib/line-marks`.
 */
export function OnYourLine({ read: { events, notes }, onOpen, hrefOf }: { read: Read } & WaysIn) {
  const [all, setAll] = useState(false);
  const way = ({ kind, symbol }: LineEvent) => {
    if (kind === 'sell') return { href: '/portfolio/sold', chevron: true };
    if (onOpen) return { onClick: () => onOpen(symbol), chevron: true };
    const href = hrefOf?.(symbol);
    return href ? { href, chevron: true } : {};
  };
  return (
    <section className="terminal-panel rounded-panel p-4" aria-label="On your line">
      <h2 className={kitLabelClass}>On your line</h2>
      {events.length ? (
        <ul className="mt-[4px]">
          {(all ? events : events.slice(0, SHOWN)).map((event, place) => (
            <PlainRow key={`${event.kind}-${event.symbol}-${event.day}-${place}`} tall lead={<PinShape kind={event.kind} />} name={event.title} second={event.second} {...way(event)} />
          ))}
        </ul>
      ) : (
        <p className="mt-[8px] text-sm text-ink-2">Nothing bought, sold or paid out is saved for this period.</p>
      )}
      {events.length > SHOWN ? (
        <RowActions>
          <TextAction label={all ? 'Show fewer' : `Show all ${events.length}`} ariaLabel={all ? 'Show fewer on your line' : `Show all ${events.length} on your line`} onClick={() => setAll(!all)} />
        </RowActions>
      ) : null}
      {notes.length ? (
        <p className="mt-[8px] text-small leading-[1.4] text-ink-3">
          <Sentences plain headline={notes[0]!} lines={notes.slice(1)} />
        </p>
      ) : null}
      {events.some(({ kind }) => kind === 'dividend') ? <p className="mt-[8px] text-xs text-ink-3">Dividends: Yahoo Finance</p> : null}
    </section>
  );
}
