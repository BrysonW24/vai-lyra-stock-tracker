/** What a broker file shows sold: which purchases each sale used, and which sales cannot be matched or kept. All files are made up. */
import { describe, expect, it } from 'vitest';
import { parseBrokerCsv, parseBrokerFiles, splitCsv, type ParseResult, type ReadChoices } from '@/lib/portfolio-import/parse';

const HEAD = 'Date,Reference,Type,Code,Quantity,Unit Price,Brokerage';
const files = (choices: ReadChoices, ...texts: string[][]) => parseBrokerFiles(texts.map((lines, i) => ({ name: `${i}.csv`, sources: [{ lines: splitCsv(lines.join('\n')) }] })), choices);
const read = (result: ParseResult) => {
  if (!result.ok) throw new Error(result.error);
  return result;
};
const asx = (...lines: string[]) => read(files({ market: 'ASX' }, [HEAD, ...lines]));
const NO_MARKET = 'Symbol,Trade Date,Side,Quantity,Price';
const NO_DAY = 'Symbol,Side,Units,Price,Currency';
const NUMBERED = 'Trade ID,Trade date,Instrument code,Instrument name,Market code,Quantity,Price,Transaction type,Currency,Amount,Transaction fee,Transaction method,Portfolio,Initiated by';
const CONFIRMATIONS = 'Confirmation Number,Trade Date,Buy/Sell,Security,Units,Average Price ($),Brokerage (inc GST.),Net Proceeds ($),Settlement Date,Confirmation Status';

describe('the sales in a broker file', () => {
  it('takes a sale off the oldest purchases, and what is kept and what was sold add up to what was paid', () => {
    const result = asx('03/02/2025,N1,B,ZZA,10,100,10', '05/03/2025,N2,B,ZZA,10,120,12', '04/05/2026,N3,S,ZZA,-15,150,15');
    expect(result.sales).toMatchObject([{
      symbol: 'ZZA.AX', currency: 'AUD', soldOn: '2026-05-04', shares: 15, price: 150, fee: 15,
      pieces: [{ shares: 10, boughtOn: '2025-02-03', cost: 1010 }, { shares: 5, boughtOn: '2025-03-05', cost: 606 }],
    }]);
    const paid = result.rows.reduce((sum, row) => sum + row.quantity * row.averageBuyPrice + row.brokerageFee, 0);
    const sold = result.sales.flatMap(({ pieces }) => pieces).reduce((sum, { cost }) => sum + cost, 0);
    expect(paid + sold).toBeCloseTo(10 * 100 + 10 + 10 * 120 + 12, 6);
    expect(result.unkeptSales).toEqual([]);
  });

  it('gives two sales of one day the same purchases whichever row comes first, and leaves the same shares', () => {
    const one = asx('03/02/2025,N1,B,ZZA,10,100,10', '05/03/2025,N2,B,ZZA,10,120,12', '04/05/2026,N3,S,ZZA,-9,150,15', '04/05/2026,N4,S,ZZA,-4,151,15');
    const other = asx('04/05/2026,N4,S,ZZA,-4,151,15', '04/05/2026,N3,S,ZZA,-9,150,15', '05/03/2025,N2,B,ZZA,10,120,12', '03/02/2025,N1,B,ZZA,10,100,10');
    expect(other.sales).toEqual(one.sales);
    expect(other.rows).toEqual(one.rows);
  });

  it('gives the sales of a share sold out of, which has no row', () => {
    const result = asx('03/02/2025,N1,B,ZZA,10,100,10', '04/05/2026,N3,S,ZZA,-10,150,10', '04/05/2026,N4,B,ZZB,1,5,0');
    expect(result.rows.map(({ symbol }) => symbol)).toEqual(['ZZB.AX']);
    expect(result.sales).toMatchObject([{ symbol: 'ZZA.AX', pieces: [{ shares: 10, cost: 1010 }] }]);
  });

  it('names a share the file sells more of than it shows bought, and gives none of its sales', () => {
    const result = asx('03/02/2025,N1,B,ZZA,10,100,10', '04/05/2026,N3,S,ZZA,-5,150,10', '05/05/2026,N4,S,ZZA,-9,150,10', '03/02/2025,N5,B,ZZB,2,5,0', '04/05/2026,N6,S,ZZB,-1,6,0');
    expect(result).toMatchObject({ sales: [{ symbol: 'ZZB.AX' }], unmatchedSales: ['ZZA.AX'], unkeptSales: [] });
  });

  it('lists every sale of that share with no purchase, the ones the file could have matched too', () => {
    // The 10 bought in the file may not be the 5 sold first: the shares held before the file starts were older.
    const result = asx('03/02/2025,N1,B,ZZA,10,100,10', '04/05/2026,N3,S,ZZA,-5,150,10', '05/05/2026,N4,S,ZZA,-9,151,12', '03/02/2025,N5,B,ZZB,2,5,0', '04/05/2026,N6,S,ZZB,-1,6,0');
    expect(result.salesWithNoPurchase).toEqual([
      { symbol: 'ZZA.AX', currency: 'AUD', soldOn: '2026-05-04', shares: 5, price: 150, fee: 10, tradeNumber: null, pieces: [] },
      { symbol: 'ZZA.AX', currency: 'AUD', soldOn: '2026-05-05', shares: 9, price: 151, fee: 12, tradeNumber: null, pieces: [] },
    ]);
    expect(result.rows.map(({ symbol }) => symbol)).toEqual(['ZZB.AX']);
  });

  it('lists none where every sale is matched, or where the sales cannot be kept for another reason', () => {
    expect(asx('03/02/2025,N1,B,ZZA,10,100,10', '04/05/2026,N3,S,ZZA,-5,150,10').salesWithNoPurchase).toEqual([]);
    // No exchange for the code: which share was sold is not known, so nothing of it is kept.
    const placeless = read(files({}, [NO_MARKET, 'ZZB,2025-02-03,Buy,10,100', 'ZZA,2026-05-04,Sell,5,150']));
    expect(placeless.salesWithNoPurchase).toEqual([]);
  });

  it('numbers a trade by its broker, the same from either CommSec file, and not when the broker is not known', () => {
    const [one] = read(parseBrokerCsv([CONFIRMATIONS, '101,03/02/2025,B,ZZA,10,100,10,1010,05/02/2025,Confirmed', '102,04/05/2026,S,ZZA,10,150,10,1490,06/05/2026,Confirmed'].join('\n'))).sales;
    expect(one).toMatchObject({ tradeNumber: 'commsec:102', symbol: 'ZZA.AX', price: 150 });
    const other = [NUMBERED, 'T1,2025-02-03,ZZA,Made Up,ASX,10,100,BUY,AUD,1000,10,,,', 'T2,2026-05-04,ZZA,Made Up,ASX,-10,150,SELL,AUD,1500,10,,,'];
    expect(read(files({}, other))).toMatchObject({ broker: 'unknown', sales: [{ symbol: 'ZZA.AX', tradeNumber: null }] });
  });

  it('lists a sale once when two files overlap', () => {
    const lines = [HEAD, '03/02/2025,N1,B,ZZA,10,100,10', '04/05/2026,N3,S,ZZA,-5,150,10'];
    expect(read(files({ market: 'ASX' }, lines, lines)).sales).toHaveLength(1);
  });

  it('counts a sale after a split in the shares of its day, at what they cost', () => {
    const splits = { 'ZZA.AX': { splits: [{ date: '2025-06-02', factor: 2, label: '2-for-1' }], closes: { '2025-02-03': 50 } } };
    const result = read(files({ market: 'ASX', splits }, [HEAD, '03/02/2025,N1,B,ZZA,10,100,10', '04/05/2026,N3,S,ZZA,-10,80,10']));
    expect(result.sales[0].pieces).toEqual([{ shares: 10, boughtOn: '2025-02-03', cost: 505 }]);
    // Its splits could not be read, so which purchases were sold is not known.
    expect(read(files({ market: 'ASX', splits: { 'ZZA.AX': null } }, [HEAD, '03/02/2025,N1,B,ZZA,10,100,10', '04/05/2026,N3,S,ZZA,-10,80,10']))).toMatchObject({ sales: [], unmatchedSales: [], unkeptSales: ['ZZA.AX'] });
  });

  it('names a share whose sales have no day, no exchange, or a trade that cannot be read', () => {
    const undated = read(files({}, [NO_DAY, 'ZZA,Buy,10,100,AUD', 'ZZA,Sell,5,150,AUD']));
    expect(undated).toMatchObject({ sales: [], unkeptSales: ['ZZA.AX'] });
    const unplaced = read(files({}, [NO_MARKET, 'ZZA,2025-02-03,Buy,10,100', 'ZZA,2026-05-04,Sell,10,150']));
    expect(unplaced).toMatchObject({ sales: [], unkeptSales: ['ZZA'] });
    const unread = asx('03/02/2025,N1,B,ZZA,10,100,10', 'soon,N2,B,ZZA,10,100,10', '04/05/2026,N3,S,ZZA,-5,150,10');
    expect(unread).toMatchObject({ sales: [], unkeptSales: ['ZZA.AX'] });
  });
});

describe('the sales in an Interactive Brokers statement', () => {
  const trade = (code: string, day: string, quantity: number, price: number) => `Trades,Data,Order,Stocks,AUD,${code},"${day}, 10:30:00",${quantity},${price},0,0,-6,0,0,0,O`;
  const statement = (...held: string[]) => read(parseBrokerCsv([
    'Statement,Header,Field Name,Field Value',
    'Statement,Data,Period,"January 1, 2025 - December 31, 2025"',
    'Open Positions,Header,DataDiscriminator,Asset Category,Currency,Symbol,Quantity,Mult,Cost Price,Cost Basis,Close Price,Value,Unrealized P/L,Code',
    ...held,
    'Trades,Header,DataDiscriminator,Asset Category,Currency,Symbol,Date/Time,Quantity,T. Price,C. Price,Proceeds,Comm/Fee,Basis,Realized P/L,MTM P/L,Code',
    trade('ZZA', '2025-02-03', 10, 100), trade('ZZA', '2025-05-05', -4, 150), trade('ZZC', '2025-02-03', 3, 20), trade('ZZC', '2025-05-05', -3, 30),
  ].join('\n')));
  const position = (code: string, quantity: number) => `Open Positions,Data,Summary,Stocks,AUD,${code},${quantity},1,100,0,0,0,0,`;
  const kept = ({ sales, unkeptSales }: ReturnType<typeof statement>) => [sales.map(({ symbol }) => symbol).sort(), unkeptSales];

  it('gives a share it holds and sells with no purchase shown both a row and its sale with no purchase', () => {
    const result = read(parseBrokerCsv([
      'Statement,Header,Field Name,Field Value',
      'Statement,Data,Period,"January 1, 2025 - December 31, 2025"',
      'Open Positions,Header,DataDiscriminator,Asset Category,Currency,Symbol,Quantity,Mult,Cost Price,Cost Basis,Close Price,Value,Unrealized P/L,Code',
      position('ZZA', 6), position('ZZB', 1),
      'Trades,Header,DataDiscriminator,Asset Category,Currency,Symbol,Date/Time,Quantity,T. Price,C. Price,Proceeds,Comm/Fee,Basis,Realized P/L,MTM P/L,Code',
      trade('ZZA', '2025-05-05', -4, 150),
    ].join('\n')));
    expect(result.rows.map(({ symbol }) => symbol).sort()).toEqual(['ZZA.AX', 'ZZB.AX']);
    expect(result.salesWithNoPurchase).toMatchObject([{ symbol: 'ZZA.AX', soldOn: '2025-05-05', shares: 4, pieces: [] }]);
  });

  it('gives them where the trades come to what is held, sold out of included', () => {
    expect(kept(statement(position('ZZA', 6)))).toEqual([['ZZA.AX', 'ZZC.AX'], []]);
  });

  it('names the share instead where the trades do not', () => {
    expect(kept(statement(position('ZZA', 9)))).toEqual([['ZZC.AX'], ['ZZA.AX']]);
  });
});
