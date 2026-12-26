import { describe, expect, it } from 'vitest';
import { addingCard, arithmeticFoot, fallLimitCard, fallsCard, feesCard, growthCard, holdingsPriceLines, longRunCard, marketSource, oneShareCard, spreadCard, type CardPicture } from '@/lib/goal-picture-cards';
import { EXAMPLE_PLAN, marketPictures, type PicturePlan } from '@/lib/goal-pictures';

const example: PicturePlan = { ...EXAMPLE_PLAN, currency: 'AUD', example: true, shortened: false };
const own: PicturePlan = { ...example, example: false };
/** Five years of -15%, then fifteen of +25%, from 2000. */
const market = marketPictures({ firstMonth: '2000-01', moves: [...Array.from({ length: 5 }, () => 0.85), ...Array.from({ length: 15 }, () => 1.25)].flatMap((move) => [...Array.from({ length: 11 }, () => 1), move]) })!;
const source = marketSource('A library', 'Oct 2026');
const columns = (picture: CardPicture | null) => (picture?.kind === 'columns' ? picture.columns : []);

describe('the small print under a card worked out from the plan', () => {
  it('says whose figures they are, and when a long goal is drawn short', () => {
    expect(arithmeticFoot(own)).toEqual(['Arithmetic on your answers at 8% a year, from the day you set your goal', 'Not a forecast']);
    expect(arithmeticFoot(example)).toEqual(['An example: A$10,000 at 8% a year']);
    expect(arithmeticFoot({ ...own, shortened: true })).toEqual(['Arithmetic on your answers at 8% a year, from the day you set your goal', 'Not a forecast', 'Drawn to 30 years']);
  });
});

describe('card 1, growth on growth', () => {
  it('leads with the last year’s growth and sets the first beside it, a column a year', () => {
    const card = growthCard(example);
    expect(card).toMatchObject({ title: 'Growth on growth', label: 'Growth in year 8', figure: 'A$1,370', note: 'Year 1 adds A$800', foot: ['An example: A$10,000 at 8% a year'] });
    expect(columns(card.picture).map(({ name }) => name)).toEqual(['Year 1', 'Year 2', 'Year 3', 'Year 4', 'Year 5', 'Year 6', 'Year 7', 'Year 8']);
    expect(card.picture).toMatchObject({ foot: 'ends', scale: 'money' });
    expect(card.said).toContain('A$800 in year 1');
    expect(card.said).toContain('A$1,370 in year 8');
  });

  it('a goal one year away has no first year to compare with', () => {
    expect(growthCard({ ...own, years: 1 })).toMatchObject({ label: 'Growth in year 1', figure: 'A$800', note: 'At 8% a year' });
  });
});

describe('card 2, each month or all at once', () => {
  it('draws the two ways as two lines and leads with how far apart they end', () => {
    const card = addingCard({ ...own, startAmount: 0, monthlyAmount: 100, yearlyPct: 0, years: 2 });
    expect(card).toMatchObject({ label: 'All at once ends higher by', figure: 'A$0', note: 'The same A$2,400, put in on day one' });
    expect(card.picture).toEqual({ kind: 'lines', lines: [{ name: 'All at once', points: [2400, 2400, 2400] }, { name: 'A$100 a month', points: [0, 1200, 2400] }], ends: ['Start', 'Year 2'] });
  });

  it('with nothing added each month, says so and draws no picture', () => {
    expect(addingCard(own)).toMatchObject({ label: 'Your goal adds', figure: 'Nothing each month', picture: null });
    expect(addingCard(example).label).toBe('The example adds');
  });
});

describe('card 3, what fees take', () => {
  it('leads with what a 1% fee has taken by the last year, in red columns, with two other fees beside it', () => {
    const card = feesCard(example);
    expect(card).toMatchObject({ label: 'A 1% yearly fee takes', figure: 'A$1,330', note: 'By year 8, and A$100 by year 1' });
    expect(columns(card.picture).every(({ tone }) => tone === 'negative')).toBe(true);
    expect(card.beside.map(({ label }) => label)).toEqual(['At 0.5% a year', 'At 2% a year']);
    expect(card.beside[1]!.value).toBe('A$2,570');
    expect(card.foot).toEqual(['An example: A$10,000 at 8% a year', 'Tax is not counted, and depends on you']);
  });
});

describe('card 4, one bet or many', () => {
  it('sets the reader’s biggest holding between one share and equal spreads, each in two parts', () => {
    const card = spreadCard({ symbol: 'CBA.AX', pct: 38 });
    expect(card).toMatchObject({ label: 'If CBA halved', figure: '-19%', note: 'Off everything you hold, at 38% in one share' });
    expect(columns(card.picture).map(({ name, value, over, text }) => [name, value, over?.value, text])).toEqual([['In 1', 50, 50, '-50%'], ['Yours', 81, 19, '-19%'], ['In 10', 95, 5, '-5%'], ['In 25', 98, 2, '-2%']]);
    expect(card.picture).toMatchObject({ scale: 'parts', marks: [100, 50, 0], foot: 'each' });
    expect(card.said).toBe('What is lost when one share halves. All in one share: 50%. Yours: 19%. In 10 equal shares: 5%. In 25 equal shares: 2%.');
  });

  it('names the holdings left out, since each part is then of the rest', () => {
    expect(spreadCard({ symbol: 'CBA.AX', pct: 38 }, ['XRO.AX']).foot.slice(0, 3)).toEqual(['Not counted: XRO', 'Each part is of the rest', 'Arithmetic: one share halves and the others do not move']);
    expect(spreadCard({ symbol: 'CBA.AX', pct: 38 }).foot[0]).toMatch(/^Arithmetic: /);
    // With no share of the reader's drawn there is no part to qualify.
    expect(spreadCard(null, ['XRO.AX']).foot[0]).toMatch(/^Arithmetic: /);
    // Held, and none could be counted: the general picture says so in its small print.
    expect(spreadCard(null, ['XRO.AX'], true).foot[0]).toBe('Your holdings could not be counted');
    expect(spreadCard(null, [], false).foot[0]).toMatch(/^Arithmetic: /);
  });

  it('with no holding, draws the spreads alone and names nobody’s share', () => {
    const card = spreadCard(null);
    expect(card).toMatchObject({ label: 'If your only share halved', figure: '-50%', note: 'With all your money in one share' });
    expect(columns(card.picture).map(({ name }) => name)).toEqual(['In 1', 'In 10', 'In 25']);
  });
});

describe('card 5, falls are normal', () => {
  it('counts the years that fell, draws the latest years by sign and points at the deepest', () => {
    const card = fallsCard(market, example, source);
    expect(card).toMatchObject({ label: 'US shares fell in', figure: '5 of 20 years', note: '2000 to 2019', line: ['A year like 2000 would take A$1,500 off A$10,000.'] });
    const drawn = columns(card.picture);
    expect(drawn).toHaveLength(20);
    expect(drawn.filter(({ tone }) => tone === 'negative').map(({ name }) => name)).toEqual(['2000', '2001', '2002', '2003', '2004']);
    expect(drawn.filter(({ tip }) => tip).map(({ tip }) => tip)).toEqual(['2000, -15.0%']);
    expect(card.foot).toEqual(['Source: A library, to Oct 2026', 'US shares with dividends, in US dollars', 'Falls inside a year can run deeper']);
  });

  it('says nothing about an amount when the plan starts from none', () => {
    expect(fallsCard(market, { ...own, startAmount: 0, monthlyAmount: 100 }, source).line).toEqual([]);
  });

  it('with no goal read, keeps the market’s years and says nothing about the reader’s money', () => {
    const card = fallsCard(market, null, source);
    expect(card).toMatchObject({ figure: '5 of 20 years', line: [] });
    expect(JSON.stringify(card)).not.toMatch(/would take|A\$/);
  });
});

describe('card 6, the long run', () => {
  it('leads with the average, spreads the years in steps of ten points and points at the step the average is in', () => {
    const card = longRunCard(market, example, source);
    expect(card).toMatchObject({ label: 'US shares averaged', figure: '13.5% a year', note: '2000 to 2019 · The example uses 8%', line: ['Only 0 of the 20 years landed within 2 points of it.'] });
    expect(columns(card.picture).map(({ name, value, tone, tip }) => [name, value, tone, tip])).toEqual([
      ['-20% to -10%', 5, 'negative', undefined],
      ['-10% to 0%', 0, 'negative', undefined],
      ['0% to +10%', 0, 'positive', undefined],
      ['+10% to +20%', 0, 'positive', 'Average 13.5%'],
      ['+20% to +30%', 15, 'positive', undefined],
    ]);
    expect(card.picture).toMatchObject({ scale: 'count', unit: 'Years', foot: [{ says: '-20%', edge: 0 }, { says: '0%', edge: 2 }, { says: '+30%', edge: 5 }] });
    expect(card.keys).toEqual([{ tone: 'negative', says: 'years fell', figure: '5' }, { tone: 'positive', says: 'years rose', figure: '15' }]);
    expect(longRunCard(market, { ...own, yearlyPct: 10.2 }, source).note).toBe('2000 to 2019 · Your goal needs 10.2%');
    // A goal that could not be read is not the example: the note names neither.
    expect(longRunCard(market, null, source).note).toBe('2000 to 2019');
  });
});

describe('the first limit, most in one share', () => {
  const shares = [{ symbol: 'CBA.AX', pct: 38 }, { symbol: 'NVDA', pct: 27 }, { symbol: 'CSL.AX', pct: 20 }, { symbol: 'BHP.AX', pct: 10 }, { symbol: 'XRO.AX', pct: 5 }];

  it('draws the four largest against the reader’s own limit and prints the figure of each one past it', () => {
    const card = oneShareCard({ pct: 20, own: true }, shares);
    expect(card).toMatchObject({ label: 'Your limit', figure: '20%', note: 'CBA is 38%' });
    // The part is a price times a share count, so it is never called today's: the price's source and day lead the small print.
    expect(oneShareCard({ pct: 20, own: true }, shares, ['XRO.AX'], ['Prices: Yahoo Finance, at the Thu 24 Dec close']).foot.slice(0, 2)).toEqual(['Prices: Yahoo Finance, at the Thu 24 Dec close', 'Not counted: XRO']);
    expect(spreadCard({ symbol: 'CBA.AX', pct: 38 }, [], false, ['Prices: Yahoo Finance, at the Thu 24 Dec close']).foot[0]).toBe('Prices: Yahoo Finance, at the Thu 24 Dec close');
    // No holding counted, no price line.
    expect(spreadCard(null, [], false, ['Prices: Yahoo Finance, at the Thu 24 Dec close']).foot[0]).toMatch(/^Arithmetic: /);
    expect(columns(card.picture).map(({ name, value, text }) => [name, value, text])).toEqual([['CBA', 38, '38%'], ['NVDA', 27, '27%'], ['CSL', 20, undefined], ['BHP', 10, undefined]]);
    expect(card.picture).toMatchObject({ level: { value: 20, name: 'Your limit' } });
    expect(card.said).toContain('2 are past it.');
  });

  it('says when the limit is Lyra’s usual one, and draws nothing with no holdings', () => {
    expect(oneShareCard({ pct: 20, own: false }, shares)).toMatchObject({ label: 'You set none, so Lyra uses', picture: { level: { name: 'Lyra’s usual limit' } } });
    expect(oneShareCard({ pct: 20, own: true }, [])).toMatchObject({ note: 'You hold no shares yet', picture: null, keys: [] });
  });

  it('holdings that could not be counted are not "no shares"', () => {
    const none = oneShareCard({ pct: 20, own: true }, [], ['CBA.AX', 'NVDA']);
    expect(none).toMatchObject({ note: 'Your holdings could not be counted', picture: null, foot: ['Lyra flags it', 'It never sells for you'] });
    expect(JSON.stringify(none)).not.toContain('You hold no shares');
  });

  it('says which holdings the parts leave out', () => {
    expect(oneShareCard({ pct: 20, own: true }, shares, ['XRO.AX']).foot).toEqual(['Not counted: XRO', 'Each part is of the rest', 'Lyra flags it', 'It never sells for you']);
    expect(oneShareCard({ pct: 20, own: true }, shares, ['XRO.AX', 'ABC.AX', 'TSLA']).foot[0]).toBe('Not counted: XRO, ABC and TSLA');
    expect(oneShareCard({ pct: 20, own: true }, shares).foot).toEqual(['Lyra flags it', 'It never sells for you']);
  });
});

describe('the second limit, the deepest fall', () => {
  it('draws a made-up year down to the reader’s own limit, counted from the highest point and with no amount', () => {
    const card = fallLimitCard(25);
    expect(card).toMatchObject({ label: 'Your limit', figure: '25%', note: 'Below the highest your holdings have been', foot: ['A made-up year', 'Lyra tells you', 'It never sells for you'] });
    // The limit counts from the peak, which today's value does not give: no money figure is written.
    expect(JSON.stringify(card)).not.toMatch(/A\$|US\$|down to/);
    expect(card.picture).toMatchObject({ kind: 'fall', limitPct: 25, ends: ['Month 1', 'Month 12'] });
  });

  it('with none set, says so and guesses no figure', () => {
    const card = fallLimitCard(null);
    expect(card).toMatchObject({ figure: 'Not set', picture: null });
    expect(JSON.stringify(card)).not.toMatch(/\d%/);
  });
});

describe('where the prices behind the reader\'s parts came from, and their day', () => {
  // Monday 28 Dec 2026, 02:00 UTC: both exchanges are shut, and Thursday 24 Dec was the last US close.
  const now = new Date('2026-12-28T02:00:00Z');
  const held = (symbol: string, currency: string, extra: object = {}) => ({ symbol, currency, quantity: 1, averagePrice: 1, currentPrice: 1, marketValue: 1, unrealisedPnl: 0, priceBarDay: '2026-12-24', priceFinal: true, ...extra }) as never;

  it('names the source and the close the prices share, never today', () => {
    const [line, ...more] = holdingsPriceLines([held('NVDA', 'USD'), held('MSFT', 'USD')], null, now);
    expect(line).toBe("Share prices: Yahoo Finance, Thursday's close");
    expect(more).toEqual([]);
  });

  it('names each day where the prices differ, and says when a day was not read', () => {
    expect(holdingsPriceLines([held('NVDA', 'USD'), held('MSFT', 'USD', { priceBarDay: '2026-12-23' })], null, now)).toEqual(['Share prices: Yahoo Finance, closes from Wednesday to Thursday']);
    const [exchanges] = holdingsPriceLines([held('NVDA', 'USD'), held('CBA.AX', 'AUD', { priceBarDay: '2026-12-23' })], null, now);
    expect(exchanges).toContain("US Thursday's close");
    expect(exchanges).toContain("ASX Wednesday's close");
    expect(holdingsPriceLines([held('NVDA', 'USD', { priceBarDay: null, priceFinal: undefined })], null, now)).toEqual(['Share prices: Yahoo Finance, the day was not read for every price']);
  });

  it('two currencies put together carry the exchange rate\'s day and who published it', () => {
    const fx = { asOf: '24 Dec', usdPer: { AUD: 0.65 }, source: 'Reserve Bank of Australia, turned over' };
    expect(holdingsPriceLines([held('NVDA', 'USD'), held('CBA.AX', 'AUD')], fx, now)[1]).toBe('Exchange rate: 24 Dec, Reserve Bank of Australia, turned over');
    // One currency used no rate, so none is named.
    expect(holdingsPriceLines([held('NVDA', 'USD')], fx, now)).toHaveLength(1);
  });

  it('says nothing for no holdings', () => {
    expect(holdingsPriceLines([], null, now)).toEqual([]);
  });
});
