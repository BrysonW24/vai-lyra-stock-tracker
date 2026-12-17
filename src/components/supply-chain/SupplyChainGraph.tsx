'use client';

import { useState } from 'react';
import { SampleNote } from '@/components/SampleNote';
import { GroupLabel, HeadlineFigure, ListCard, SourceLine, TickerRow } from '@/components/ScreenKit';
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

const EXPOSURE_WORD: Record<ExposureType, string> = { direct: 'Direct', supplier: 'Supplier', 'second-order': 'Second-order' };

/** Every link is "Tier N": which one is the tightest is the score's to say, not its place in the chain. */
function tierLabel(index: number): string {
  return `Tier ${index + 1}`;
}

const SET_BY_HAND = 'Out of 100, set by hand in June 2026';

/**
 * Supply-chain graph - the thesis -> bottleneck -> company map the doc calls the most
 * differentiated research layer. Reads the World Radar theme data (themes -> layered
 * supply-chain nodes -> companies) and lays it out as flow tiers from demand down to the
 * physical bottleneck, with each company tagged by exposure. Switch themes up top.
 */
export function SupplyChainGraph({ initialSlug }: { initialSlug?: string } = {}) {
  const themes = getThemes();
  const [slug, setSlug] = useState(themes.find((t) => t.slug === initialSlug)?.slug ?? themes[0]?.slug ?? '');
  const [openId, setOpenId] = useState<string | null>(null);
  const theme = themes.find((t) => t.slug === slug) ?? themes[0];
  if (!theme) return null;

  const nodes = getNodesForTheme(theme.slug);
  const companies = getThemeCompanies(theme.slug);
  const layers = [...new Set(nodes.map((n) => n.layer))].sort((a, b) => a - b);
  const ordered = layers.flatMap((layer) => nodes.filter((n) => n.layer === layer).map((node) => ({ node, tier: tierLabel(layers.indexOf(layer)) })));
  const tightest = nodes.reduce<(typeof nodes)[number] | undefined>((best, n) => (!best || n.bottleneck > best.bottleneck ? n : best), undefined);
  // The tightest link is open until the reader picks another; a theme change falls back to its own tightest.
  const opened = ordered.find(({ node }) => node.id === openId) ?? ordered.find(({ node }) => node.id === tightest?.id);
  const openedCompanies = opened ? companies.filter((c) => c.nodes.includes(opened.node.id)) : [];

  return (
    <section className="space-y-4">
      <div className="flex items-center justify-between gap-2">
        <GroupLabel>Choose a theme</GroupLabel>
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
        onChange={(event) => { setSlug(event.target.value); setOpenId(null); }}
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
            onClick={() => { setSlug(t.slug); setOpenId(null); }}
            className={`min-h-11 rounded-control border px-3 text-sub font-medium transition ${
              t.slug === theme.slug ? 'border-blue bg-blue-tint text-blue-info' : 'border-line-strong bg-panel text-ink-3 hover:text-ink'
            }`}
          >
            {t.emoji} {t.name}
          </button>
        ))}
      </div>

      <div className="space-y-1">
        <GroupLabel>{`${theme.emoji} ${theme.name}`}</GroupLabel>
        {tightest && <HeadlineFigure label="Tightest link" value={String(tightest.bottleneck)} note={`${tightest.name} - ${SET_BY_HAND}`} />}
      </div>

      <div className="space-y-1">
        <GroupLabel>From demand down to the bottleneck</GroupLabel>
        <SampleNote label="Written research, not a live feed">
          The supply chains and the companies in them were written up to June 2026.
        </SampleNote>
        <ul className="space-y-1" aria-label="Links in this chain">
          {ordered.map(({ node, tier }) => {
            const isTightest = node.id === tightest?.id;
            const isOpen = node.id === opened?.node.id;
            return (
              <li key={node.id}>
                <button
                  type="button"
                  aria-pressed={isOpen}
                  onClick={() => setOpenId(node.id)}
                  className={`block min-h-11 w-full rounded-cell border px-3 py-2 text-left ${isOpen ? 'border-blue bg-blue-tint' : 'border-line bg-panel'}`}
                >
                  <span className="flex items-baseline justify-between gap-2">
                    <span className="min-w-0 text-body font-semibold text-ink [overflow-wrap:anywhere]">{node.name}</span>
                    <span className={`shrink-0 font-mono text-body font-semibold ${isTightest ? 'text-accent' : 'text-ink'}`} title="Bottleneck score">{node.bottleneck}</span>
                  </span>
                  <span className="block text-sub text-ink-3">{tier}</span>
                  <span className="mt-1 block h-1.5 w-full rounded-full bg-line" aria-hidden="true">
                    <span className={`block h-1.5 rounded-full ${isTightest ? 'bg-accent' : 'bg-blue-info'}`} style={{ width: `${Math.max(2, Math.min(100, node.bottleneck))}%` }} />
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      </div>

      {opened && (
        <div className="space-y-2">
          <GroupLabel>{opened.node.name}</GroupLabel>
          <HeadlineFigure label="Tightness" value={String(opened.node.bottleneck)} note={`${SET_BY_HAND} - ${opened.tier}${opened.node.id === tightest?.id ? ', the tightest link in this chain' : ''}`} />
          {openedCompanies.length > 0 && (
            <ListCard label="Companies at this link">
              {/* TickerRow draws its own <li>: a second one around it is invalid nesting and breaks hydration. */}
              {openedCompanies.map((c) => (
                <TickerRow key={c.symbol} symbol={c.symbol} company={c.name} sub={EXPOSURE_WORD[c.exposure]} href={`/tickers/${c.symbol}`} prefetch={false} />
              ))}
            </ListCard>
          )}
          {opened.node.risks.length > 0 && (
            <div>
              <GroupLabel>What would break this link</GroupLabel>
              <ul className="mt-1 space-y-1">
                {opened.node.risks.map((risk) => <li key={risk} className="text-body text-ink-2">{risk}</li>)}
              </ul>
            </div>
          )}
        </div>
      )}

      <div>
        <GroupLabel>What would break the whole chain</GroupLabel>
        <p className="mt-1 text-body text-ink-2">{theme.falsifier}</p>
      </div>

      <details className="rounded-cell border border-line bg-panel px-3 py-2">
        <summary className="min-h-11 cursor-pointer py-2 text-body font-medium text-ink">The thesis</summary>
        <p className="pb-2 text-body text-ink-2">{theme.thesis}</p>
      </details>
      <SourceLine words="Demand flows down to the bottleneck. Research only." />
    </section>
  );
}
