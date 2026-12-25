import type { ReactNode } from 'react';
import { WorthALook } from '@/components/updates/OneRead';
import { YourNames } from '@/components/updates/YourNames';
import { readNameLines } from '@/lib/updates/name-lines';
import type { SessionView } from '@/lib/updates/session-view';
import type { NameQuote } from '@/lib/updates/your-names';

/** The parts of Updates that wait on a name's daily closes, each behind its own Suspense so the page is sent first. */

/** Worth a look, once the setup's own closes are read: they draw its small line and say what could go wrong. */
export async function WorthALookLoader({ view, quote, label }: { view: SessionView; quote?: NameQuote; label?: ReactNode }) {
  const pick = view.strong.find((name) => name.isNew);
  const closes = pick ? ((await readNameLines([pick.symbol]))[pick.symbol] ?? null) : null;
  return <WorthALook view={view} quote={quote} closes={closes} label={label} />;
}

type NamesProps = Parameters<typeof YourNames>[0];

/** Your names, once the 30-day closes of the rows drawn are read. */
export async function YourNamesLines({ symbols, ...props }: Omit<NamesProps, 'lines' | 'pending'> & { symbols: string[] }) {
  return <YourNames {...props} lines={await readNameLines(symbols)} />;
}
