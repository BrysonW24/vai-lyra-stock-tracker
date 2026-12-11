'use client';

import { useEffect, useRef, useState } from 'react';
import { Network } from 'lucide-react';
import { ValueChainMap } from '@/components/smallcaps/ValueChainMap';
import { captureInteraction } from '@/lib/twin/capture';
import type { ValueChain } from '@/lib/value-chain';

/**
 * Chain Explorer - the interactive end-to-end value chain for EVERY vertical, not just the one the
 * selected shortlist name lives in. A chip row switches between verticals (AGI, Quantum, Robotics,
 * ...); when the explorer is on the same vertical as the selected shortlist name, that name is
 * highlighted where it sits in the chain. Selecting a shortlist name snaps the explorer to its
 * vertical so the trace is always one glance away. Research only.
 */

export interface ChainVertical {
  slug: string;
  name: string;
  emoji: string;
  /** Small/micro caps tracked in this vertical (for the chip count). */
  smallCaps: number;
}

interface ChainExplorerProps {
  /** Full chains for every vertical, keyed by theme slug. */
  chains: Record<string, ValueChain>;
  /** Chip order + metadata for every vertical. */
  verticals: ChainVertical[];
  /** The selected shortlist name's theme - the explorer follows this when it changes. */
  followTheme?: string;
  /** The selected shortlist name - highlighted when the explorer shows its theme. */
  focusSymbol?: string;
}

export function ChainExplorer({ chains, verticals, followTheme, focusSymbol }: ChainExplorerProps) {
  const [selected, setSelected] = useState<string>(followTheme ?? verticals[0]?.slug ?? '');
  const [expanded, setExpanded] = useState(false);
  const previousFocus = useRef(focusSymbol);

  // Selecting a shortlist name above snaps the explorer to that name's vertical.
  useEffect(() => {
    if (followTheme && chains[followTheme]) setSelected(followTheme);
  }, [followTheme, chains]);

  // The first chain is available on demand. A later shortlist selection reveals its trace.
  useEffect(() => {
    if (previousFocus.current && focusSymbol && previousFocus.current !== focusSymbol) setExpanded(true);
    previousFocus.current = focusSymbol;
  }, [focusSymbol]);

  const chain = chains[selected];
  const focused: ValueChain | undefined =
    chain && focusSymbol && selected === followTheme
      ? {
          ...chain,
          focusSymbol,
          tiers: chain.tiers.map((t) => ({
            ...t,
            nodes: t.nodes.map((n) => ({
              ...n,
              hasFocus: n.companies.some((c) => c.symbol.toUpperCase() === focusSymbol.toUpperCase()),
            })),
          })),
        }
      : chain;

  return (
    <section id="chain-explorer" className="scroll-mt-20 space-y-2">
      <div className="terminal-panel rounded-panel p-2.5">
        <div className="flex items-center gap-2">
          <Network size={14} className="text-blue-info" />
          <h3 className="text-[12px] font-semibold text-ink">End-to-end value chains - every vertical</h3>
        </div>
        <p className="mt-1 text-[10px] max-md:text-xs leading-snug text-ink-3">
          Pick a vertical to walk its whole chain - end demand at the top, down through every tier to the raw
          materials that feed it, with the capital flowing in at each layer. Selecting a shortlist name above
          jumps here with that name highlighted where it sits.
        </p>
        <div className="mt-2 flex flex-wrap gap-1">
          {verticals.map((v) => {
            const isSel = v.slug === selected;
            return (
              <button
                key={v.slug}
                type="button"
                onClick={() => {
                  setSelected(v.slug);
                  setExpanded(true);
                  captureInteraction({ eventType: 'drawer_open', entityType: 'theme', entityId: v.slug });
                }}
                className={`inline-flex items-center gap-1 max-md:min-h-11 rounded-full border px-2 py-0.5 font-mono text-[9px] max-md:text-xs transition ${
                  isSel
                    ? 'border-positive bg-positive-tint text-positive'
                    : 'border-line-strong bg-panel text-ink-2 hover:border-line-hair hover:text-ink-title'
                }`}
                title={`${v.name} - ${v.smallCaps} small caps tracked`}
              >
                <span aria-hidden>{v.emoji}</span> {v.name}
                <span className={isSel ? 'text-positive' : 'text-ink-dim'}>{v.smallCaps}</span>
              </button>
            );
          })}
        </div>
        <button
          type="button"
          aria-expanded={expanded}
          aria-controls="small-cap-chain-map"
          onClick={() => setExpanded((open) => !open)}
          className="mt-2 inline-flex min-h-11 items-center rounded-cell border border-line-strong bg-panel px-3 text-xs text-ink-title hover:border-line-hair"
        >
          {expanded ? 'Hide value chain' : `Show ${chain?.themeName ?? 'selected'} value chain`}
        </button>
      </div>

      {expanded && (
        <div id="small-cap-chain-map">
          {focused ? (
            <ValueChainMap chain={focused} />
          ) : (
            <section className="terminal-panel rounded-panel p-3">
              <p className="text-[11px] max-md:text-xs text-ink-2">No chain is mapped for this vertical yet.</p>
            </section>
          )}
        </div>
      )}
    </section>
  );
}
