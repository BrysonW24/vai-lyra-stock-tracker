import { HeadlineFigure } from '@/components/ScreenKit';

/**
 * The name that links to the most other names, counted as the page counts "Linked to N": the first such name in the
 * order given, how many share that count, and how many names there are.
 */
export function mostLinked(nodes: { name: string; links: number }[]): { name: string; links: number; tied: number; names: number } {
  const links = nodes.reduce((most, node) => Math.max(most, node.links), 0);
  const top = nodes.filter((node) => node.links === links);
  return { name: top[0]?.name ?? '', links, tied: top.length, names: nodes.length };
}

/**
 * The finding that leads the Connections map (v3 review, money screens, 5): the name with the most links, how many,
 * and out of how many names. It is said in words above the map and does not follow the chips or a tap. Nothing is drawn when no name has a link.
 */
export function MostLinked({ name, links, tied, names, example, newest }: {
  /** The most linked name. */
  name: string;
  /** How many names it links to. */
  links: number;
  /** How many names have that same count, this one included. */
  tied: number;
  /** Every name on the map. */
  names: number;
  /** The map is drawn from example findings. */
  example: boolean;
  /** The day of the newest finding the map counts, written out ("12 Dec"). Left out for the example, which has no day. */
  newest?: string | null;
}) {
  if (links < 1) return null;
  const who = tied > 1 ? `${tied} names tied, ${name} first` : name;
  return (
    <section data-most-linked aria-label="Most linked name" className="terminal-panel rounded-panel p-4">
      <HeadlineFigure
        label={example ? 'Most linked name, in the example' : 'Most linked name'}
        value={String(links)}
        unit={links === 1 ? 'link' : 'links'}
        note={`${who} · of ${names} ${names === 1 ? 'name' : 'names'} on the map${newest && !example ? ` · Newest finding ${newest}` : ''}`}
      />
    </section>
  );
}
