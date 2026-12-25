import { describe, expect, it } from 'vitest';
import { flatBlocks, fundCount, getThemeFacts, PARTS, sourcesOf, tileBlock, themesWithFacts, type Block, type Chart } from '@/lib/theme-facts';
import { getTheme, getThemeCompanies } from '@/lib/world-radar';

const everyBlock = (slug: string): Block[] => {
  const facts = getThemeFacts(slug)!;
  return PARTS.flatMap(({ id }) => flatBlocks([...facts.parts[id].blocks, ...(facts.parts[id].all?.blocks ?? [])]));
};
const block = <K extends Block['kind']>(kind: K, slug = 'cybersecurity') => everyBlock(slug).filter((item): item is Extract<Block, { kind: K }> => item.kind === kind);

describe('the themes with a facts file', () => {
  it('is cybersecurity, quantum, semiconductors and robotics, and no other theme', () => {
    expect(themesWithFacts()).toEqual(['cybersecurity', 'quantum-computing', 'semiconductors', 'robotics-automation']);
    expect(getThemeFacts('nuclear-uranium')).toBeUndefined();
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

describe('what semiconductors says matches its own figures', () => {
  const slug = 'semiconductors';
  const facts = getThemeFacts(slug)!;
  const chart = <K extends Chart['kind']>(kind: K) => block('card', slug).flatMap((card) => (card.chart?.kind === kind ? [card.chart as Extract<Chart, { kind: K }>] : []));
  const allFunds = (facts.parts.funds.all!.blocks[0] as Extract<Block, { kind: 'funds' }>).funds;

  it("gives every company on Lyra's list a reason and a source, and the two ASX names are still not on it", () => {
    const listed = getThemeCompanies(slug).map(({ symbol }) => symbol);
    const [list] = block('app-list', slug);
    expect(Object.keys(list!.reasons!).sort()).toEqual([...listed].sort());
    expect(Object.values(list!.reasons!).every(({ why, from }) => why.length > 0 && from.length > 0)).toBe(true);
    expect(listed.filter((symbol) => ['WBT.AX', 'BRN.AX'].includes(symbol))).toEqual([]);
  });

  it('works out each yearly rise and fall from the yearly sales it draws', () => {
    const [years] = chart('years');
    const [changes] = chart('changes');
    const worked = years!.rows.slice(1).map(([year, value], at) => [year, Math.round((value / years!.rows[at]![1] - 1) * 100)]);
    expect(changes!.rows).toEqual(worked);
    expect(changes!.rows.filter(([, pct]) => pct < 0).map(([year]) => year)).toEqual([2019, 2023]);
    // Sales of an unfinished year are never counted as a year.
    expect(years!.rows.some(([year]) => year === years!.soFar!.year)).toBe(false);
  });

  it('draws the same shares in the picture as in the rows, in the same colours', () => {
    const [shares] = chart('shares');
    const [rows] = facts.parts['what-they-sell'].blocks.filter((item): item is Extract<Block, { kind: 'rows' }> => item.kind === 'rows');
    expect(rows!.rows.map(({ title, value, slot, icon }) => [title, value, slot, icon])).toEqual(shares!.columns.flat().map(({ name, share, slot, icon }) => [name, `${share}%`, slot, icon]));
  });

  it('counts the funds each company is in the top five of, and their top fives, from the funds themselves', () => {
    const [counts] = chart('counts');
    expect([allFunds.length, fundCount(facts)]).toEqual([counts!.of, 12]);
    const held = new Map<string, number>();
    for (const { largest } of allFunds) for (const { name } of largest) held.set(name, (held.get(name) ?? 0) + 1);
    // Everyone held as often as the last one drawn is drawn too, so nobody level with it is missing.
    const least = Math.min(...counts!.rows.map(({ count }) => count));
    expect(Object.fromEntries(counts!.rows.map(({ name, count }) => [name, count]))).toEqual(Object.fromEntries([...held].filter(([, count]) => count >= least)));
    for (const fund of allFunds) expect(Math.abs(fund.largest.reduce((sum, { pct }) => sum + pct, 0) - fund.topFivePct!), fund.code).toBeLessThanOrEqual(1);
    const memory = allFunds.find(({ code }) => code === 'DRAM')!.largest.slice(0, 3).reduce((sum, { pct }) => sum + pct, 0);
    expect(Math.round(memory)).toBe(75);
  });

  it("keeps a bad year beside memory's good one, on the tile too", () => {
    const [swing] = chart('swing');
    const memory = block('spread', slug)[0]!.rows.find(({ name }) => name === 'Memory')!;
    expect(memory.dots.filter(({ company }) => company === 'SK hynix').map(({ kept }) => kept).sort((a, b) => a - b)).toEqual(swing!.rows.map(({ value }) => value));
    const tile = tileBlock(facts.parts['where-the-money-is']);
    expect(tile?.kind === 'card' && tile.chart).toBe(swing);
  });

  it('never calls an agreed deal finished, or a licence a purchase, and draws no won as dollars', () => {
    const [bubbles] = chart('bubbles');
    expect(bubbles!.groups.map(({ name, finished, slot, items }) => [name, finished, slot, items.length])).toEqual([['Agreed, not finished', false, undefined, 3], ['Finished', true, undefined, 3], ['A licence, not the company', true, 7, 1]]);
    const spent = chart('bars').find(({ rows }) => rows.some(({ name }) => name === 'TSMC') && rows.some(({ name }) => name === 'Intel'))!;
    expect(spent.rows.every(({ text }) => text.startsWith('US$'))).toBe(true);
  });

  it('starts the five-year range at the lowest guess still standing, not at an older one', () => {
    const standing = chart('guesses')[0]!.guesses.filter(({ older }) => !older).map(({ value }) => value);
    const five = block('spans', slug)[0]!.spans.find(({ label }) => label === '5 years')!;
    expect(five.value).toBe(`${Math.min(...standing).toFixed(1)} to ${Math.max(...standing).toFixed(1)}T`);
  });
});

describe('what robotics says matches its own figures', () => {
  const slug = 'robotics-automation';
  const facts = getThemeFacts(slug)!;
  const chart = <K extends Chart['kind']>(kind: K) => block('card', slug).flatMap((card) => (card.chart?.kind === kind ? [card.chart as Extract<Chart, { kind: K }>] : []));
  const number = (words: string) => Number(words.replace(/[^0-9.]/g, ''));

  it("gives every company on Lyra's list a reason and a source", () => {
    const [list] = block('app-list', slug);
    expect(Object.keys(list!.reasons!).sort()).toEqual(getThemeCompanies(slug).map(({ symbol }) => symbol).sort());
  });

  it('draws one square for every 7,000 robots, in the picture and beside each row', () => {
    const [crowd] = chart('crowd');
    const [rows] = facts.parts['what-they-sell'].blocks.filter((item): item is Extract<Block, { kind: 'rows' }> => item.kind === 'rows');
    const squares = Object.fromEntries(rows!.rows.map(({ title, value }) => [title, Math.round(number(value!) / 7000)]));
    expect([crowd!.many.count, crowd!.few.count]).toEqual([squares['Factory arms'], squares.Humanoids]);
    for (const row of rows!.rows) if (row.squares) expect(row.squares, row.title).toBe(squares[row.title]);
    // Factory robots are a full count and the rest a sample, so no row is ever given a share.
    expect(rows!.rows.some(({ value }) => value!.includes('%'))).toBe(false);
  });

  it('works out the growth it draws from the yearly robots, and marks only the forecasts as forecasts', () => {
    const [years] = chart('years');
    const [growth] = chart('growth');
    const at = (year: number) => years!.rows.find(([named]) => named === year)![1];
    // IFR's forecast: 655,000 in 2026 and 806,000 in 2029.
    const worked = [at(2025) / at(2024) - 1, 655 / at(2025) - 1, (806 / 655) ** (1 / 3) - 1].map((share) => Math.round(share * 100));
    expect(growth!.rows.map(({ pct }) => pct)).toEqual(worked);
    expect(growth!.rows.map(({ forecast }) => Boolean(forecast))).toEqual([false, true, true]);
  });

  it('says every buyer is counted, the unknown ones too, and how far apart the guesses are', () => {
    expect(chart('split')[0]!.parts.reduce((sum, { share }) => sum + share, 0)).toBe(100);
    const values = chart('guesses')[0]!.guesses.map(({ value }) => value);
    expect(Math.floor(Math.max(...values) / Math.min(...values) / 10) * 10).toBe(40);
  });

  it('keeps the ABB sale unfinished wherever it is drawn or written', () => {
    const items = chart('timeline')[0]!.lanes.flatMap((lane) => lane.items);
    expect(items.filter(({ finished }) => finished === false).map(({ name }) => name)).toEqual(['SoftBank for ABB robots, not finished']);
    const all = flatBlocks(facts.parts['money-going-in'].all!.blocks).flatMap((item) => (item.kind === 'rows' ? item.rows : []));
    expect(all.filter(({ title }) => title.includes('SoftBank')).map(({ tag }) => tag?.label)).toEqual(['Not finished']);
    // The biggest is the biggest in the longer list too.
    expect(all.find(({ title }) => title === 'Waymo')!.value).toBe('$16B');
  });

  it('names 16 people at 15 companies, counts 11 funds, and adds each top five up', () => {
    const people = facts.parts['who-runs-them'].all!.blocks.flatMap((item) => (item.kind === 'people' ? item.people : []));
    expect([people.length, new Set(people.map(({ company }) => company)).size, fundCount(facts)]).toEqual([16, 15, 11]);
    const funds = facts.parts.funds.all!.blocks.flatMap((item) => (item.kind === 'funds' ? item.funds : []));
    expect(funds.filter(({ exchange }) => exchange === 'ASX')).toHaveLength(3);
    for (const { code, largest, topFivePct } of funds) if (topFivePct) expect(Math.abs(largest.reduce((sum, { pct }) => sum + pct, 0) - topFivePct), code).toBeLessThanOrEqual(1);
  });
});
