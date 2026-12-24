import { describe, it, expect } from 'vitest';
import {
  traceThemeChain,
  companyChainPosition,
  rawMaterialExposure,
  companiesExposedTo,
  scannedCompaniesExposedTo,
  resolveRawMaterial,
} from '@/lib/value-chain';
import { getThemes, getSmallCapCompanies, getNodesForTheme, getNode, getThemeCompanies } from '@/lib/world-radar';
import { demoDashboardData } from '@/lib/demo-data';
import type { SignalRow } from '@/types/scanner';
import { chainOf } from '@/components/supply-chain/chain';

describe('resolveRawMaterial', () => {
  it('enriches a tradeable commodity with source countries + AI flag', () => {
    const copper = resolveRawMaterial('Copper');
    expect(copper.commodity).toBeDefined();
    expect(copper.aiLinked).toBe(true);
    expect(copper.from).toBeTruthy();
  });

  it('returns a bare material for non-tradeable inputs (e.g. Electricity)', () => {
    const power = resolveRawMaterial('Electricity');
    expect(power.commodity).toBeUndefined();
    expect(power.aiLinked).toBe(false);
  });
});

describe('traceThemeChain', () => {
  it('builds tiers from the end nearest demand for every theme, each in the words Supply Chain uses', () => {
    for (const theme of getThemes()) {
      const nodes = getNodesForTheme(theme.slug);
      if (nodes.length === 0) continue;
      const chain = traceThemeChain(theme.slug);
      expect(chain).not.toBeNull();
      expect(chain!.tiers.length).toBeGreaterThan(0);
      // "Tier N" throughout: no first tier called Demand (Foundries, Launch providers), no last one called
      // the bottleneck. Supply Chain's own list says the same words for the same links.
      expect(chain!.tiers.map((t) => t.label)).toEqual(chain!.tiers.map((_, i) => `Tier ${i + 1}`));
      const supplyChain = new Map(chainOf(theme.slug).map((link) => [link.node.id, link.tier]));
      for (const tier of chain!.tiers) {
        for (const { node } of tier.nodes) expect(supplyChain.get(node.id)).toBe(tier.label);
      }
      // Layers strictly ascend across tiers (the end nearest demand has the lowest layer number).
      const layers = chain!.tiers.map((t) => t.layer);
      for (let i = 1; i < layers.length; i++) expect(layers[i]).toBeGreaterThan(layers[i - 1]);
    }
  });

  it('collects every raw material across the chain, deduped + sorted', () => {
    const chain = traceThemeChain('agi-infrastructure')!;
    const names = chain.rawMaterials.map((r) => r.name);
    expect(new Set(names).size).toBe(names.length);
    expect([...names].sort()).toEqual(names); // already sorted
    expect(names.length).toBeGreaterThan(0);
  });

  it('flags the focus company node when a symbol is traced', () => {
    // Pick a real company in this theme and confirm exactly its node is flagged.
    const chain = traceThemeChain('agi-infrastructure', 'NVDA')!;
    const flaggedNodes = chain.tiers.flatMap((t) => t.nodes).filter((n) => n.hasFocus);
    expect(flaggedNodes.length).toBeGreaterThan(0);
    for (const n of flaggedNodes) {
      expect(n.companies.some((c) => c.symbol === 'NVDA')).toBe(true);
    }
  });

  it('returns null for an unknown theme', () => {
    expect(traceThemeChain('not-a-theme')).toBeNull();
  });
});

describe('companyChainPosition', () => {
  it('resolves every (theme,node) a company touches, with raw materials rolled up', () => {
    // A small cap with cross-theme nodes exercises the multi-theme roll-up.
    const sample = getSmallCapCompanies()[0];
    const pos = companyChainPosition(sample.symbol);
    expect(pos).not.toBeNull();
    expect(pos!.positions.length).toBe(sample.nodes.length);
    for (const position of pos!.positions) expect(position.tierLabel).toMatch(/^Tier \d+$/);
    // Every position references a real node id from the company.
    for (const p of pos!.positions) {
      expect(sample.nodes).toContain(p.node.id);
    }
  });

  it('returns null for an unknown symbol', () => {
    expect(companyChainPosition('ZZZZ')).toBeNull();
  });
});

describe('rawMaterialExposure', () => {
  it('walks from a commodity to the small-caps downstream of it', () => {
    const copper = rawMaterialExposure('Copper');
    expect(copper.material.name).toBe('Copper');
    // Copper feeds nodes; each downstream small cap is unique.
    const syms = copper.smallCaps.map((c) => c.symbol);
    expect(new Set(syms).size).toBe(syms.length);
    // Every returned company genuinely sits on a copper-consuming node.
    for (const node of copper.nodes) {
      expect(node.node.commodities).toContain('Copper');
    }
  });
});

describe('companiesExposedTo', () => {
  it('lists each company once, with a link of its own that uses the material', () => {
    const companies = companiesExposedTo('Copper');
    expect(companies.length).toBeGreaterThan(0);
    expect(new Set(companies.map((company) => company.symbol)).size).toBe(companies.length);
    const research = new Map(getThemeCompanies().map((company) => [company.symbol, company]));
    for (const company of companies) {
      const links = research.get(company.symbol)!.nodes.map((id) => getNode(id)!);
      const named = links.find((link) => link.name === company.link);
      expect(named?.commodities).toContain('Copper');
    }
  });

  it('is empty for a material no link uses, whatever the case of a name that is used', () => {
    expect(companiesExposedTo('Unobtainium')).toEqual([]);
    expect(companiesExposedTo('copper')).toEqual(companiesExposedTo('Copper'));
  });
});

describe('scannedCompaniesExposedTo', () => {
  // A stored scan row as Production returns it: not the sample, with the day's change read.
  const stored = (symbol: string, over: Partial<SignalRow>): SignalRow => ({ ...demoDashboardData.signals[0]!, sample: undefined, dayChangeUnread: undefined, symbol, ...over });
  const [first, second, third] = companiesExposedTo('Copper');

  it('keeps only the companies in the scan, with the close and the day move', () => {
    const rows = scannedCompaniesExposedTo('Copper', [stored(second!.symbol, { close: 50, priceChange1d: -1.5 }), stored('NOTEXPOSED', { close: 9 })]);
    expect(rows).toEqual([{ ...second, close: 50, movePct: -1.5 }]);
    expect(first && third).toBeTruthy();
  });

  it('leaves the move not known for a stored row with no day change, never 0', () => {
    const rows = scannedCompaniesExposedTo('Copper', [stored(first!.symbol, { close: 120, priceChange1d: 0, dayChangeUnread: true })]);
    expect(rows).toEqual([{ ...first, close: 120, movePct: null }]);
  });

  it('is empty with an empty scan', () => {
    expect(scannedCompaniesExposedTo('Copper', [])).toEqual([]);
  });
});
