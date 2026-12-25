'use client';

import { dayInWords } from '@/lib/local-day';
import type { MacroSnapshot } from '@/lib/macro-context';
import { TapeNote } from '@/components/TapeNote';
import { HomeTape, type TapeEntry } from '@/components/HomeTape';
import { readLine, useReaderZone } from '@/components/useReadClock';

/** The tape's name: the country's, in words, as Home's revision 3 names it. */
const tapeName = (code: string) => (code === 'AU' ? 'Australia' : `${code} Macro`);

/** The two figures revision 3 puts on the tape. The rest of the economy is one tap away. */
const ON_THE_TAPE = ['Cash rate', 'AUD/USD'];

/** The RBA's live monthly figure is the month's average, which can sit off its target. The sample is a target. */
const nameOn = (label: string, live: boolean) => (live && label === 'Cash rate' ? 'Average cash rate' : label);

/**
 * The Australia tape on Home, as revision 3 draws it: the cash rate and the Australian dollar.
 * Each figure opens its source, and a line under the tape gives those sources and their dates.
 * Inflation, jobs, growth and wages, with the notes on each,
 * are on the economy page, which the tape's name opens; the ASX 200 rides on the Markets tape.
 * A seeded figure says so on itself, so a tape that is partly live never reads as all live.
 */
export function MacroContextStrip({ data }: { data: MacroSnapshot }) {
  const zone = useReaderZone();
  const name = tapeName(data.countryCode);
  const shown = ON_THE_TAPE.flatMap((label) => data.indicators.filter((indicator) => indicator.label === label));

  if (shown.length === 0) {
    return <TapeNote label={name} text="Economy figures unavailable just now." />;
  }

  const live = (label: string) => !data.isDemo || (data.liveOverlay ?? []).includes(label);
  const entries: TapeEntry[] = shown.map((indicator) => ({
    kind: 'figure',
    figure: {
      key: indicator.label,
      name: nameOn(indicator.label, live(indicator.label)),
      value: indicator.value,
      move: indicator.changePct,
      href: indicator.sourceUrl ?? '/economy',
      sample: !live(indicator.label),
    },
  }));
  // Two sources with two clocks: the cash rate is a month's figure, the dollar has its own day and was read at a time.
  // On a Sunday that day is Friday, so the time it was read never stands in for it.
  const read = shown.flatMap(({ label, source, period, day, readAt }) => {
    if (!source || !live(label)) return [];
    const words = period ? `${source}, ${period}` : readLine(day ? `${source}, ${dayInWords(day)}` : source, readAt, zone);
    return words ? [`${label}: ${words}`] : [];
  });
  // Two figures do not fit beside the name on a 320 phone: there the tape stands still, each name over its figure.
  return <HomeTape name={name} href="/economy" entries={entries} stack read={read.join(' · ') || null} />;
}
