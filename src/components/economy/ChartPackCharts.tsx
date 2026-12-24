import { Suspense } from 'react';
import { after } from 'next/server';
import { SectionCharts } from '@/components/economy/SectionCharts';
import { readable } from '@/components/economy/figure-words';
import { sectionFigures } from '@/lib/economy/chart-pack-figures';
import type { PackSection } from '@/lib/economy/chart-pack-map';
import { economyReadWithin, heldEconomyRead } from '@/lib/economy/held';

/** What the ABS and the RBA answer in a short time, with the last good figure where they do not. */
async function Asked({ section }: { section: PackSection }) {
  const { read, rest } = await economyReadWithin();
  if (rest) {
    try {
      after(() => rest);
    } catch {
      // Outside a request (a render in a test) there is no "after": the next view reads the rest.
    }
  }
  return <SectionCharts section={section} read={read} />;
}

/** The figures held already, at once. The agencies are asked only when one is missing or out of date. */
async function Held({ section }: { section: PackSection }) {
  const read = await heldEconomyRead();
  const upToDate = sectionFigures(section, read).every((figure) => readable(figure) && !figure.kept);
  if (upToDate) return <SectionCharts section={section} read={read} />;
  return (
    <Suspense fallback={<SectionCharts section={section} read={read} reading />}>
      <Asked section={section} />
    </Suspense>
  );
}

/** One section's charts, streamed in behind a page that is already open. */
export function ChartPackCharts({ section }: { section: PackSection }) {
  return (
    // Keyed by section: going from one to another shows the new one's bars, not the old one's charts.
    <Suspense key={section.slug} fallback={<SectionCharts section={section} reading />}>
      <Held section={section} />
    </Suspense>
  );
}
