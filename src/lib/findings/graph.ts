/**
 * Investigation graph - the deep-investigation surface.  [Phase 3]
 *
 * Merges every finding's entities, relationships and evidence into ONE deduplicated, explorable
 * relationship map. Shared nodes (a supply-chain bottleneck two companies both touch, a theme several
 * names sit under) collapse to a single node, so the graph reveals the connective tissue the
 * per-finding drawer cannot: "these three names all depend on the same bottleneck."
 *
 * Where each name is drawn is map-layout.ts's job, since it depends on how wide the screen is.
 * The graph owns no numbers it did not receive; it composes existing Finding data into a `merged`
 * synthetic Finding that the existing drawer stack resolves against (connections + linked evidence).
 */
import type { Entity, EvidenceItem, Finding, Relationship } from './types';
import { DEMO_FINDINGS } from './demo-findings';

export interface GraphNode extends Entity {
  /** Number of edges touching this node - drives size + ranking. */
  degree: number;
}

export interface GraphEdge {
  from: string;
  to: string;
  relationshipType: Relationship['relationshipType'];
  confidence: number;
  evidenceIds: string[];
}

export interface InvestigationGraph {
  nodes: GraphNode[];
  edges: GraphEdge[];
  /** Synthetic Finding carrying every entity / relationship / evidence so the drawer resolves the whole graph. */
  merged: Finding;
}

/**
 * Build the merged investigation graph from findings (demo by default; pass live findings later).
 * Pure + deterministic.
 */
export function buildInvestigationGraph(findings: Finding[] = DEMO_FINDINGS): InvestigationGraph {
  // 1. Dedup entities by id (first definition wins - they are stable references).
  const entityMap = new Map<string, Entity>();
  for (const f of findings) for (const e of f.entities) if (!entityMap.has(e.id)) entityMap.set(e.id, e);

  // 2. Dedup directed relationships by from|to|type; merge evidence + keep the strongest confidence.
  const edgeMap = new Map<string, GraphEdge>();
  for (const f of findings) {
    for (const r of f.relationships) {
      if (!entityMap.has(r.fromEntityId) || !entityMap.has(r.toEntityId)) continue;
      const key = `${r.fromEntityId}|${r.toEntityId}|${r.relationshipType}`;
      const existing = edgeMap.get(key);
      if (existing) {
        existing.evidenceIds = Array.from(new Set([...existing.evidenceIds, ...r.evidenceIds]));
        existing.confidence = Math.max(existing.confidence, r.confidence);
      } else {
        edgeMap.set(key, {
          from: r.fromEntityId,
          to: r.toEntityId,
          relationshipType: r.relationshipType,
          confidence: r.confidence,
          evidenceIds: [...r.evidenceIds],
        });
      }
    }
  }
  const edges = Array.from(edgeMap.values());

  // 3. Degree.
  const degree = new Map<string, number>();
  for (const e of edges) {
    degree.set(e.from, (degree.get(e.from) ?? 0) + 1);
    degree.set(e.to, (degree.get(e.to) ?? 0) + 1);
  }

  const nodes: GraphNode[] = Array.from(entityMap.values()).map((entity) => ({ ...entity, degree: degree.get(entity.id) ?? 0 }));

  // 4. Merged synthetic finding - every entity, every deduped relationship, every unique evidence
  //    item, so the existing drawer resolves connections + linked evidence across the whole graph.
  const evidenceMap = new Map<string, EvidenceItem>();
  for (const f of findings) for (const ev of f.evidence) if (!evidenceMap.has(ev.id)) evidenceMap.set(ev.id, ev);

  const merged: Finding = {
    id: 'investigation-graph',
    type: 'theme_breakout',
    title: 'Investigation graph',
    summary: 'The connective tissue across every finding - shared themes, bottlenecks, agencies and peers.',
    state: 'Monitor',
    scores: { total: 0 },
    whySurfaced: [],
    evidence: Array.from(evidenceMap.values()),
    entities: Array.from(entityMap.values()),
    relationships: edges.map((e) => ({
      fromEntityId: e.from,
      toEntityId: e.to,
      relationshipType: e.relationshipType,
      confidence: e.confidence,
      evidenceIds: e.evidenceIds,
    })),
    risks: [],
    timeline: [],
    actions: [],
    createdAt: '',
  };

  return { nodes, edges, merged };
}

/**
 * The two colour sets behind the --lyra-node-* tokens in src/styles/lyra-tokens.css (keep them in step).
 * The light set is each at least 4.5:1 on the light chrome (#eef2f7), so a ticker in a ring reads.
 */
export const NODE_PALETTE = {
  dark: { company: '#5bc8ff', theme: '#a78bfa', chain: '#43d18b', commodity: '#f3a33a', agency: '#f0758a', investor: '#60a5fa', other: '#8190a0' },
  light: { company: '#0a6a96', theme: '#6d4fd1', chain: '#1a7a4c', commodity: '#9a5b00', agency: '#b0304a', investor: '#1d5fc4', other: '#4f5e66' },
} as const;
/** Node colour by entity type: a theme token, so the light theme gets darker colours that read on it. */
export const NODE_COLOR: Record<Entity['type'], string> = {
  company: 'var(--lyra-node-company)',
  theme: 'var(--lyra-node-theme)',
  supply_chain_node: 'var(--lyra-node-chain)',
  commodity: 'var(--lyra-node-commodity)',
  government_agency: 'var(--lyra-node-agency)',
  investor: 'var(--lyra-node-investor)',
  contract: 'var(--lyra-node-other)',
  patent: 'var(--lyra-node-other)',
  filing: 'var(--lyra-node-other)',
};
