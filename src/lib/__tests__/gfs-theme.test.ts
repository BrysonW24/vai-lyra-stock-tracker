import { describe, expect, it } from 'vitest';
import { getNodesForTheme, getTheme, getThemeCompanies } from '@/lib/world-radar';

describe('GlobalFoundries is a chip foundry, not a cybersecurity name (row 311)', () => {
  it('is on the semiconductors theme and off the cybersecurity theme', () => {
    expect(getThemeCompanies('cybersecurity').map((c) => c.symbol)).not.toContain('GFS');
    const gfs = getThemeCompanies('semiconductors').find((c) => c.symbol === 'GFS');
    expect(gfs).toBeDefined();
    expect(gfs?.nodes).toEqual(['semi-foundries']);
  });

  it('the cybersecurity page text never names it either: theme and supply-chain descriptions', () => {
    const theme = getTheme('cybersecurity');
    const text = [theme?.thesis, theme?.thesisLong, ...getNodesForTheme('cybersecurity').flatMap((n) => [n.name, n.description, n.whyItMatters])].join(' ');
    expect(text.length).toBeGreaterThan(500);
    expect(text).not.toMatch(/GlobalFoundries/i);
  });
});
