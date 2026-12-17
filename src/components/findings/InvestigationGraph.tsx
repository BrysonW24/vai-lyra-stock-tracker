'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { buildInvestigationGraph, NODE_COLOR, type GraphNode } from '@/lib/findings/graph';
import type { DrawerStackItem, DrawerType, Entity, Finding } from '@/lib/findings/types';
import { encodeStack, parseStack } from '@/lib/findings/stack';
import { GroupLabel, ListCard, Notice, SourceLine } from '@/components/ScreenKit';
import { Chips } from '@/components/ScreenKitForms';
import { InvestigationDrawerStack } from './InvestigationDrawerStack';

/**
 * The /graph surface - one explorable relationship map across every finding. Shared nodes collapse,
 * so the map shows what the per-finding drawer cannot: which names sit on the same bottleneck, theme
 * or buyer. Tap any node to open its drawer (reusing the investigation drawer stack against a merged
 * synthetic finding) and walk its connections + evidence; the drawer state is URL-persisted (?inv=)
 * so a graph investigation is shareable and survives reload. Deterministic layout, deterministic data.
 */

function drawerTypeForEntity(type: Entity['type']): DrawerType {
  if (type === 'company') return 'company';
  if (type === 'theme') return 'theme';
  if (type === 'supply_chain_node') return 'supply_chain_node';
  if (type === 'investor') return 'investor';
  return 'company';
}

/** What each kind of node is called beside its name in the phone list. */
const TYPE_LABEL: Record<Entity['type'], string> = {
  company: 'Company',
  theme: 'Theme',
  supply_chain_node: 'Bottleneck',
  commodity: 'Commodity',
  government_agency: 'Agency',
  investor: 'Investor',
  contract: 'Contract',
  patent: 'Patent',
  filing: 'Filing',
};

/** Aim a little above the 12px painted minimum: SVG layout can settle a fraction narrower. */
const LABEL_PX = 12.25;

/** A whole name on as many short lines as it needs; a name is never cut. */
export function wrapLabel(name: string, max = 18): string[] {
  const lines: string[] = [];
  for (const word of name.split(/\s+/).filter(Boolean)) {
    const last = lines[lines.length - 1];
    if (last !== undefined && `${last} ${word}`.length <= max) lines[lines.length - 1] = `${last} ${word}`;
    else lines.push(word);
  }
  return lines.length ? lines : [name];
}

/** The same kinds, in the plural, for the filter chips. */
const TYPE_PLURAL: Partial<Record<Entity['type'], string>> = {
  company: 'Companies',
  theme: 'Themes',
  supply_chain_node: 'Bottlenecks',
  government_agency: 'Agencies',
  investor: 'Investors',
  commodity: 'Commodities',
};

const LEGEND: { type: Entity['type']; label: string }[] = [
  { type: 'company', label: 'Company' },
  { type: 'theme', label: 'Theme' },
  { type: 'supply_chain_node', label: 'Bottleneck' },
  { type: 'government_agency', label: 'Agency' },
];

export function InvestigationGraph({ findings }: { findings?: Finding[] }) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();

  // Build from live findings, but ONLY use them if they actually produce nodes - a graph with no
  // company/theme/bottleneck nodes would render as a blank canvas. Otherwise fall back to the demo map
  // so the surface is never empty (and is honestly labelled below).
  const { graph, isLive } = useMemo(() => {
    if (findings && findings.length) {
      const live = buildInvestigationGraph(findings);
      if (live.nodes.length > 0) return { graph: live, isLive: true };
    }
    return { graph: buildInvestigationGraph(), isLive: false };
  }, [findings]);
  const [category, setCategory] = useState('all');
  const [hovered, setHovered] = useState<string | null>(null);

  // The drawing is fitted to its box, so it never scrolls sideways. Its type is sized in the
  // drawing's own units, which paint smaller as the drawing shrinks: measure the drawing and size the
  // type so a label still paints at 11px. Until measured (and where it is hidden), one unit is 1px.
  const drawing = useRef<SVGSVGElement | null>(null);
  const [paintedWidth, setPaintedWidth] = useState(0);
  useEffect(() => {
    const svg = drawing.current;
    if (!svg) return;
    const measure = () => setPaintedWidth(svg.getBoundingClientRect().width);
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(measure);
    observer.observe(svg);
    return () => observer.disconnect();
  }, []);
  const pxPerUnit = (paintedWidth || 760) / graph.width;
  const labelSize = Math.max(LABEL_PX, Math.ceil((LABEL_PX / pxPerUnit) * 100) / 100);

  const stack = useMemo(() => parseStack(params.get('inv')), [params]);
  const selectedId = stack.length ? stack[stack.length - 1].id : null;
  const active = hovered ?? selectedId;

  const setStack = useCallback(
    (next: DrawerStackItem[]) => {
      const qs = next.length ? `?inv=${encodeURIComponent(encodeStack(next))}` : '';
      router.push(`${pathname}${qs}`, { scroll: false });
    },
    [router, pathname],
  );

  const openNode = useCallback(
    (n: GraphNode) => setStack([{ type: drawerTypeForEntity(n.type), id: n.id, title: n.name }]),
    [setStack],
  );
  const push = useCallback((item: DrawerStackItem) => setStack([...stack, item]), [setStack, stack]);
  const back = useCallback(() => setStack(stack.slice(0, -1)), [setStack, stack]);
  const close = useCallback(() => setStack([]), [setStack]);

  // Title the stack from the merged finding so the breadcrumb reads names, not ids.
  const titledStack = useMemo(
    () =>
      stack.map((item) => {
        const ent = graph.merged.entities.find((e) => e.id === item.id);
        const ev = graph.merged.evidence.find((e) => e.id === item.id);
        return { ...item, title: ent?.name ?? ev?.sourceName ?? item.id };
      }),
    [stack, graph.merged],
  );

  const nodeById = useMemo(() => new Map(graph.nodes.map((n) => [n.id, n])), [graph.nodes]);
  // The phone list: every node, the most connected first within its ring, with the names it links to.
  const listed = useMemo(
    () =>
      [...graph.nodes]
        .sort((a, b) => a.tier - b.tier || b.degree - a.degree || a.name.localeCompare(b.name))
        .map((node) => ({
          node,
          links: Array.from(
            new Set(
              graph.edges
                .filter((edge) => edge.from === node.id || edge.to === node.id)
                .map((edge) => nodeById.get(edge.from === node.id ? edge.to : edge.from)?.name)
                .filter((name): name is string => Boolean(name)),
            ),
          ),
        })),
    [graph.nodes, graph.edges, nodeById],
  );
  const selectedNode = selectedId ? listed.find(({ node }) => node.id === selectedId) : undefined;
  const isEdgeActive = (from: string, to: string) => active != null && (active === from || active === to);

  return (
    <div className="space-y-3 pb-28 xl:pb-6">
      {isLive ? (
        <p className="text-sub text-positive">Live - built from your findings</p>
      ) : (
        <Notice kind="caution" headline="Example map." lines={['Built from example findings.', 'Live findings fill this in as the scanner surfaces setups.']} />
      )}
      <div className="sm:hidden">
        <Chips
          label="Show connections by type"
          value={category}
          onChange={setCategory}
          options={[
            { value: 'all', label: `All ${listed.length}` },
            ...[...new Set(listed.map(({ node }) => node.type))].map((type) => ({
              value: type,
              label: `${TYPE_PLURAL[type] ?? TYPE_LABEL[type]} ${listed.filter(({ node }) => node.type === type).length}`,
            })),
          ]}
        />
      </div>
      {/* A phone gets every node as a list: the drawing would be a sliver of itself at this width. */}
      <ul className="terminal-panel divide-y divide-line rounded-panel sm:hidden" aria-label="Everything on the investigation map">
        {listed.filter(({ node }) => category === 'all' || node.type === category).map(({ node, links }) => (
          <li key={node.id}>
            <button
              type="button"
              data-node-row={node.id}
              onClick={() => openNode(node)}
              className="flex min-h-[44px] w-full items-start gap-3 px-3 py-2.5 text-left"
            >
              <span aria-hidden className="mt-1.5 inline-block h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: NODE_COLOR[node.type] ?? 'var(--lyra-ink-3)' }} />
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-medium text-ink-title">
                  {node.name}
                  {node.type === 'company' && node.ref && node.ref !== node.name ? ` (${node.ref})` : ''}
                </span>
                <span className="block text-xs leading-snug text-ink-3">
                  {TYPE_LABEL[node.type] ?? 'Source'}. {links.length ? `Linked to ${links.join(', ')}.` : 'No links yet.'}
                </span>
              </span>
            </button>
          </li>
        ))}
      </ul>

      <div className="terminal-panel hidden rounded-panel p-2 sm:block" data-graph-card>
        <svg
          ref={drawing}
          viewBox={`0 0 ${graph.width} ${graph.height}`}
          // Fitted to the card, never wider than it and never wider than its own 760 units.
          className="mx-auto block h-auto w-full max-w-[760px]"
          role="img"
          aria-label="Investigation relationship graph"
        >
          {/* edges */}
          {graph.edges.map((e, i) => {
            const a = nodeById.get(e.from);
            const b = nodeById.get(e.to);
            if (!a || !b) return null;
            const act = isEdgeActive(e.from, e.to);
            const mx = (a.x + b.x) / 2;
            const my = (a.y + b.y) / 2;
            return (
              <g key={`${e.from}-${e.to}-${e.relationshipType}-${i}`}>
                <line
                  x1={a.x}
                  y1={a.y}
                  x2={b.x}
                  y2={b.y}
                  className={act ? 'stroke-blue-focus' : 'stroke-ink-3'}
                  strokeWidth={act ? 1.8 : 1}
                  strokeOpacity={active && !act ? 0.25 : act ? 1 : 0.75}
                />
                {act && (
                  <text x={mx} y={my - 3} textAnchor="middle" className="fill-ink-3" style={{ fontSize: labelSize }}>
                    {e.relationshipType.replace(/_/g, ' ')}
                  </text>
                )}
              </g>
            );
          })}

          {/* nodes */}
          {graph.nodes.map((n) => {
            // Only a company carries a ticker worth printing in its circle; a theme's ref is an id.
            const ticker = n.type === 'company' ? n.ref : undefined;
            // Wide enough for a ticker at the size the type is drawn at.
            const r = Math.max(Math.min(30, 15 + n.degree * 3), ticker ? labelSize * 1.35 : 0);
            const color = NODE_COLOR[n.type] ?? 'var(--lyra-ink-3)';
            const dim = active != null && active !== n.id && !graph.edges.some((e) => (e.from === active && e.to === n.id) || (e.to === active && e.from === n.id));
            return (
              <g
                key={n.id}
                data-node={n.id}
                transform={`translate(${n.x} ${n.y})`}
                onClick={() => openNode(n)}
                onMouseEnter={() => setHovered(n.id)}
                onMouseLeave={() => setHovered(null)}
                style={{ cursor: 'pointer', opacity: dim ? 0.4 : 1 }}
              >
                <circle r={r} className="fill-chrome" style={{ stroke: color }} strokeWidth={n.id === selectedId ? 3 : 1.6} />
                {ticker && (
                  <text textAnchor="middle" dy="0.32em" style={{ fill: color, fontSize: labelSize, fontWeight: 600 }}>
                    {ticker}
                  </text>
                )}
                <text textAnchor="middle" y={r + labelSize + 1} className="fill-ink-2" style={{ fontSize: labelSize }}>
                  {wrapLabel(n.name).map((line, lineIndex) => (
                    <tspan key={lineIndex} x={0} dy={lineIndex === 0 ? 0 : labelSize * 1.15}>
                      {line}
                    </tspan>
                  ))}
                </text>
              </g>
            );
          })}
        </svg>
      </div>

      <div className="terminal-panel-soft flex flex-wrap items-center gap-3 rounded-panel px-3 py-2">
        {LEGEND.map((l) => (
          <span key={l.type} className="flex items-center gap-1.5 text-xs text-ink-3">
            <span className="inline-block h-2 w-2 rounded-full" style={{ background: NODE_COLOR[l.type] }} />
            {l.label}
          </span>
        ))}
        <span className="text-xs text-ink-3 sm:hidden">Tap a name to investigate.</span>
        <span className="hidden text-xs text-ink-3 sm:inline">Tap a node to investigate - bigger = more connected.</span>
      </div>

      {selectedNode && (
        <>
          <GroupLabel>Selected</GroupLabel>
          <ListCard label="Selected name">
            <li className="py-3">
              <span className="block text-body font-semibold text-ink">
                {selectedNode.node.name}
                {selectedNode.node.type === 'company' && selectedNode.node.ref && selectedNode.node.ref !== selectedNode.node.name ? ` (${selectedNode.node.ref})` : ''}
              </span>
              <span className="block text-xs text-ink-3">{TYPE_LABEL[selectedNode.node.type] ?? 'Source'}</span>
              <span className="mt-1 block text-sub text-ink-2">
                {selectedNode.links.length
                  ? `Linked to ${selectedNode.links.length}: ${selectedNode.links.join(', ')}.`
                  : 'No links yet.'}
              </span>
            </li>
          </ListCard>
        </>
      )}
      <SourceLine words={isLive ? 'Drawn from your findings.' : 'Drawn from example findings.'} />

      <InvestigationDrawerStack finding={graph.merged} stack={titledStack} onPush={push} onBack={back} onClose={close} mapLink={false} example={!isLive} />
    </div>
  );
}
