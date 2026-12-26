/**
 * One made-up export for each broker layout the readers know, with made-up private details written into it in the
 * places a real one has them. No real person's file, name, number or trade is here. The layouts are the ones declared
 * in src/lib/portfolio-import/__tests__/fixture-shapes.test.ts.
 */

/** Made-up private details. None may be in a blanked file. */
export const PRIVATE = ['Quentin', 'Sampleperson', 'q.sample@example.com', '8675309', '14 Nowhere Lane'];

const MOOMOO = 'Side,Symbol,Name,Order Price,Order Qty,Order Amount,Status,Filled@Avg Price,Order Time,Order Type,Time-in-Force,Allow Pre-Market,Session,Trigger price,Position Opening,Markets,Currency,Order Source,Fill Qty,Fill Price,Fill Amount,Fill Time,Markets,Currency,Counterparty,Remarks,Platform Fees,Settlement Fees,Consolidated Audit Trail Fees,SEC Fees,Trading Activity Fees,Total';
const moomoo = (side, symbol, asked, status, filled, time, part, fee) =>
  `"${side}","${symbol}","Sample Co","2.43","${asked}","${(asked * 2.43).toFixed(2)}","${status}","${filled}","${time}","Limit","Day","","RTH","","","US","USD","","${part}","2.37","${part ? (part * 2.37).toFixed(2) : ''}","${part && time}","US","USD","","told Quentin","${fee}","","","","","${fee}"`;
const cmc = (code, id, side, day, price, quantity, consideration, undoes = '0') =>
  `8675309,QUENTIN SAMPLEPERSON,${code},${id},${side},,${day},${day},${price}.0000,1.000000,${price}.00000000,${quantity}.000000000,10.00,1.00,0.00,0.00,0.00,0.00,0.00,${consideration}.0000,${undoes}`;
const SHARESIGHT = ['Code', 'Market Code', 'Name', 'Date', 'Type', 'Qty', 'Price', 'Instrument Currency', 'Cost Base Per Share (nzd)', 'Brokerage', 'Brokerage Currency', 'Exch. Rate', 'Value', ''];
const SHARESIGHT_ASX = [
  ['CBA', 'ASX', 'Sample Bank', '03/02/2025', 'Buy', 10, 100, 'AUD', 110, 5, 'AUD', 0.9, 1111.11, ''],
  ['CBA', 'ASX', 'Sample Bank', '26/09/2025', 'Reinvestment', 1, 150, 'AUD', 160, 0, 'AUD', 0.9, 166.67, ''],
];
const SHARESIGHT_US = [['FOO', 'NASDAQ', 'FOO Inc', '05/03/2025', 'Buy', 3, 250, 'USD', 400, 4, 'NZD', 0.6, 1250, 'for Quentin']];

/** `lines` is a CSV and `sheets` a workbook. `market` is what the reader would answer when the file does not say. */
export const FILES = {
  'CommSec, Confirmations': {
    lines: [
      'Confirmation Number,Order Number,Trade Date,Buy/ Sell,Security,Units,Average Price ($),Brokerage (inc GST.),Net Proceeds ($),Settlement Date,Confirmation Status',
      '90000008,N90000008,10/11/2025,S,BHP,120,48.000,19.95,5740.05,12/11/2025,Confirmed',
      '90000006,N90000006,5/08/2025,B,BHP,50,40.000,10.00,2010.00,7/08/2025,Confirmed',
      '90000002,N90000002,3/02/2025,B,BHP,100,45.100,19.95,4529.95,5/02/2025,Confirmed',
      // The same trade listed twice, a cancelled one, and a sale of more than was bought.
      '90000002,N90000002,3/02/2025,B,BHP,100,45.100,19.95,4529.95,5/02/2025,Confirmed',
      '90000009,N90000009,4/02/2025,B,A2M,200,6.500,10.00,1310.00,6/02/2025,Cancelled',
      '90000010,N90000010,4/02/2025,S,WES,20,75.000,10.00,1490.00,6/02/2025,Confirmed',
    ],
  },
  'CommSec, account Transactions': {
    lines: [
      'Date,Reference,Details,Debit($),Credit($),Balance($)',
      '12/11/2025,C91000002,S 400 CBA @ 150.000000,,59928.00,61749.00',
      '10/11/2025,C92000006,REVERSAL S 20 WES @ 75.000000,1490.00,,1821.00',
      '20/08/2025,R0001,Direct Credit CBA DIVIDEND,,2000.00,3311.00',
      '12/06/2025,C92000004,S 20 WES @ 75.000000,,1490.00,1311.00',
      '16/04/2025,C91000001,B 1000 CBA @ 120.000000,120144.00,,-179.00',
      '15/04/2025,P0001,Direct Transfer QUENTIN SAMPLEPERSON 8675309,,119965.00,119965.00',
      '10/03/2025,C92000003,B 20 WES @ 70.000000,1410.00,,0.00',
    ],
  },
  'CommSec, holdings': {
    lines: [
      'Holdings as at 19/12/2025',
      'Account: 8675309 QUENTIN SAMPLEPERSON',
      'Code,Avail Units,Purchase($),Last($),Mkt Value($),Profit / Loss($),Profit / Loss(%),Change($),Chg Value($)',
      ',,,,,,,,',
      'BHP,30,40.000,44.000,"1,320.00",120.00,10.00,0.250,7.50',
      'CBA,10,120.000,150.000,"1,500.00",300.00,25.00,-1.100,-11.00',
      ',,,,,,,,',
      'Total,,,,"2,820.00",420.00,17.50,,-3.50',
    ],
  },
  'Stake, Investment activity': {
    sheets: {
      Summary: [['Report Type: Investment Activity'], ['Name: Quentin Sampleperson'], ['Address', '14 Nowhere Lane'], ['Statement Date: 2023-07-01 - 2024-06-30']],
      'Aus Equities': [
        ['Trade Date', 'Settlement Date', 'Symbol', 'Name', 'Side', 'Trade Identifier', 'Units', 'Avg. Price', 'Value', 'Fees', 'GST', 'Total Value', 'Currency'],
        ['2024-02-05', '2024-02-07', 'VAS', 'Vanguard Australian Shares Index ETF', 'Buy', '70000001', 37, 100.39, 3714.43, 2.73, 0.27, 3717.43, 'AUD'],
      ],
      'Wall St Equities': [
        ['Trade Date', 'Settlement Date', 'Symbol', 'Name', 'Side', 'Trade Identifier', 'Units', 'Avg. Price', 'Value', 'Fees', 'GST', 'Total Value', 'Currency', 'AUD/USD rate'],
        ['2024-03-01', '2024-03-05', 'AAPL', 'Apple Inc.', 'Buy', '70000003', 5.25, 180, 945, 3, 0, 948, 'USD', 0.66],
        ['2024-05-06', '2024-05-08', 'MSFT', 'Microsoft Corporation', 'Buy', '70000004', 4, 400, 1600, 3, 0, 1603, 'USD', 0.66],
        ['2024-09-02', '2024-09-03', 'AAPL', 'Apple Inc.', 'Sell', '70000006', 5.25, 200, -1050, 3, 0, 1047, 'USD', 0.66],
      ],
    },
  },
  'Interactive Brokers, activity statement': {
    lines: [
      'Statement,Header,Field Name,Field Value',
      'Statement,Data,Title,Activity Statement',
      'Statement,Data,Period,"January 1, 2024 - December 31, 2024"',
      'Account Information,Header,Field Name,Field Value',
      'Account Information,Data,Name,Quentin Sampleperson',
      'Account Information,Data,Account,U8675309',
      'Account Information,Data,Base Currency,AUD',
      'Open Positions,Header,DataDiscriminator,Asset Category,Currency,Symbol,Quantity,Mult,Cost Price,Cost Basis,Close Price,Value,Unrealized P/L,Code',
      'Open Positions,Data,Summary,Stocks,AUD,CBA,7,1,120,840,150,1050,210,',
      'Open Positions,Data,Summary,Stocks,USD,MSFT,3,1,400.25,1200.75,450,1350,149.25,',
      'Open Positions,Total,,Stocks,USD,,,,,1200.75,,1350,149.25,',
      'Trades,Header,DataDiscriminator,Asset Category,Currency,Symbol,Date/Time,Quantity,T. Price,C. Price,Proceeds,Comm/Fee,Basis,Realized P/L,MTM P/L,Code',
      'Trades,Data,Order,Stocks,USD,MSFT,"2024-05-06, 09:45:00",4,400,402,-1600,-1,1601,0,8,O',
      'Trades,Data,Order,Stocks,USD,MSFT,"2024-08-06, 09:45:00",-1,410,409,410,-1,-400.25,8.75,1,C',
      'Trades,SubTotal,,Stocks,USD,MSFT,,3,,,-1190,-2,1200.75,8.75,9,',
    ],
  },
  'Interactive Brokers, Flex Query': {
    lines: [
      '"ClientAccountID","CurrencyPrimary","AssetClass","Symbol","ListingExchange","TradeID","TradeDate","Quantity","TradePrice","IBCommission","Buy/Sell","LevelOfDetail"',
      '"U8675309","USD","STK","AAPL","NASDAQ","","20240301","5","180","-1","BUY","ORDER"',
      '"U8675309","USD","STK","AAPL","NASDAQ","600000001","20240301","2","180","-0.4","BUY","EXECUTION"',
      '"U8675309","USD","STK","AAPL","NASDAQ","600000002","20240301","3","180","-0.6","BUY","EXECUTION"',
      '"U8675309","USD","STK","AAPL","NASDAQ","600000003","20240902","-1","200","-1","SELL","EXECUTION"',
      '"U8675309","USD","OPT","AAPL  250117C00150000","CBOE","600000004","20241104","1","5.2","-1.05","BUY","EXECUTION"',
    ],
  },
  'Interactive Brokers, Transaction History': {
    market: 'US',
    lines: [
      'Statement,Header,Field Name,Field Value',
      'Statement,Data,Title,Transaction History',
      'Transaction History,Header,Date,Account,Description,Transaction Type,Symbol,Quantity,Price,Gross Amount ,Commission,Net Amount',
      'Transaction History,Data,2025-11-10,U8675309,SAMPLE FUND,Sell,VT,-4.0,120.0,480.0,-1.0,479.0',
      'Transaction History,Data,2025-11-03,U8675309,VT Cash Dividend USD 0.50 per Share,Dividend,VT,-,-,5.0,-,5.0',
      'Transaction History,Data,2025-02-03,U8675309,SAMPLE FUND,Buy,VT,10.0,100.0,-1000.0,-1.0,-1001.0',
    ],
  },
  'SelfWealth, Movements': {
    market: 'ASX',
    lines: [
      'Trade Date,Settlement Date,Action,Reference,Code,Name,Units,Average Price,Consideration,Brokerage,Total',
      '2025-02-03 00:00:00,2025-02-05 00:00:00,Buy,2000001,CBA,SAMPLE BANK,10,100.000000,1000.0000,9.50,1009.50',
      '2025-06-10 00:00:00,2025-06-10 00:00:00,In,2000003,BHP,FROM Quentin,3,,,,',
      '2025-11-09 00:00:00,2025-11-11 00:00:00,Sell,2000004,CBA,SAMPLE BANK,4,160.000000,640.0000,9.50,630.50',
    ],
  },
  'CMC Invest, Confirmations': {
    lines: [
      'Account Number,Account Name,AsxCode,Confirmation Number,Order Type,As at Date,Trade Date,Settlement Date,Avg Price,Exch Rate,Price,Quantity,Brokerage,GST,Stampduty,Application Fee,OtherCharge,Fee,Discount,Consideration,Reverse Confirmation Number',
      cmc('CBA', '30000004', 'Sell', '2025-11-09', 160, 4, 629),
      cmc('CBA', '30000001', 'Buy', '2025-02-03', 100, 10, 1011),
      cmc('BHP', '30000002', 'Buy', '2025-03-05', 40, 100, 4011),
      cmc('BHP', '30000003', 'Buy', '2025-03-05', 40, 100, 4011, '30000002'),
    ],
  },
  'nabtrade, Confirmations': {
    lines: [
      'Date,Confirmation No.,Code,Quantity,Action,Avg. price,Fees,Settl. value',
      '09/11/2025,40000004,CBA.ASX,4.000000,Sell,160.00,14.95,625.05',
      '05/03/2025,40000003,BHP.ASX,100.000000,Buy,40.00,14.95,4014.95',
      '03/02/2025,40000001,CBA.ASX,10.000000,Buy,100.00,14.95,1014.95',
    ],
  },
  'Superhero, Transaction Statement': {
    market: 'ASX',
    lines: [
      'Transaction Statement',
      'Quentin Sampleperson',
      'Account,8675309',
      'From,01/01/2025',
      'q.sample@example.com',
      '',
      'Transaction Date,Settlement Date,Security,Security Code,Transaction Type,Quantity,Average Price,Net Amount,Brokerage,GST,Tax',
      '03/02/2025,05/02/2025,Sample Bank,CBA,Buy,10,$100.00,"-$1,000.00",$5.00,$0.45,$0.00',
      '05/03/2025,07/03/2025,Sample Miner,BHP,Buy,100,$40.00,"-$4,000.00",$5.00,$0.45,$0.00',
      '09/11/2025,11/11/2025,Sample Bank,CBA,Sell,4,$160.00,$640.00,$5.00,$0.45,$0.00',
      'TOTAL,,,,,,,"-$4,360.00",$15.00,$1.35,$0.00',
    ],
  },
  'Bell Direct, Contract Note History': {
    market: 'ASX',
    sheets: {
      'Contract Note History': [
        ['Contract Note History Report for client ID:', '8675309'],
        ['Date Created', 'Date Completed', 'Settlement Date', 'Order', 'Buy/Sell', 'Stock Code', 'Description', 'Quantity', 'Average Transacted Price', 'Trade Value', 'Brokerage', 'Contract'],
        ['03 Feb 2025 10:47', '03 Feb 2025 10:47', '05 Feb 2025', '50000001', 'Buy', 'CBA', 'Buy 10 CBA @ Market To Limit $100.00', 10, 100, 1000, 15, '60000001'],
        ['09 Nov 2025 14:30', '09 Nov 2025 14:30', '11 Nov 2025', '50000003', 'Sell', 'CBA', 'Sell 4 CBA @ Market To Limit $160.00', 4, 160, 640, 15, '60000003'],
      ],
    },
  },
  'moomoo, order history': {
    lines: [
      MOOMOO,
      moomoo('Sell', 'ACME', 83, 'Filled', '83@3.00', 'Nov 10, 2026 10:00:00 ET', '83', '1.54'),
      moomoo('Buy', 'ACME', 500, 'Cancelled', '', 'Jun 9, 2026 09:31:00 ET', '', ''),
      moomoo('Buy', 'ACME', 183, 'Filled', '183@2.36454', 'Jun 8, 2026 04:57:06 ET', '83', '1.83'),
      '"","","","","","","","","","","","","","","","","","","100","2.36","236.00","Jun 8, 2026 04:57:06 ET","US","USD","","","","","","","",""',
      moomoo('Buy', 'WIDG', 1000, 'Partially Cancelled', '40@5.00', 'Jun 10, 2026 11:00:00 ET', '40', '1.00'),
    ],
  },
  'Webull, orders': {
    market: 'US',
    lines: [
      'Name,Symbol,Side,Status,Filled,Total Qty,Price,Avg Price,Time-in-Force,Placed Time,Filled Time',
      'Sample Co,ACME,Sell,Filled,4,4,120.00,120.50,DAY,11/10/2025 10:00:00 EST,11/10/2025 10:00:01 EST',
      'Sample Co,ACME,Buy,Cancelled,0,50,90.00,,DAY,03/04/2025 10:00:00 EST,',
      'Sample Co,ACME,Buy,Filled,10,10,@100.00,99.50,GTC,02/03/2025 09:53:38 EST,02/04/2025 09:53:38 EST',
    ],
  },
  'Sharesies, Transaction Report': {
    lines: [
      'Trade ID,Trade date,Instrument code,Instrument name,Market code,Quantity,Price,Transaction type,Currency,Amount,Transaction fee,Transaction method,Portfolio,Initiated by',
      'a-1,2025-02-03 20:00:01.120000 (UTC),ACME,Acme Sample Inc,NASDAQ,10.00000000,90.000,BUY,usd,900,2.00000,BUY,Growth,Quentin',
      'a-2,2025-11-10 15:30:00.000000 (UTC),ACME,Acme Sample Inc,NASDAQ,4.12500000,120.000,SELL,usd,495,2.00000,SELL,Growth,Quentin',
      'a-3,2025-03-05 23:00:01.000000 (UTC),CBA,Sample Bank,ASX,5.00000000,100.000,BUY,aud,500,1.50000,BUY,Growth,Quentin',
      'a-4,2025-03-05 23:00:01.000000 (UTC),KIWI,Sample Kiwi,NZX,5.00000000,2.000,BUY,nzd,10,0.10000,BUY,Growth,Quentin',
    ],
  },
  'Pearler, historical trades': {
    lines: [
      'Symbol,Exchange,Trade Date,Trade Type,Quantity,Price,Brokerage Fee',
      'CBA,ASX,03/02/2025,Buy,10,100,6.50',
      'CBA,ASX,09/11/2025,Sell,4,160,6.50',
    ],
  },
  'Sharesight, All Trades': {
    lines: [
      'Quentin Portfolio - All Trades Report between 2025-01-01 and 2025-12-24,,,,,,,,,,,,',
      ',,,,,,,,,,,,',
      'Market,Code,Name,Type,Date,Quantity,Price *,Brokerage *,Currency,Exchange Rate,Value,,Comments',
      'NASDAQ,FOO,FOO Inc,Buy,03/02/2025,10,250,5,USD,1.5,1666.67,All Trades,ask Quentin',
      'NASDAQ,FOO,FOO Inc,Sell,09/11/2025,-4,300,5,USD,1.5,-800,All Trades,',
      ',,,,,,,,,,,,',
      '* Prices and brokerage are specified in market currency.,,,,,,,,,,,,',
    ],
  },
  'Sharesight, All Trades workbook': {
    sheets: {
      Combined: [['Quentin Portfolio'], [''], SHARESIGHT, ...SHARESIGHT_ASX, ...SHARESIGHT_US],
      ASX: [['Quentin Portfolio'], [''], ['ASX'], SHARESIGHT, ...SHARESIGHT_ASX],
      NASDAQ: [['Quentin Portfolio'], [''], ['NASDAQ'], SHARESIGHT, ...SHARESIGHT_US],
    },
  },
};
