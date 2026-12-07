/** Every file here is invented from column names in public import guides - no real person's export. */
import { describe, expect, it } from 'vitest';
import { mergeImported, parseBrokerCsv, type ParseResult } from '../parse';

const read = (text: string) => {
  const result = parseBrokerCsv(text);
  if (!result.ok) throw new Error(result.error);
  return result as Extract<ParseResult, { ok: true }>;
};

describe('parseBrokerCsv', () => {
  it('CommSec trades: ASX symbols, Australian dates, sales off the oldest buy', () => {
    const result = read(
      [
        'Date,Reference,Type,Code,Description,Quantity,Unit Price,Brokerage,Net Amount',
        '03/02/2026,N1,B,CBA,"COMMONWEALTH BANK, FPO",10,100.00,10.00,1010.00',
        '05/03/2026,N2,B,CBA,COMMONWEALTH BANK,10,120.00,10.00,1210.00',
        '09/04/2026,N3,S,CBA,COMMONWEALTH BANK,15,130.00,10.00,1940.00',
      ].join('\r\n'),
    );
    expect(result.broker).toBe('commsec');
    expect(result.rows).toEqual([
      { symbol: 'CBA.AX', quantity: 5, averageBuyPrice: 120, brokerageFee: 5, purchaseDate: '2026-03-05' },
    ]);
    expect(result.issues).toEqual([]);
    expect(result.notes.join(' ')).toMatch(/oldest buys first/i);
  });

  it('a buy and sell file with no date column imports, and says so once', () => {
    const result = read(
      ['Symbol,Side,Units,Price,Currency', 'NVDA,Buy,10,100,USD', 'NVDA,Buy,5,120,USD', 'AMD,Buy,4,90,USD', 'NVDA,Sell,12,130,USD'].join('\n'),
    );
    expect(result.issues).toEqual([]);
    expect(result.rows).toEqual([
      { symbol: 'NVDA', quantity: 3, averageBuyPrice: 120, brokerageFee: 0 },
      { symbol: 'AMD', quantity: 4, averageBuyPrice: 90, brokerageFee: 0 },
    ]);
    expect(result.notes.filter((note) => /no date column/.test(note))).toEqual([
      'This file has no date column; rows are imported without a trade date.',
    ]);
    expect(result.notes).toContain('Sales are taken off your buys in the order the file lists them.');
  });

  it('without dates, a name sold beyond what is shown asks for a date column, not a longer range', () => {
    const result = read(['Symbol,Side,Units,Price,Currency', 'NVDA,Sell,12,130,USD', 'NVDA,Buy,5,120,USD'].join('\n'));
    expect(result.rows).toEqual([]);
    expect(result.issues.map((issue) => issue.reason)).toEqual([
      'This file has no dates, so the order of your NVDA trades cannot be worked out. Export a file with a date column.',
    ]);
  });

  it('Stake: the currency column decides the listing', () => {
    const result = read(
      [
        '﻿Trade Date,Symbol,Side,Units,Average Price,Fees,Currency',
        '2026-01-12,NVDA,Buy,3,$180.50,3.00,USD',
        '2026-01-13,BHP,Buy,20,45.20,3.00,AUD',
      ].join('\n'),
    );
    expect(result.broker).toBe('stake');
    expect(result.rows.map((row) => row.symbol)).toEqual(['NVDA', 'BHP.AX']);
    expect(result.rows[0]).toMatchObject({ quantity: 3, averageBuyPrice: 180.5, brokerageFee: 3 });
  });

  it('Interactive Brokers Flex trades: signed quantities, compact dates, negative commission', () => {
    const result = read(
      [
        '"Symbol","AssetClass","ListingExchange","CurrencyPrimary","Buy/Sell","TradeDate","Quantity","TradePrice","IBCommission"',
        '"AAPL","STK","NASDAQ","USD","BUY","20260105","10","200","-1"',
        '"AAPL","STK","NASDAQ","USD","SELL","20260206","-4","220","-1"',
        '"AAPL  260320C00200000","OPT","CBOE","USD","BUY","20260106","1","5","-1"',
        '"VOD","STK","LSE","GBP","BUY","20260107","100","0.7","-3"',
      ].join('\n'),
    );
    expect(result.broker).toBe('ibkr');
    expect(result.rows).toEqual([
      { symbol: 'AAPL', quantity: 6, averageBuyPrice: 200, brokerageFee: 0.6, purchaseDate: '2026-01-05' },
    ]);
    expect(result.issues.map((issue) => issue.reason).join(' ')).toMatch(/shares only/i);
    expect(result.issues.map((issue) => issue.reason).join(' ')).toMatch(/US and ASX/);
  });

  it('Interactive Brokers activity statement: open positions win over trades', () => {
    const result = read(
      [
        'Statement,Header,Field Name,Field Value',
        'Open Positions,Header,DataDiscriminator,Asset Category,Currency,Symbol,Quantity,Mult,Cost Price,Cost Basis',
        'Open Positions,Data,Summary,Stocks,USD,MSFT,"1,200",1,410.25,492300',
        'Open Positions,Data,Lot,Stocks,USD,MSFT,200,1,400,80000',
        'Open Positions,Total,,Stocks,USD,,,,,492300',
        'Trades,Header,DataDiscriminator,Asset Category,Currency,Symbol,Date/Time,Quantity,T. Price,Comm/Fee',
        'Trades,Data,Order,Stocks,USD,MSFT,"2026-03-02, 10:30:00",100,415,-1',
      ].join('\n'),
    );
    expect(result.broker).toBe('ibkr');
    expect(result.rows).toEqual([{ symbol: 'MSFT', quantity: 1200, averageBuyPrice: 410.25, brokerageFee: 0 }]);
  });

  it('leaves a whole name out when the file cannot account for it', () => {
    const result = read(
      [
        'Date,Reference,Type,Code,Quantity,Unit Price,Brokerage',
        '03/02/2026,N1,B,WOW,10,30,10',
        '04/02/2026,N2,S,WOW,25,31,10',
        'not a date,N3,B,TLS,10,4,10',
        '05/02/2026,N4,B,TLS,10,4,10',
      ].join('\n'),
    );
    expect(result.rows).toEqual([]);
    expect(result.issues.map((issue) => issue.symbol).sort()).toEqual(['TLS.AX', 'WOW.AX']);
    expect(result.issues.find((issue) => issue.symbol === 'WOW.AX')?.reason).toMatch(/longer date range/);
  });

  it('reads a share class written with a space, and a date written with a month name', () => {
    const result = read('Date,Code,Quantity,Price,Currency\n12 OCT 2026,BRK B,2,400,USD');
    expect(result.rows).toMatchObject([{ symbol: 'BRK-B', purchaseDate: '2026-10-12' }]);
  });

  it('refuses a file it cannot read instead of guessing', () => {
    expect(parseBrokerCsv('a,b,c\n1,2,3').ok).toBe(false);
    expect(parseBrokerCsv('').ok).toBe(false);
  });
});

describe('mergeImported (device book)', () => {
  const row = { symbol: 'CBA.AX', quantity: 5, averageBuyPrice: 120, brokerageFee: 5, purchaseDate: '2026-03-05' };

  it('does not double a name already held', () => {
    const typed = [{ symbol: 'cba.ax', quantity: 5, averageBuyPrice: 110 }];
    expect(mergeImported(typed, [row], 'skip')).toEqual({ holdings: typed, added: 0, held: ['CBA.AX'] });
  });

  it('replaces that name only when asked', () => {
    const kept = { symbol: 'NVDA', quantity: 1, averageBuyPrice: 100 };
    const result = mergeImported([{ symbol: 'CBA.AX', quantity: 99, averageBuyPrice: 1 }, kept], [row], 'replace');
    expect(result.holdings).toEqual([kept, row]);
  });
});
