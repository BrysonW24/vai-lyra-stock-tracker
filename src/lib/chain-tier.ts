/**
 * The words for a tier of a theme's supply chain, for Supply Chain and the value-chain tracer alike.
 *
 * Every tier is "Tier N", counted from the end nearest demand: Tier 1 is that end, as How it works says.
 * No tier is called Demand: most chains' first layer is not the demand itself (Foundries, Rare earth
 * producers, Launch providers). None is called the bottleneck by its place either: the tightest link is
 * the one the written research scores highest, wherever it sits.
 */
export function tierWord(index: number): string {
  return `Tier ${index + 1}`;
}
