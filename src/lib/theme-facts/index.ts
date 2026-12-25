import { cybersecurity } from './cybersecurity';
import { quantum } from './quantum';
import { robotics } from './robotics';
import { semiconductors } from './semiconductors';
import { PARTS, type Block, type Part, type PartId, type Said, type Source, type ThemeFacts } from './types';

/**
 * The themes with a page in ten parts. The founder approved cybersecurity and quantum on 25 December 2026.
 * Semiconductors and robotics are on the same design and are not approved by the founder. Building them was Lyra-comms's call.
 * A theme that is not here keeps today's page, so a new facts file changes nothing until it is added.
 */
const IN_TEN_PARTS: readonly ThemeFacts[] = [cybersecurity, quantum, semiconductors, robotics];

export function getThemeFacts(slug: string): ThemeFacts | undefined {
  return IN_TEN_PARTS.find((facts) => facts.slug === slug);
}

export const themesWithFacts = (): string[] => IN_TEN_PARTS.map((facts) => facts.slug);

export function isPart(id: string): id is PartId {
  return PARTS.some((part) => part.id === id);
}

/** Every block in a list, with the ones inside tabs beside them. */
export function flatBlocks(blocks: readonly Block[]): Block[] {
  return blocks.flatMap((block) => (block.kind === 'tabs' ? [block, ...block.tabs.flatMap((tab) => flatBlocks(tab.blocks))] : [block]));
}

/** The names of the sources a block's facts came from. */
export function sourcesOfBlock(block: Block): readonly string[] {
  switch (block.kind) {
    case 'rows': return block.rows.flatMap((row) => row.from);
    case 'spread': return block.rows.flatMap((row) => row.dots.flatMap((dot) => dot.from));
    case 'companies': return block.companies.flatMap((company) => company.from);
    case 'people': return block.people.flatMap((person) => person.from);
    case 'funds': return block.funds.flatMap((fund) => fund.from);
    case 'app-list': return Object.values(block.reasons ?? {}).flatMap((reason) => reason.from);
    case 'tabs': case 'ways': return [];
    default: return block.from;
  }
}

/** Where a list of blocks came from: each source once, in the order the page uses them. */
export function sourcesOf(facts: ThemeFacts, blocks: readonly Block[]): Source[] {
  const names = new Set(flatBlocks(blocks).flatMap(sourcesOfBlock));
  return [...names].map((name) => facts.sources[name]!).filter(Boolean);
}

/** How many funds the theme's facts cover: the longer list where there is one, else the part itself. */
export function fundCount(facts: ThemeFacts): number {
  const { all, blocks } = facts.parts.funds;
  return flatBlocks(all?.blocks ?? blocks).reduce((count, block) => count + (block.kind === 'funds' ? block.funds.length : 0), 0);
}

/** The block a part's tile is a small copy of: the one that shows every company, person or fund, else its first chart. Looks inside tabs too. */
export function tileBlock(part: Part): Block | undefined {
  const blocks = flatBlocks(part.tileFromAll && part.all ? part.all.blocks : part.blocks);
  const charted = blocks.find((block) => block.kind === 'card' && block.chart);
  if (part.tileFromFirst) return charted;
  return blocks.find((block) => ['picture', 'spread', 'companies', 'people', 'funds'].includes(block.kind)) ?? charted;
}

/** The share codes a list of blocks could open a stock page for. */
export function symbolsIn(blocks: readonly Block[]): string[] {
  return flatBlocks(blocks).flatMap((block) =>
    block.kind === 'companies' ? block.companies.flatMap((company) => company.symbol ?? [])
      : block.kind === 'people' ? block.people.flatMap((person) => person.symbol ?? [])
        : []);
}

/** The sentences of a fact, one to a line. */
export const linesOf = (words: Said): readonly string[] => (typeof words === 'string' ? [words] : words);

export { PARTS };
export type { Block, Chart, FactFund, FactIcon, FactPerson, FactRow, Part, PartId, Said, Slot, Source, SpreadDot, ThemeFacts } from './types';
