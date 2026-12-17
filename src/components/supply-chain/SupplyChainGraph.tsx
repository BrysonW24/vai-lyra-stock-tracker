'use client';

import { useState } from 'react';
import { ArrowDown } from 'lucide-react';
import { TickerLogo } from '@/components/TickerLogo';
import { HelpDrawer, type HelpTerm } from '@/components/education/HelpDrawer';
import { getNodesForTheme, getThemeCompanies, getThemes, type ExposureType } from '@/lib/world-radar';

const SUPPLY_CHAIN_TERMS: HelpTerm[] = [
  { term: 'btl', what: 'Bottleneck score (0-100) for a supply-chain node - how hard it is to substitute or scale around. A high bottleneck is where pricing power and durable margin tend to concentrate.' },
  { term: 'Demand', what: 'The top tier - the end-market thesis pulling the whole chain. Demand flows down from here to the physical bottleneck at the bottom.' },
  { term: 'Tier', what: 'An intermediate layer between end demand and the upstream bottleneck. Each tier feeds the one above it.' },
  { term: 'Upstream / bottleneck', what: 'The bottom tier - the hardest-to-replace input the whole thesis depends on. This is the differentiated layer the supply-chain map is built to surface.' },
  { term: 'direct', what: 'A company whose core revenue is the theme itself - the purest exposure.' },
  { term: 'supplier', what: 'A company that supplies the direct players - exposed one step removed, often at a key bottleneck.' },
  { term: 'second-order', what: 'A company that benefits indirectly or as a derivative play - the loosest exposure to the thesis.' },
  { term: 'Falsifier', what: 'The condition that would break the thesis. Tracking what would prove you wrong is how the map stays honest rather than turning into a story you only confirm.' },
];

const EXPOSURE_CLASS: Record<ExposureType, string> = {
  direct: 'border-positive/40 bg-positive-tint text-positive',
  supplier: 'border-blue-info/40 bg-blue-tint text-blue-info',
  'second-order': 'border-line-strong bg-panel text-ink-3',
};

function tierLabel(index: number, total: number): string {
  if (index === 0) return 'Demand';
  if (index === total - 1) return 'Upstream / bottleneck';
  return `Tier ${index + 1}`;
}

/**
 * Supply-chain graph - the thesis -> bottleneck -> company map the doc calls the most
 * differentiated research layer. Reads the World Radar theme data (themes -> layered
 * supply-chain nodes -> companies) and lays it out as flow tiers from demand down to the
 * physical bottleneck, with each company tagged by exposure. Switch themes up top.
 */
export function SupplyChainGraph({ initialSlug }: { initialSlug?: string } = {}) {
  const themes = getThemes();
  const [slug, setSlug] = useState(themes.find((t) => t.slug === initialSlug)?.slug ?? themes[0]?.slug ?? '');
  const theme = themes.find((t) => t.slug === slug) ?? themes[0];
  if (!theme) return null;

  const nodes = getNodesForTheme(theme.slug);
  const companies = getThemeCompanies(theme.slug);
  const layers = [...new Set(nodes.map((n) => n.layer))].sort((a, b) => a - b);
  const companiesForNode = (id: string) => companies.filter((c) => c.nodes.includes(id));

  return (
    <section className="terminal-panel space-y-3 rounded-panel p-3">
      <div className="flex items-center justify-between gap-2">
        <p className="text-sub font-semibold text-ink">Choose a theme</p>
        <HelpDrawer
          title="What the terms mean"
          subtitle="Tiers, bottleneck scores and exposure tags"
          ariaLabel="What the supply-chain terms mean"
          intro="This map traces a theme from end demand down to the hardest-to-replace input. Here is what each label means."
          terms={SUPPLY_CHAIN_TERMS}
          footnote="The map is curated, first-principles research context. Lyra shows where the bottlenecks and exposures sit - it never tells you to buy or sell. Research only."
        />
      </div>
      <select
        aria-label="Supply chain theme"
        value={theme.slug}
        onChange={(event) => setSlug(event.target.value)}
        className="min-h-12 w-full min-w-0 rounded-control border border-line-strong bg-panel px-3 text-body font-medium text-ink md:hidden"
      >
        {themes.map((t) => <option key={t.slug} value={t.slug}>{t.emoji} {t.name}</option>)}
      </select>
      <div className="hidden flex-wrap gap-2 md:flex">
        {themes.map((t) => (
          <button
            key={t.slug}
            type="button"
            aria-pressed={t.slug === theme.slug}
            onClick={() => setSlug(t.slug)}
            className={`min-h-11 rounded-control border px-3 text-sub font-medium transition ${
              t.slug === theme.slug ? 'border-blue bg-blue-tint text-blue-info' : 'border-line-strong bg-panel text-ink-3 hover:text-ink'
            }`}
          >
            {t.emoji} {t.name}
          </button>
        ))}
      </div>

      <div>
        <p className="text-[13px] font-semibold text-ink">{theme.emoji} {theme.name}</p>
        <p className="mt-0.5 text-xs leading-snug text-ink-2">{theme.thesis}</p>
        <p className="mt-1 text-xs leading-snug text-negative-soft">
          <span className="font-semibold uppercase tracking-[0.1em]">What could change this view</span> {theme.falsifier}
        </p>
      </div>

      <div className="space-y-1">
        {layers.map((layer, i) => (
          <div key={layer}>
            <p className="mb-1 font-mono text-xs uppercase tracking-[0.14em] text-ink-3">{tierLabel(i, layers.length)}</p>
            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {nodes
                .filter((n) => n.layer === layer)
                .map((node) => {
                  const nodeCompanies = companiesForNode(node.id);
                  return (
                    <div key={node.id} className="rounded-cell border border-line bg-panel p-2">
                      <div className="flex items-center justify-between gap-1">
                        <span className="min-w-0 text-sm font-semibold leading-snug text-ink [overflow-wrap:anywhere]">{node.name}</span>
                        <span className="shrink-0 font-mono text-xs uppercase tracking-[0.1em] text-accent" title="Bottleneck score">btl {node.bottleneck}</span>
                      </div>
                      {nodeCompanies.length > 0 && (
                        <div className="mt-1.5 flex flex-wrap gap-1">
                          {nodeCompanies.map((c) => (
                            <span key={c.symbol} className={`inline-flex items-center gap-1 rounded border px-1 py-0.5 font-mono text-xs ${EXPOSURE_CLASS[c.exposure]}`} title={`${c.name} · ${c.exposure}`}>
                              <TickerLogo symbol={c.symbol} size={11} /> {c.symbol}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
            </div>
            {i < layers.length - 1 && (
              <div className="flex justify-center py-0.5 text-line-hair">
                <ArrowDown size={14} />
              </div>
            )}
          </div>
        ))}
      </div>

      <div className="flex flex-wrap items-center gap-2 border-t border-line pt-2 font-mono text-xs text-ink-3">
        <span className="inline-flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-positive" /> direct</span>
        <span className="inline-flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-blue-info" /> supplier</span>
        <span className="inline-flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-ink-dim" /> second-order</span>
        <span className="ml-auto">Demand flows down to the bottleneck. Research only.</span>
      </div>
    </section>
  );
}
