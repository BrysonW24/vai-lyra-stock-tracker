'use client';

import type { MacroSnapshot } from '@/lib/macro-context';
import { TapeNote } from '@/components/TapeNote';
import { HomeTape, type TapeEntry } from '@/components/HomeTape';

/** The tape's name: the country's, in words, as Home's revision 3 names it. */
const tapeName = (code: string) => (code === 'AU' ? 'Australia' : `${code} Macro`);

/** The two figures revision 3 puts on the tape. The rest of the economy is one tap away. */
const ON_THE_TAPE = ['Cash rate', 'AUD/USD'];

/**
 * The Australia tape on Home, as revision 3 draws it: the cash rate and the Australian dollar.
 * Each figure opens its source (RBA). Inflation, jobs, growth and wages, with the notes on each,
 * are on the economy page, which the tape's name opens; the ASX 200 rides on the Markets tape.
 * A seeded figure says so on itself, so a tape that is partly live never reads as all live.
 */
export function MacroContextStrip({ data }: { data: MacroSnapshot }) {
  const name = tapeName(data.countryCode);
  const shown = ON_THE_TAPE.flatMap((label) => data.indicators.filter((indicator) => indicator.label === label));

  if (shown.length === 0) {
    return <TapeNote label={name} text="Economy figures unavailable just now." />;
  }

  const entries: TapeEntry[] = shown.map((indicator) => ({
    kind: 'figure',
    figure: {
      key: indicator.label,
      name: indicator.label,
      value: indicator.value,
      move: indicator.changePct,
      href: indicator.sourceUrl ?? '/economy',
      sample: data.isDemo && !(data.liveOverlay ?? []).includes(indicator.label),
    },
  }));
  return <HomeTape name={name} href="/economy" entries={entries} speed="macro-track" />;
}
