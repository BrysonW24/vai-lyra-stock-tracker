import { describe, expect, it } from 'vitest';
import contract from '../../../../contracts/world/instruments.json';
import { BOARD_INSTRUMENTS, WORLD_INSTRUMENTS } from '../instruments';

const indices = WORLD_INSTRUMENTS.filter((i) => i.kind === 'index');

describe('indices by continent', () => {
  it('puts every index on a continent', () => {
    for (const index of indices) expect(['australia', 'americas', 'europe', 'asia'], index.symbol).toContain(index.continent);
  });

  it('features at most two per continent, and at least one', () => {
    for (const continent of ['australia', 'americas', 'europe', 'asia']) {
      const featured = indices.filter((i) => i.continent === continent && i.featured);
      expect(featured.length, continent).toBeGreaterThan(0);
      expect(featured.length, continent).toBeLessThanOrEqual(2);
    }
  });

  it('reads Canada, Brazil, Mexico and New Zealand with market hours, off the regional board', () => {
    for (const symbol of ['^GSPTSE', '^BVSP', '^MXX', '^NZ50']) {
      const index = indices.find((i) => i.symbol === symbol)!;
      expect(contract.markets).toHaveProperty(index.exchange!);
      expect(BOARD_INSTRUMENTS.map((i) => i.symbol)).not.toContain(symbol);
    }
  });
});
