import { describe, expect, it } from 'vitest';
import { getThemeCompanies } from '@/lib/world-radar';

describe('GlobalFoundries is a chip foundry, not a cybersecurity name (row 311)', () => {
  it('is on the semiconductors theme and off the cybersecurity theme', () => {
    expect(getThemeCompanies('cybersecurity').map((c) => c.symbol)).not.toContain('GFS');
    const gfs = getThemeCompanies('semiconductors').find((c) => c.symbol === 'GFS');
    expect(gfs).toBeDefined();
    expect(gfs?.nodes).toEqual(['semi-foundries']);
  });
});
