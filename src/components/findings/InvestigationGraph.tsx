'use client';

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { Building2, Landmark, Package, ScrollText, TrendingUp, Users, Zap, type LucideIcon } from 'lucide-react';
import { buildInvestigationGraph, NODE_COLOR, type GraphNode, type InvestigationGraph as Graph } from '@/lib/findings/graph';
import { LABEL_PX, byLinks, layoutMap, linkedTo } from '@/lib/findings/map-layout';
import type { DrawerStackItem, DrawerType, Entity, Finding } from '@/lib/findings/types';
import { openInAddress, parseStack } from '@/lib/findings/stack';
import { Action, GroupLabel, HeadlineFigure, ListCard, Notice, PlainRow, SourceLine, TickerRow } from '@/components/ScreenKit';
import { Chips, OpeningRow, PageHeader } from '@/components/ScreenKitForms';
import { InvestigationDrawerStack } from './InvestigationDrawerStack';
import { MostLinked, mostLinked } from './MostLinked';

/**
 * The connections map as explore-graph.html draws it: one map of every name across the findings, so a reader
 * sees which names share a bottleneck, a theme or a buyer. A tap on the map puts that name under it; its row
 * opens the name on its own screen, with a row for each link. A link opens the investigation drawer, where its
 * evidence is. What is open is in the address (?inv=), so it can be shared and survives a reload.
 */

function drawerTypeForEntity(type: Entity['type']): DrawerType {
  if (type === 'company') return 'company';
  if (type === 'theme') return 'theme';
  if (type === 'supply_chain_node') return 'supply_chain_node';
  if (type === 'investor') return 'investor';
  return 'company';
}

/** What each kind of name is called, one and several, and its tile. */
const KIND: Record<Entity['type'], { one: string; many: string; icon: LucideIcon }> = {
  company: { one: 'Company', many: 'Companies', icon: Building2 },
  theme: { one: 'Theme', many: 'Themes', icon: TrendingUp },
  supply_chain_node: { one: 'Bottleneck', many: 'Bottlenecks', icon: Zap },
  government_agency: { one: 'Agency', many: 'Agencies', icon: Landmark },
  investor: { one: 'Investor', many: 'Investors', icon: Users },
  commodity: { one: 'Commodity', many: 'Commodities', icon: Package },
  contract: { one: 'Contract', many: 'Contracts', icon: ScrollText },
  patent: { one: 'Patent', many: 'Patents', icon: ScrollText },
  filing: { one: 'Filing', many: 'Filings', icon: ScrollText },
};

/** The order of the kinds in the chips and in a sentence. Any other kind follows. */
const ORDER = Object.keys(KIND) as Entity['type'][];

/** Joins a list as a sentence does: "a theme, a bottleneck and an agency". */
const listed = (words: string[]) => (words.length > 1 ? `${words.slice(0, -1).join(', ')} and ${words[words.length - 1]}` : words[0] ?? '');

/** What a name links to, by kind: "a theme, a bottleneck and an agency", "3 companies and a theme". */
function kindsOf(links: GraphNode[]): string {
  return listed(
    ORDER.flatMap((type) => {
      const count = links.filter((node) => node.type === type).length;
      const one = KIND[type].one.toLowerCase();
      if (!count) return [];
      return [count > 1 ? `${count} ${KIND[type].many.toLowerCase()}` : `${/^[aeiou]/.test(one) ? 'an' : 'a'} ${one}`];
    }),
  );
}

/** "4 companies", "1 company": what a name links to when it is all one kind, else null. */
function oneKind(links: GraphNode[]): { count: string; all: string } | null {
  const [first] = links;
  if (!first || links.some((node) => node.type !== first.type)) return null;
  const { one, many } = KIND[first.type];
  return links.length === 1 ? { count: `1 ${one.toLowerCase()}`, all: one } : { count: `${links.length} ${many.toLowerCase()}`, all: `All ${many.toLowerCase()}` };
}

const upperFirst = (words: string) => words.charAt(0).toUpperCase() + words.slice(1);

/** A company's ticker. Any other kind's `ref` is an id, which a reader never sees. */
const tickerOf = (node: GraphNode) => (node.type === 'company' ? node.ref : undefined);

/** "12 Dec", the Sydney day of the newest finding the map counts; null when none carries a time. */
export function newestFindingDay(findings: Finding[]): string | null {
  const newest = findings.map((finding) => Date.parse(finding.createdAt)).filter((at) => Number.isFinite(at)).sort((a, b) => a - b).pop();
  return newest === undefined ? null : new Date(newest).toLocaleDateString('en-AU', { day: 'numeric', month: 'short', timeZone: 'Australia/Sydney' });
}

/** The map itself. Every name on it is a button, as large as its own space. */
function NameMap({ graph, kind, selected, onSelect }: { graph: Graph; kind: string; selected: GraphNode; onSelect: (node: GraphNode) => void }) {
  // One unit of the drawing is one pixel, so it is laid out for the width it is given. 311 is a 375 phone's.
  const drawing = useRef<SVGSVGElement | null>(null);
  const [width, setWidth] = useState(311);
  useEffect(() => {
    const svg = drawing.current;
    if (!svg) return;
    const measure = () => setWidth(Math.round(svg.getBoundingClientRect().width) || 311);
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(measure);
    observer.observe(svg);
    return () => observer.disconnect();
  }, []);
  const map = useMemo(() => layoutMap(graph.nodes, graph.edges, selected.id, width), [graph, selected.id, width]);
  const at = new Map(map.names.map((name) => [name.node.id, name]));
  const reach = Math.max(0, ...map.names.map((name) => name.r));
  const press = (event: KeyboardEvent, node: GraphNode) => {
    if (event.key !== 'Enter' && event.key !== ' ') return;
    event.preventDefault();
    onSelect(node);
  };

  return (
    <div className="terminal-panel rounded-panel p-[16px]" data-graph-card>
      <svg ref={drawing} viewBox={`0 0 ${map.width} ${map.height}`} className="block h-auto w-full overflow-visible" role="group" aria-label="Map of how the names connect">
        {map.edges.map((edge) => {
          const from = at.get(edge.from);
          const to = at.get(edge.to);
          return from && to ? (
            <line key={`${edge.from}-${edge.to}-${edge.relationshipType}`} x1={from.x} y1={from.y} x2={to.x} y2={to.y} className="stroke-line-strong" strokeWidth={1.5} />
          ) : null;
        })}
        {map.names.map(({ node, x, y, r, lines }) => {
          const color = NODE_COLOR[node.type] ?? 'var(--lyra-ink-3)';
          const chosen = node.id === selected.id;
          // A kind that is not the chip's fades its ring only: its name can still be read, and tapped.
          const faded = kind !== 'all' && node.type !== kind;
          const ink = kind === 'all' ? 'fill-ink-2' : faded ? 'fill-ink-3' : 'fill-ink';
          return (
            <g
              key={node.id}
              data-node={node.id}
              transform={`translate(${x} ${y})`}
              role="button"
              tabIndex={0}
              aria-pressed={chosen}
              aria-label={`${node.name}, ${KIND[node.type].one.toLowerCase()}`}
              onClick={() => onSelect(node)}
              onKeyDown={(event) => press(event, node)}
              className="group cursor-pointer outline-none"
              data-faded={faded || undefined}
            >
              <rect
                x={-map.cell.width / 2 + 2}
                y={-reach - 2}
                width={map.cell.width - 4}
                height={map.cell.height}
                rx={8}
                className="fill-transparent stroke-transparent group-focus-visible:stroke-blue-focus"
                strokeWidth={2}
              />
              {/* The card's own colour first and never faded, so a line does not show through the ring. */}
              <circle r={r} className="fill-panel" />
              <circle r={r} style={{ fill: color, stroke: color }} fillOpacity={0.14} strokeWidth={chosen ? 3 : 1.5} opacity={faded ? 0.35 : 1} />
              <text textAnchor="middle" y={r + LABEL_PX + 1} className={`${ink} stroke-panel`} strokeWidth={4} strokeLinejoin="round" style={{ fontSize: LABEL_PX, paintOrder: 'stroke' }}>
                {lines.map((line, index) => (
                  <tspan key={index} x={0} dy={index ? 14 : 0}>
                    {line}
                  </tspan>
                ))}
              </text>
            </g>
          );
        })}
      </svg>
      {map.whole ? null : (
        <p className="mt-[8px] text-small text-ink-3">
          <span className="block">{selected.name} and the names it links to.</span>{' '}
          <span className="block">Every other name is in the list below.</span>
        </p>
      )}
    </div>
  );
}

export function InvestigationGraph({ findings, industries = {} }: {
  findings?: Finding[];
  /** Industry by ticker, from the scan list, for a company's second line. */
  industries?: Record<string, string>;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();

  // Live findings only where they give at least one name: a map of nothing would be a blank card. Otherwise
  // the example map, which says so on every screen.
  const { graph, isLive } = useMemo(() => {
    if (findings && findings.length) {
      const live = buildInvestigationGraph(findings);
      if (live.nodes.length > 0) return { graph: live, isLive: true };
    }
    return { graph: buildInvestigationGraph(), isLive: false };
  }, [findings]);
  const [kind, setKind] = useState('all');
  const [picked, setPicked] = useState<string | null>(null);

  const inv = params.get('inv');
  const stack = useMemo(() => parseStack(inv), [inv]);
  const opened = stack.length ? graph.nodes.find((node) => node.id === stack[0].id) : undefined;
  // The opened name is the page; anything past it is a layer of the drawer.
  const layers = opened ? stack.slice(1) : stack;

  const toTop = useRef(false);
  const go = useCallback(
    (next: DrawerStackItem[], scroll = false) => {
      toTop.current = scroll;
      openInAddress(pathname, next);
    },
    [pathname],
  );
  // Once the address has changed and the new screen is drawn, never on a redraw before it: the old one must not jump.
  useLayoutEffect(() => {
    if (!toTop.current) return;
    toTop.current = false;
    // At once: the page's own smooth scrolling would slide the new screen up from where the reader was.
    document.documentElement.scrollTo?.({ top: 0, behavior: 'instant' });
  }, [inv]);
  const push = useCallback((item: DrawerStackItem) => go([...stack, item]), [go, stack]);
  const back = useCallback(() => go(stack.slice(0, -1)), [go, stack]);
  const close = useCallback(() => go(opened ? stack.slice(0, 1) : []), [go, opened, stack]);
  const itemFor = (node: GraphNode): DrawerStackItem => ({ type: drawerTypeForEntity(node.type), id: node.id, title: node.name });
  const open = (node: GraphNode) => {
    setPicked(node.id);
    go([itemFor(node)], true);
  };

  // The drawer's breadcrumb reads names, not ids.
  const titled = useMemo(
    () =>
      layers.map((item) => {
        const entity = graph.merged.entities.find((e) => e.id === item.id);
        const evidence = graph.merged.evidence.find((e) => e.id === item.id);
        return { ...item, title: entity?.name ?? evidence?.sourceName ?? item.id };
      }),
    [layers, graph.merged],
  );

  // An opened name takes the page's place, so focus goes to its top, where the row that opened it is gone.
  // Not when a shared link opens the drawer over it as well: the drawer keeps the focus.
  const screen = useRef<HTMLDivElement>(null);
  const openedId = opened?.id;
  useEffect(() => {
    if (openedId && !screen.current?.querySelector('[role="dialog"]')) screen.current?.focus({ preventScroll: true });
  }, [openedId]);

  const newestDay = isLive ? newestFindingDay(findings ?? []) : null;
  const example = isLive ? null : <Notice kind="caution" headline="Example map." lines={['Built from example findings.']} />;
  const drawer = <InvestigationDrawerStack finding={graph.merged} stack={titled} onPush={push} onBack={back} onClose={close} mapLink={false} example={!isLive} />;
  /** "Example Orbital Co · Space", or the kind where Lyra holds no industry. */
  const about = (node: GraphNode) => industries[tickerOf(node) ?? ''] ?? KIND[node.type].one;

  if (opened) {
    // In the order the card above them says: "A theme, a bottleneck and an agency".
    const links = linkedTo(opened.id, graph.nodes, graph.edges).sort((a, b) => ORDER.indexOf(a.type) - ORDER.indexOf(b.type));
    const evidence = graph.merged.evidence.filter((item) => item.linkedEntityIds.includes(opened.id));
    const ticker = tickerOf(opened);
    /** "Bottleneck · shared with Example Imaging Co": the other companies on the same link. */
    const linkWords = (node: GraphNode) => {
      if (node.type === 'company') return [tickerOf(node), about(node)].filter((word) => word && word !== node.name).join(' · ');
      const others = linkedTo(node.id, graph.nodes, graph.edges).filter((other) => other.type === 'company' && other.id !== opened.id).map((other) => other.name);
      const named = others.length > 3 ? [...others.slice(0, 2), `${others.length - 2} more`] : others;
      return [KIND[node.type].one, named.length ? `shared with ${listed(named)}` : ''].filter(Boolean).join(' · ');
    };
    return (
      <div ref={screen} tabIndex={-1} className="space-y-[12px] outline-none">
        <PageHeader title={opened.name} sub={[ticker !== opened.name ? ticker : '', about(opened)].filter(Boolean).join(' · ')} onBack={() => go([], true)} />
        {example}
        <div className="terminal-panel rounded-panel p-[16px]">
          <HeadlineFigure label="Links" value={String(links.length)} note={links.length ? oneKind(links)?.all ?? upperFirst(kindsOf(links)) : 'No links yet'} />
        </div>
        {links.length > 0 && (
          <ListCard label={`What ${opened.name} links to`}>
            {links.map((node) => (
              <PlainRow key={node.id} icon={KIND[node.type].icon} group="research" name={node.name} second={linkWords(node)} onClick={() => push(itemFor(node))} chevron />
            ))}
          </ListCard>
        )}
        {/* An example's ticker is made up, so there is no page to open. */}
        {isLive && ticker ? (
          // A tap, not a link: a link would send the name in a web address before the reader chose it.
          <Action quiet wide onClick={() => router.push(`/tickers/${ticker}`)}>{`Open ${ticker}`}</Action>
        ) : null}
        {/* Not in the drawing: what Lyra holds on the name itself, one tap deeper. */}
        {opened.summary || opened.facts?.length || evidence.length ? (
          <ListCard label={`More about ${opened.name}`}>
            {opened.summary || opened.facts?.length ? (
              <OpeningRow name="In short">
                {opened.summary ? <p>{opened.summary}</p> : null}
                {opened.facts?.map((fact) => (
                  <p key={fact.label} className="mt-1">
                    <span className="font-semibold text-ink">{fact.label}: </span>
                    {fact.value}
                  </p>
                ))}
              </OpeningRow>
            ) : null}
            {evidence.length ? (
              <OpeningRow name="Evidence" second={`${evidence.length} ${evidence.length === 1 ? 'record' : 'records'}`}>
                <ul>
                  {evidence.map((item) => (
                    <PlainRow key={item.id} name={item.sourceName} second={`${upperFirst(item.confidence)} confidence`} onClick={() => push({ type: 'evidence', id: item.id, title: item.sourceName })} chevron />
                  ))}
                </ul>
              </OpeningRow>
            ) : null}
          </ListCard>
        ) : null}
        <SourceLine words={['Each link comes from a finding; open one to see its evidence', newestDay ? `Newest finding ${newestDay}` : ''].filter(Boolean).join(' · ')} />
        {drawer}
      </div>
    );
  }

  const ranked = [...graph.nodes].sort(byLinks);
  const kinds = ORDER.filter((type) => ranked.some((node) => node.type === type));
  const inKind = ranked.filter((node) => kind === 'all' || node.type === kind);
  // Until a name is tapped it is the most linked one, as drawn.
  const selected = inKind.find((node) => node.id === picked) ?? inKind[0] ?? ranked[0];
  const links = linkedTo(selected.id, graph.nodes, graph.edges);
  const linked = links.length ? `Linked to ${oneKind(links)?.count ?? `${links.length}: ${kindsOf(links)}`}.` : 'No links yet.';
  const symbol = tickerOf(selected);

  return (
    <div className="space-y-[12px]">
      <PageHeader title="Connections map" sub="How the names connect" />
      {/* The finding leads (v3 review, money screens, 5). The chips stay above the map: a large map is drawn again at a
          new height when a chip is picked, and chips under it would move from under the finger. */}
      <MostLinked {...mostLinked(ranked.map((node) => ({ name: node.name, links: linkedTo(node.id, graph.nodes, graph.edges).length })))} example={!isLive} newest={newestDay} />
      {example}
      <Chips
        label="Show names by kind"
        value={kind}
        onChange={(next) => {
          setKind(next);
          setPicked(null);
        }}
        options={[{ value: 'all', label: `All ${ranked.length}` }, ...kinds.map((type) => ({ value: type as string, label: KIND[type].many }))]}
      />
      <NameMap
        graph={graph}
        kind={kind}
        selected={selected}
        onSelect={(node) => {
          // A faded name can still be tapped: the chips go back to All so it is not hidden by its own choice.
          if (kind !== 'all' && node.type !== kind) setKind('all');
          setPicked(node.id);
        }}
      />
      <GroupLabel>Selected</GroupLabel>
      <ListCard label="Selected name" foot={[linked]}>
        {symbol ? (
          <TickerRow symbol={symbol} company={[selected.name !== symbol ? selected.name : '', about(selected)].filter(Boolean).join(' · ')} onOpen={() => open(selected)} />
        ) : (
          <PlainRow icon={KIND[selected.type].icon} group="research" name={selected.name} second={KIND[selected.type].one} onClick={() => open(selected)} chevron />
        )}
      </ListCard>
      {/* Not in the drawing: every name in words, one tap deeper, for a map too large to show whole. */}
      <ListCard label="Every name">
        <OpeningRow name="Every name" second={inKind.length === 1 ? '1 name' : `${inKind.length} names, the most linked first`}>
          <ul aria-label="Every name on the map">
            {inKind.map((node) => {
              const names = linkedTo(node.id, graph.nodes, graph.edges).map((other) => other.name);
              const ref = tickerOf(node);
              return (
                <PlainRow
                  key={node.id}
                  name={ref && ref !== node.name ? `${node.name} (${ref})` : node.name}
                  second={`${KIND[node.type].one}. ${names.length ? `Linked to ${listed(names)}.` : 'No links yet.'}`}
                  onClick={() => open(node)}
                  chevron
                />
              );
            })}
          </ul>
        </OpeningRow>
      </ListCard>
      <SourceLine words={isLive ? 'Drawn from your findings' : 'Drawn from example findings'} />
      {drawer}
    </div>
  );
}
