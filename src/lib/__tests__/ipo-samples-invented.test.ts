/** Sample listings never put made-up dates, prices or income on a real private company. */
import { describe, expect, it } from 'vitest';
import { getIpos } from '@/lib/ipos';

const REAL_PRIVATE = ['Stripe', 'Anthropic', 'Databricks', 'Canva', 'Revolut', 'Plaid', 'Discord', 'Chime', 'Cerebras', 'Wiz', 'Cohere', 'Genesys', 'Netskope', 'SpaceX'];

describe('sample IPO listings', () => {
  it('name no real company that is not a real listing', () => {
    for (const ipo of getIpos()) {
      expect(ipo.companyName, ipo.symbol).not.toMatch(/\(illustrative\)/i);
      for (const name of REAL_PRIVATE) expect(ipo.companyName.toLowerCase(), ipo.symbol).not.toContain(name.toLowerCase());
    }
  });
  it('keep the invented names marked, and none sits next to a real one', () => {
    const invented = getIpos().filter((i) => /\(demo\)/.test(i.companyName));
    expect(invented.length).toBeGreaterThanOrEqual(7);
    expect(invented.map((i) => i.companyName)).not.toContain('Astera Compute (demo)');
  });
});
