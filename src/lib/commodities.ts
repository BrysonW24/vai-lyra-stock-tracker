/**
 * Commodities space - the key raw materials, where they actually come from, and the
 * AI-buildout angle. Source countries are REAL, stable public facts. The one-line notes
 * are general/illustrative context; live prices + commodity newsflow wire in next.
 *
 * AI-native content: the records live in content/commodities.jsonl (one per line, easy
 * for an agent or human to edit) and are compiled to the imported JSON by
 * scripts/build-content.mjs (runs via predev / prebuild). Edit the JSONL, not this file.
 */
import commoditiesData from '@/lib/generated/commodities.json';

export interface Commodity {
  name: string;
  emoji: string;
  /** Top producing countries - real. */
  from: string;
  /** Tied to the AI / electrification buildout. */
  ai: boolean;
  /** Short plain-English context (illustrative until live newsflow lands). */
  note: string;
}

/** True until live prices + commodity newsflow replace the static notes. */
export const COMMODITIES_NOTES_SAMPLE = true;

export const COMMODITIES: Commodity[] = commoditiesData as Commodity[];

/** A material's place in an address: "Crude oil" opens at /commodities/crude-oil. */
export function commoditySlug(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

/** The material an address names, whatever its case. Undefined for a name Lyra does not track. */
export function commodityBySlug(slug: string): Commodity | undefined {
  const wanted = slug.toLowerCase();
  return COMMODITIES.find((commodity) => commoditySlug(commodity.name) === wanted);
}

/** Where the monthly prices come from. The IMF's terms ask that the dataset is named and linked where it is shown. */
export const IMF_PRICES_URL = 'https://data.imf.org/en/datasets/IMF.RES:PCPS';

/** The IMF's own code, unit and grade for each, from its list CL_COMMODITY. Its lithium is the metal, and its rare earths are one mixed product. */
export const MONTHLY_SERIES: Record<string, { code: string; per: string; product?: string }> = {
  Lithium: { code: 'PLITH', per: 'tonne', product: 'lithium metal' },
  Uranium: { code: 'PURAN', per: 'pound' },
  Nickel: { code: 'PNICK', per: 'tonne' },
  'Rare earths': { code: 'PREODOM', per: 'tonne', product: 'rare earth carbonate' },
};
