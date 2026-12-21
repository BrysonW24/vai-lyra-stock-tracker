/**
 * The connections map's layout: every label keeps its own space at any width, the map that fits never moves
 * when a name is tapped, and one that does not fit is the chosen name and the names it links to.
 */
import { describe, expect, it } from 'vitest';
import { buildInvestigationGraph, type GraphEdge, type GraphNode } from '../graph';
import { layoutMap, linkedTo, wrapLabel, type PlacedName } from '../map-layout';

const example = buildInvestigationGraph();

/** 48 made-up names in one web, the first few much more linked than the rest. */
const edges: GraphEdge[] = Array.from({ length: 47 }, (_, i) => ({ from: `n${i + 1}`, to: `n${((i + 1) * 7) % Math.min(i + 1, 9)}`, relationshipType: 'exposed_to', confidence: 1, evidenceIds: [] }));
const many: GraphNode[] = Array.from({ length: 48 }, (_, i) => ({
  id: `n${i}`,
  type: i % 4 ? 'company' : 'theme',
  name: ['Advanced packaging supply', 'Harbour Holdings', 'Rare earth separation and magnets', 'Grid'][i % 4],
  degree: edges.filter((edge) => edge.from === `n${i}` || edge.to === `n${i}`).length,
}));

/** What a name takes up: its circle, and its lines at 12px under it, 14px apart. */
const boxes = (name: PlacedName) => {
  const wide = Math.max(...name.lines.map((line) => line.length)) * 6.2;
  return { left: name.x - Math.max(wide / 2, name.r), right: name.x + Math.max(wide / 2, name.r), top: name.y - name.r, bottom: name.y + name.r + name.lines.length * 14 };
};
const overlap = (a: PlacedName, b: PlacedName) => {
  const [p, q] = [boxes(a), boxes(b)];
  return p.left < q.right && q.left < p.right && p.top < q.bottom && q.top < p.bottom;
};

describe('layoutMap', () => {
  it.each([
    ['the example on a 320 phone', example.nodes, example.edges, 256],
    ['the example on a 375 phone', example.nodes, example.edges, 311],
    ['the example at 1280', example.nodes, example.edges, 736],
    ['48 names on a 375 phone', many, edges, 311],
    ['48 names at 1280', many, edges, 736],
  ])('keeps every name inside the drawing and clear of the others: %s', (_, nodes, links, width) => {
    const map = layoutMap(nodes, links, null, width);
    expect(map.names.length).toBeGreaterThan(1);
    for (const name of map.names) {
      const box = boxes(name);
      expect(box.left).toBeGreaterThanOrEqual(0);
      expect(box.right).toBeLessThanOrEqual(width);
      expect(box.top).toBeGreaterThanOrEqual(0);
      expect(box.bottom).toBeLessThanOrEqual(map.height);
      for (const other of map.names) if (other !== name) expect(overlap(name, other), `${name.node.id} over ${other.node.id}`).toBe(false);
      // Its space is its tap area.
      expect(map.cell.width - 4).toBeGreaterThanOrEqual(44);
      expect(map.cell.height).toBeGreaterThanOrEqual(44);
    }
  });

  it('gives the same map for the same names, and does not move it when a name is chosen', () => {
    const map = layoutMap(example.nodes, example.edges, null, 311);
    expect(map.whole).toBe(true);
    expect(map.names).toHaveLength(example.nodes.length);
    expect(layoutMap(example.nodes, example.edges, example.nodes[3].id, 311)).toEqual(map);
  });

  it('draws the chosen name and its links where they do not all fit', () => {
    const chosen = many[2];
    const map = layoutMap(many, edges, chosen.id, 311);
    expect(map.whole).toBe(false);
    const links = linkedTo(chosen.id, many, edges).map((node) => node.id);
    expect(map.names.map((name) => name.node.id)).toContain(chosen.id);
    for (const name of map.names) if (name.node.id !== chosen.id) expect(links).toContain(name.node.id);
    expect(map.names.length).toBeLessThanOrEqual(15);
  });

  it('is empty, not broken, with no names', () => {
    expect(layoutMap([], [], null, 311)).toMatchObject({ names: [], edges: [], height: 0 });
  });
});

describe('wrapLabel', () => {
  it('wraps a long name onto short lines without dropping a word', () => {
    const name = 'Earth observation satellite imaging capacity';
    const lines = wrapLabel(name);
    expect(lines.length).toBeGreaterThan(1);
    expect(lines.join(' ')).toBe(name);
    for (const line of lines) expect(line.length <= 18 || !line.includes(' ')).toBe(true);
    expect(wrapLabel('NVDA')).toEqual(['NVDA']);
  });
});
