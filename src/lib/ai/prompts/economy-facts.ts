/**
 * What Ask Lyra may say about Australia's economy: the ABS and RBA figures of the page it was opened from, in that
 * page's own words, each with its period and its source. /economy gives every figure on it; a figure's own page
 * gives that figure, the one beside it and its related figures. Every other page gives none. A figure that did not
 * load is named as not loaded, so the model never fills the gap. The series keys stay out: the number check accepts
 * any number written here, so this holds the page's figures and nothing else.
 */
import { RBA_AIM, amount, available, changeLine, companionOf, figureName, labelOf, whatItIs, when } from '@/components/economy/figure-words';
import type { EconomyIndicator, EconomyRead } from '@/lib/economy/types';

/** Which page of the economy the reader is on: 'all' for /economy, a figure's id for its own page, else null. */
export function economyPage(screen: string | null | undefined): string | null {
  if (screen === '/economy') return 'all';
  const id = /^\/economy\/([A-Za-z0-9]+)$/.exec(screen ?? '')?.[1];
  return id && figureName(id) ? id : null;
}

const NO_CAUSES = 'Lyra holds nothing on why a figure moved, or on what comes next. If asked, say so and give the figure.';

/** The page's own name, then the agency's plainer one when they differ: "What pay buys [Real wage growth]". */
function nameOf(i: EconomyIndicator) {
  return labelOf(i) === i.label ? i.label : `${labelOf(i)} [${i.label}]`;
}

function lineOf(i: EconomyIndicator) {
  const change = changeLine(i).text;
  const said = [
    `${amount(i)}${i.unit === 'points' ? " of that quarter's GDP growth" : ''}`,
    when(i).replace(/^Year /, 'year '),
    change && change.charAt(0).toLowerCase() + change.slice(1),
  ].filter(Boolean).join(', ');
  // The page says these beside the figure, so Ask has them too: "9.27%" alone reads as the rate people pay.
  const what = whatItIs(i);
  return `- ${nameOf(i)}: ${said}. ${what ? `${what}. ` : ''}Source: ${i.agency}.${i.id === 'cpi' ? ` ${RBA_AIM}` : ''}`;
}

/** The figures of the page, the opened one first. */
function figuresOn(page: string, read: EconomyRead): EconomyIndicator[] {
  const all = [...read.questions.flatMap((q) => q.indicators), ...read.context];
  const opened = all.find((i) => i.id === page);
  const beside = opened && companionOf(opened, all)?.indicator;
  const related = read.questions.find((q) => q.indicators.some((i) => i.id === page))?.indicators ?? [];
  const shown = page === 'all' ? all : [opened, beside, ...related].filter((i) => i !== undefined);
  // One figure can answer two questions; it is one line here.
  return [...new Map(shown.map((i) => [i.id, i])).values()];
}

/** Whether Ask holds any of the page's figures: its source line names them only then. */
export function holdsEconomyFigures(screen: string | null, read: EconomyRead | null | undefined): boolean {
  const page = economyPage(screen);
  return Boolean(page && read && figuresOn(page, read).some(available));
}

/** The block for the model. `read` is null when the figures could not be read in time. Empty off the economy pages. */
export function economyGrounding(screen: string | null, read: EconomyRead | null | undefined): string {
  const page = economyPage(screen);
  if (!page) return '';
  if (!read || !holdsEconomyFigures(screen, read)) {
    return [
      'ECONOMY FIGURES: the ABS and RBA figures on this page did not load just now.',
      'Say they did not load. Never give a figure for the Australian economy from memory.',
    ].join('\n');
  }
  const figures = figuresOn(page, read);
  const missing = figures.filter((i) => !available(i)).map(labelOf);
  return [
    `ECONOMY FIGURES (the official figures on the page the reader opened Ask from, ${page === 'all' ? "Australia's economy" : `${figureName(page)} first`}; each covers its own period; these are the only figures you hold on the Australian economy, so name the period and the source with any you use):`,
    ...figures.filter(available).map(lineOf),
    ...(missing.length ? [`DID NOT LOAD: ${missing.join(', ')}. Say so if asked. Never give a figure for these.`] : []),
    NO_CAUSES,
  ].join('\n');
}
