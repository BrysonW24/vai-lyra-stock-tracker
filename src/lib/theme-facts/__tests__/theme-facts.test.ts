import { describe, expect, it } from 'vitest';
import { flatBlocks, fundCount, getThemeFacts, PARTS, sourcesOf, tileBlock, themesWithFacts, type Block, type Chart } from '@/lib/theme-facts';
import { getTheme, getThemeCompanies } from '@/lib/world-radar';

const everyBlock = (slug: string): Block[] => {
  const facts = getThemeFacts(slug)!;
  return PARTS.flatMap(({ id }) => flatBlocks([...facts.parts[id].blocks, ...(facts.parts[id].all?.blocks ?? [])]));
};
const block = <K extends Block['kind']>(kind: K, slug = 'cybersecurity') => everyBlock(slug).filter((item): item is Extract<Block, { kind: K }> => item.kind === kind);

describe('the themes with approved facts', () => {
  it('is cybersecurity and quantum: robotics and semiconductors are not in yet', () => {
    expect(themesWithFacts()).toEqual(['cybersecurity', 'quantum-computing']);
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
    const people = parts['who-runs-them'].all!.blocks[0] as Extract<Block, { kind: 'people' }>;
    const deals = parts['money-going-in'].all!.blocks[0] as Extract<Block, { kind: 'rows' }>;
    const funds = parts.funds.all!.blocks[0] as Extract<Block, { kind: 'funds' }>;
    expect(parts['who-runs-them'].tile).toBe(`${people.people.length} people named`);
    expect(deals.rows).toHaveLength(7);
    expect(fundCount(getThemeFacts('cybersecurity')!)).toBe(6);
    expect(parts.funds.tile).toBe(`${funds.funds.filter(({ exchange }) => exchange === 'ASX').length} on the ASX`);
    for (const fund of funds.funds) {
      const sum = fund.largest.reduce((total, { pct }) => total + pct, 0);
      expect(Math.abs(sum - fund.topFivePct!), `${fund.code} ${fund.exchange}`).toBeLessThanOrEqual(1);
    }
  });

  it('never calls an agreed deal finished', () => {
    const finished: Record<string, boolean> = {};
    for (const card of block('card')) {
      if (card.chart?.kind === 'bubbles') for (const group of card.chart.groups) for (const item of group.items) finished[item.name.split(',')[0]!] = group.finished;
    }
    expect(finished).toEqual({ Zscaler: false, Varonis: false, Wiz: true, CyberArk: true, Armis: true });
    const deals = getThemeFacts('cybersecurity')!.parts['money-going-in'].all!.blocks[0] as Extract<Block, { kind: 'rows' }>;
    for (const row of deals.rows) if (row.title in finished) expect(row.tag?.label, row.title).toBe(finished[row.title] ? 'Finished' : 'Not finished');
    const next = block('rows').find(({ title }) => title === "What's next")!;
    expect(next.rows.every((row) => row.when && !row.when.sure)).toBe(true);
  });

  it("does not say the two ASX names are missing from Lyra's list once they are on it", () => {
    const listed = new Set(getThemeCompanies('cybersecurity').map(({ symbol }) => symbol));
    expect(listed.has('SEN.AX') || listed.has('AR9.AX')).toBe(false);
  });
});

describe('what quantum says matches its own figures', () => {
  const facts = getThemeFacts('quantum-computing')!;
  const cards = block('card', 'quantum-computing');
  const chart = <K extends Chart['kind']>(kind: K) => cards.flatMap((card) => (card.chart?.kind === kind ? [card.chart as Extract<Chart, { kind: K }>] : []));

  it("gives every company on Lyra's list a reason and a source, and calls no other company listed", () => {
    const listed = getThemeCompanies('quantum-computing').map(({ symbol }) => symbol);
    const [list] = block('app-list', 'quantum-computing');
    expect(Object.keys(list!.reasons!).sort()).toEqual([...listed].sort());
    expect(Object.values(list!.reasons!).every(({ why, from }) => why.length > 0 && from.length > 0)).toBe(true);
    const others = facts.parts.companies.all!.blocks.flatMap((item) => (item.kind === 'companies' ? item.companies : []));
    expect(others.filter(({ symbol }) => symbol && listed.includes(symbol))).toEqual([]);
    expect(listed).not.toContain('AXE.AX');
  });

  it('works out each loss for a dollar sold from the same accounts the longer list draws', () => {
    const [accounts] = chart('lost-sold');
    const [double] = chart('double');
    expect(accounts!.rows.every(({ lost, sold }) => lost > sold)).toBe(true);
    for (const { name, a } of double!.rows) {
      const row = accounts!.rows.find((item) => item.name === name)!;
      const each = row.lost / row.sold;
      // "about" is only written where the sales figure is too small and rounded to divide exactly.
      if (typeof a !== 'string') expect(Math.abs(each - a.value) / each, name).toBeLessThan(a.text.startsWith('about') ? 0.04 : 0.005);
    }
    expect(chart('coins')[0]!.lost).toBe(4.87);
    // The tile that says all six draws all six.
    const tile = tileBlock(facts.parts['where-the-money-is']);
    expect(tile?.kind === 'card' && tile.chart).toBe(accounts);
  });

  it('counts the dates met, the final awards and the funds from the lists themselves', () => {
    const [marks] = chart('marks');
    const met = marks!.marks.filter(({ result }) => result === 'Met').length;
    expect(facts.parts['where-it-could-go'].tile).toBe(`${met} of ${marks!.marks.length} dates met`);
    const due = facts.parts['where-it-could-go'].all!.blocks[0] as Extract<Block, { kind: 'rows' }>;
    expect(due.rows.map(({ tag }) => tag!.label)).toEqual(marks!.marks.map(({ result }) => result));
    const [tally] = chart('tally');
    expect(tally!.doneWords.split(':')[1]!.split(',')).toHaveLength(tally!.done);
    expect(fundCount(facts)).toBe(4);
    const [funds] = block('funds', 'quantum-computing');
    expect(funds!.funds.find(({ code }) => code === 'QTUM')!.mainly!.pct).toBe(12);
    const people = facts.parts['who-runs-them'].all!.blocks[0] as Extract<Block, { kind: 'people' }>;
    expect(facts.parts['who-runs-them'].tile).toBe(`${people.people.length} chiefs named`);
    expect(facts.parts['money-going-in'].all!.blocks[0]).toMatchObject({ rows: { length: 7 } });
  });

  it('never draws what users might gain, in trillions, as sales', () => {
    const [forecast] = chart('forecast');
    expect(forecast!.range!.high).toBeLessThanOrEqual(forecast!.top);
    expect(cards.filter((card) => /trillion/i.test(JSON.stringify(card)))).toEqual([]);
    expect(block('notice', 'quantum-computing').some(({ title }) => title === '“Trillions” are not sales')).toBe(true);
  });
});
