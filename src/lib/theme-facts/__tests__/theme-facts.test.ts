import { describe, expect, it } from 'vitest';
import { flatBlocks, fundCount, getThemeFacts, PARTS, sourcesOf, tileBlock, themesWithFacts, type Block } from '@/lib/theme-facts';
import { getTheme, getThemeCompanies } from '@/lib/world-radar';

const everyBlock = (slug: string): Block[] => {
  const facts = getThemeFacts(slug)!;
  return PARTS.flatMap(({ id }) => flatBlocks([...facts.parts[id].blocks, ...(facts.parts[id].all ? [facts.parts[id].all!.block] : [])]));
};
const block = <K extends Block['kind']>(kind: K) => everyBlock('cybersecurity').filter((item): item is Extract<Block, { kind: K }> => item.kind === kind);

describe('the themes with approved facts', () => {
  it('is cybersecurity alone: robotics and semiconductors wait for the founder', () => {
    expect(themesWithFacts()).toEqual(['cybersecurity']);
    expect(getThemeFacts('robotics-automation')).toBeUndefined();
  });

  it.each(themesWithFacts())('%s: every source is a page that can be opened, with its date, and is used', (slug) => {
    const facts = getThemeFacts(slug)!;
    expect(getTheme(slug)).toBeTruthy();
    for (const source of Object.values(facts.sources)) {
      expect(source.url, source.name).toMatch(/^(https:\/\/\S+|\/themes\/\S+)$/);
      expect(source.dated.length, source.name).toBeGreaterThan(3);
    }
    const used = new Set(sourcesOf(facts, everyBlock(slug)).map(({ url }) => url));
    expect(Object.values(facts.sources).filter(({ url }) => !used.has(url)).map(({ name }) => name)).toEqual([]);
  });
});

describe('what cybersecurity says matches its own figures', () => {
  it('7 of 14 product makers lost money, with the one services firm outside the count', () => {
    const [spread] = block('spread');
    const makers = spread!.rows.filter(({ name }) => name !== 'Services').flatMap(({ dots }) => dots);
    expect([makers.filter(({ kept }) => kept < 0).length, makers.length]).toEqual([7, 14]);
    expect(getThemeFacts('cybersecurity')!.parts['where-the-money-is'].tile).toBe('7 of 14 lost money');
    // The tile that says it draws all of them, not the one company above it.
    expect(tileBlock(getThemeFacts('cybersecurity')!.parts['where-the-money-is'])).toBe(spread);
    expect(makers.every(({ kept }) => Math.abs(kept) <= spread!.reach)).toBe(true);
  });

  it('counts its people, funds and deals from the longer lists', () => {
    const { parts } = getThemeFacts('cybersecurity')!;
    const people = parts['who-runs-them'].all!.block as Extract<Block, { kind: 'people' }>;
    const deals = parts['money-going-in'].all!.block as Extract<Block, { kind: 'rows' }>;
    const funds = parts.funds.all!.block as Extract<Block, { kind: 'funds' }>;
    expect(parts['who-runs-them'].tile).toBe(`${people.people.length} people named`);
    expect(deals.rows).toHaveLength(7);
    expect(fundCount(getThemeFacts('cybersecurity')!)).toBe(6);
    expect(parts.funds.tile).toBe(`${funds.funds.filter(({ exchange }) => exchange === 'ASX').length} on the ASX`);
    for (const fund of funds.funds) {
      const sum = fund.largest.reduce((total, { pct }) => total + pct, 0);
      expect(Math.abs(sum - fund.topFivePct), `${fund.code} ${fund.exchange}`).toBeLessThanOrEqual(1);
    }
  });

  it('never calls an agreed deal finished', () => {
    const finished: Record<string, boolean> = {};
    for (const card of block('card')) {
      if (card.chart?.kind === 'bubbles') for (const group of card.chart.groups) for (const item of group.items) finished[item.name.split(',')[0]!] = group.finished;
    }
    expect(finished).toEqual({ Zscaler: false, Varonis: false, Wiz: true, CyberArk: true, Armis: true });
    const deals = getThemeFacts('cybersecurity')!.parts['money-going-in'].all!.block as Extract<Block, { kind: 'rows' }>;
    for (const row of deals.rows) if (row.title in finished) expect(row.tag?.label, row.title).toBe(finished[row.title] ? 'Finished' : 'Not finished');
    const next = block('rows').find(({ title }) => title === "What's next")!;
    expect(next.rows.every((row) => row.when && !row.when.sure)).toBe(true);
  });

  it("does not say the two ASX names are missing from Lyra's list once they are on it", () => {
    const listed = new Set(getThemeCompanies('cybersecurity').map(({ symbol }) => symbol));
    expect(listed.has('SEN.AX') || listed.has('AR9.AX')).toBe(false);
  });
});
