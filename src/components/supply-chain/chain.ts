import { getNode, getNodesForTheme, getTheme, getThemeCompanies, type SupplyChainNode, type Theme, type ThemeCompany } from '@/lib/world-radar';

/**
 * A theme's supply chain as explore-supply-chain.html draws it: every link from demand down to the
 * bottleneck, each with its tier's words, and the tightest marked. Pure: the server page (titles, the
 * unknown link) and the screen both read it. The tightness is the written research's own number.
 */

/** One link of a chain, with the words its row and its page show. */
export type ChainLink = { node: SupplyChainNode; tier: string; tightest: boolean };

/** The first layer is the demand that pulls the chain; each layer under it is "Tier N", counted from the top. */
export function tierWord(index: number): string {
  return index === 0 ? 'Demand' : `Tier ${index + 1}`;
}

/** Every link of a theme's chain, demand first. A tier can hold several links, and each is listed. */
export function chainOf(slug: string): ChainLink[] {
  const nodes = getNodesForTheme(slug);
  const layers = [...new Set(nodes.map((node) => node.layer))].sort((a, b) => a - b);
  // The first of the highest is the tightest, so a tie always marks the same link.
  const tightest = nodes.reduce<SupplyChainNode | undefined>((best, node) => (!best || node.bottleneck > best.bottleneck ? node : best), undefined);
  return nodes.map((node) => ({ node, tier: tierWord(layers.indexOf(node.layer)), tightest: node.id === tightest?.id }));
}

/** An opened link: the link, its theme and the companies at it. Undefined for an id no chain has. */
export function linkPage(id: string): { link: ChainLink; theme: Theme; companies: ThemeCompany[] } | undefined {
  const node = getNode(id);
  const theme = node ? getTheme(node.theme) : undefined;
  const link = theme ? chainOf(theme.slug).find((each) => each.node.id === id) : undefined;
  if (!theme || !link) return undefined;
  return { link, theme, companies: getThemeCompanies(theme.slug).filter((company) => company.nodes.includes(id)) };
}

/** A theme's chain. A link opened from outside Lyra goes back here. */
export const chainHref = (slug: string) => `/supply-chain?theme=${slug}`;

/** One link's own screen. */
export const linkHref = (id: string) => `/supply-chain/${id}`;

/** How to read the chain, with this theme's thesis: the source line's How it works. */
export const readingHref = (slug: string) => `/supply-chain/how-to-read?theme=${slug}`;

/** A risk as a sentence: the research writes them without a full stop. */
export function asSentence(words: string): string {
  const said = words.trim();
  return /[.!?]$/.test(said) ? said : `${said}.`;
}
