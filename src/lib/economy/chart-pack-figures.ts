import type { PackChart, PackSection } from './chart-pack-map';
import type { EconomyIndicator, EconomyRead } from './types';

export const isDrawn = (chart: PackChart) => chart.drawn.length > 0;

/** Every figure in a read, wherever the Economy page puts it. */
export function figuresOf(read: EconomyRead): EconomyIndicator[] {
  return [...read.questions.flatMap((q) => q.indicators), ...read.context];
}

/** The figures one section's charts are drawn from, undefined where the read has none. */
export function sectionFigures(section: PackSection, read: EconomyRead): (EconomyIndicator | undefined)[] {
  const all = figuresOf(read);
  return section.charts.flatMap((chart) => chart.drawn.map((id) => all.find((i) => i.id === id)));
}
