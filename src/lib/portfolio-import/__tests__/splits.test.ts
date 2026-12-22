/** Trades either side of a share split. Every file and price here is made up - no real person's export. */
import { describe, expect, it } from 'vitest';
import { mergeImported, parseBrokerFiles, splitCsv, type ParseResult } from '../parse';
import { lotToday, type SplitHistory } from '../splits';

/** 10-for-1 on 10 June 2024: 540 paid in January reads 54 in today's prices. */
const NVDA = { splits: [{ date: '2024-06-10', factor: 10, label: '10-for-1' }], closes: { '2024-01-10': 54, '2024-03-01': 80, '2024-06-07': 121 } };
const SPLITS: SplitHistory = { NVDA, AAPL: { splits: [], closes: {} } };

const STAKE = 'Trade Date,Symbol,Side,Units,Avg. Price,Currency';
const read = (lines: string[], splits?: SplitHistory) => {
  const result: ParseResult = parseBrokerFiles([{ name: 'a.csv', sources: [{ lines: splitCsv(lines.join('\n')) }] }], { splits });
  if (!result.ok) throw new Error(result.error);
  return result;
};
const lots = (lines: string[], splits?: SplitHistory) => read(lines, splits).rows.map((row) => [row.quantity, row.purchaseDate]);

const BOUGHT = [STAKE, '2024-01-10,NVDA,Buy,10,540,USD'];

describe('a sale after a split', () => {
  it('takes new shares off an old lot at the split ratio, and leaves the lot as it was bought', () => {
    const { rows, issues } = read([...BOUGHT, '2024-08-01,NVDA,Sell,5,120,USD'], SPLITS);
    expect(issues).toEqual([]);
    expect(rows).toMatchObject([{ quantity: 9.5, averageBuyPrice: 540, purchaseDate: '2024-01-10' }]);
    expect(lotToday(rows[0], SPLITS)).toMatchObject({ quantity: 95, averageBuyPrice: 54 });
  });

  it('does not read more new shares than were bought as selling too many, nor the same number as selling out', () => {
    expect(lots([...BOUGHT, '2024-08-01,NVDA,Sell,20,120,USD'], SPLITS)).toEqual([[8, '2024-01-10']]);
    expect(lots([...BOUGHT, '2024-08-01,NVDA,Sell,10,120,USD'], SPLITS)).toEqual([[9, '2024-01-10']]);
  });

  it('still says when more was sold than bought, and names a share that was sold out', () => {
    const over = read([...BOUGHT, '2024-08-01,NVDA,Sell,101,120,USD'], SPLITS);
    expect(over.rows).toEqual([]);
    expect(over.issues[0].reason).toMatch(/sells more NVDA than it shows bought/);
    expect(read([...BOUGHT, '2024-08-01,NVDA,Sell,100,120,USD'], SPLITS)).toMatchObject({ rows: [], issues: [], traded: ['NVDA'] });
  });

  it('runs one sale over lots from both sides of the split, and one before it one for one', () => {
    const file = [...BOUGHT, '2024-03-01,NVDA,Sell,4,800,USD', '2024-07-01,NVDA,Buy,30,125,USD', '2024-08-01,NVDA,Sell,70,120,USD'];
    expect(lots(file, SPLITS)).toEqual([[20, '2024-07-01']]);
  });

  it('leaves nothing over from a ratio that does not divide evenly', () => {
    const three = { NVDA: { splits: [{ date: '2024-06-10', factor: 3, label: '3-for-1' }], closes: { '2024-01-10': 180 } } };
    expect(lots([...BOUGHT, '2024-08-01,NVDA,Sell,20,190,USD', '2024-08-02,NVDA,Sell,10,190,USD'], three)).toEqual([]);
  });

  it('counts one for one when the file already lists the buy in new shares', () => {
    expect(lots([STAKE, '2024-01-10,NVDA,Buy,100,54,USD', '2024-08-01,NVDA,Sell,5,120,USD'], SPLITS)).toEqual([[95, '2024-01-10']]);
  });

  it('leaves the share out when the price fits neither side of the split', () => {
    const { rows, issues } = read([STAKE, '2024-01-10,NVDA,Buy,10,170,USD', '2024-08-01,NVDA,Sell,5,120,USD'], SPLITS);
    expect(rows).toEqual([]);
    expect(issues).toHaveLength(1);
    expect(issues[0].reason).toMatch(/NVDA split between your buy and this sale/);
  });

  it('says so when the splits could not be read, only for a share with a sale', () => {
    const file = [...BOUGHT, '2024-08-01,NVDA,Sell,5,120,USD', '2024-08-01,AAPL,Buy,1,200,USD'];
    const { notes } = read(file, { NVDA: null, AAPL: null });
    expect(notes).toContain('Share splits could not be checked for NVDA, so check the quantity against your broker.');
    expect(read(file, SPLITS).notes.join(' ')).not.toMatch(/could not be checked/);
  });
});

describe('a holding with no date', () => {
  const POSITIONS = 'Open Positions,Header,DataDiscriminator,Asset Category,Currency,Symbol,Quantity,Mult,Cost Price,Cost Basis,Close Price,Value,Unrealized P/L,Code';
  const TRADES = 'Trades,Header,DataDiscriminator,Asset Category,Currency,Symbol,Date/Time,Quantity,T. Price,C. Price,Proceeds,Comm/Fee,Basis,Realized P/L,MTM P/L,Code';
  const statement = (until: string, quantity: number, cost: number) => [
    'Statement,Header,Field Name,Field Value', `Statement,Data,Period,"January 1, 2024 - ${until}"`,
    POSITIONS, `Open Positions,Data,Summary,Stocks,USD,NVDA,${quantity},1,${cost},0,0,0,0,`,
    TRADES, 'Trades,Data,Order,Stocks,USD,NVDA,"2024-01-10, 10:30:00",10,540,0,0,-1,0,0,0,O',
  ];

  it('takes its date from Interactive Brokers trades made before a split', () => {
    expect(lots(statement('December 31, 2024', 100, 54.1), SPLITS)).toEqual([[10, '2024-01-10']]);
    expect(lots(statement('May 31, 2024', 10, 540.1), SPLITS)).toEqual([[10, '2024-01-10']]);
  });

  it('is told that a split needs the purchase date', () => {
    const { rows, notes } = read(statement('December 31, 2024', 120, 54.1), SPLITS);
    expect(rows).toMatchObject([{ quantity: 120 }]);
    expect(notes.join(' ')).toMatch(/NVDA has split in the past, so use Correct to add the date you bought/);
  });
});

it('adds lots from both sides of a split in the same shares, on a device that keeps one a name', () => {
  const { rows } = read([...BOUGHT, '2024-07-01,NVDA,Buy,100,126,USD'], SPLITS);
  expect(mergeImported([], rows, [], SPLITS).holdings).toMatchObject([{ symbol: 'NVDA', quantity: 200, averageBuyPrice: 90 }]);
});
