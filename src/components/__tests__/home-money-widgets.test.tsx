import { describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { createElement, type ReactNode } from 'react';
import type { WatchlistRow } from '@/types/scanner';
import { demoDashboardData } from '@/lib/demo-data';

vi.mock('next/link', () => ({
  default: ({ href, children, prefetch, ...rest }: { href: string; children?: ReactNode; prefetch?: boolean }) =>
    createElement('a', { href, 'data-prefetch': String(prefetch), ...rest }, children),
}));

import { SimpleNearLevels, distanceWords, nearLevelRows } from '@/components/simple/SimpleNearLevels';
import { SimpleCheckNext } from '@/components/simple/SimpleCheckNext';
import { WatchlistTriggerBoard } from '@/components/WatchlistTriggerBoard';
import { formatCompactCurrency } from '@/lib/format';
import type { CalendarEvent } from '@/lib/calendar';

const base = demoDashboardData.watchlist[0];
const row = (symbol: string, over: Partial<WatchlistRow>): WatchlistRow => ({ ...base, symbol, companyName: symbol, ...over });

describe('Names near your price levels', () => {
  it('lists names within the approaching distance either side, closest first, three at most', () => {
    const rows = [
      row('AAA', { targetBuyZone: 100, distanceToTarget: 4.2 }),
      row('BBB', { targetBuyZone: 170, distanceToTarget: -1.1 }),
      row('CCC', { targetBuyZone: 50, distanceToTarget: 9 }),
      row('DDD', { targetBuyZone: 20, distanceToTarget: 0.2 }),
      row('EEE', { targetBuyZone: 30, distanceToTarget: 2.5 }),
    ];
    expect(nearLevelRows(rows).map((r) => r.symbol)).toEqual(['DDD', 'BBB', 'EEE', 'AAA']);
    const html = renderToStaticMarkup(<SimpleNearLevels rows={rows} />);
    expect(html).toContain('Names near your price levels');
    expect(html).toContain('1% below');
    expect(html).toContain('Under 1% above');
    expect(html).toContain('3% above');
    expect(html).not.toContain('AAA');
    expect(html).not.toContain('CCC');
  });

  it('leaves out a level it cannot read, a name not scanned and a score-only rule', () => {
    const rows = [
      row('AAA', { targetBuyZone: 100, distanceToTarget: 1, levelUnchecked: true }),
      row('BBB', { targetBuyZone: 100, distanceToTarget: 1, scanned: false }),
      row('CCC', { targetBuyZone: null, distanceToTarget: 0 }),
      row('DDD', { targetBuyZone: 100, distanceToTarget: Number.NaN }),
    ];
    expect(nearLevelRows(rows)).toEqual([]);
    const html = renderToStaticMarkup(<SimpleNearLevels rows={rows} />);
    expect(html).toContain('None near a level');
    expect(html).toContain('href="/watchlist"');
  });

  it('says At your level only at a distance of exactly 0, and never rounds a gap under 1% onto the level', () => {
    expect(distanceWords(0)).toBe('At your level');
    expect(distanceWords(0.4)).toBe('Under 1% above');
    expect(distanceWords(-0.4)).toBe('Under 1% below');
    expect(distanceWords(-0.999)).toBe('Under 1% below');
    expect(distanceWords(1)).toBe('1% above');
    expect(distanceWords(-2.6)).toBe('3% below');
  });

  it('marks the demo as sample and never prefetches a reader name', () => {
    const html = renderToStaticMarkup(<SimpleNearLevels rows={[row('AAA', { targetBuyZone: 100, distanceToTarget: 1 })]} sample />);
    expect(html).toContain('Sample');
    expect(html).toContain('href="/tickers/AAA" data-prefetch="false"');
  });
});

describe('a level in its listing currency', () => {
  it('shows an ASX level in A$, a US level in $, and a London level as a plain number', () => {
    const rows = [
      row('BHP.AX', { targetBuyZone: 45, distanceToTarget: 1 }),
      row('VOD.L', { targetBuyZone: 72.5, distanceToTarget: 2 }),
      row('NVDA', { targetBuyZone: 170, distanceToTarget: 3 }),
    ];
    const html = renderToStaticMarkup(<SimpleNearLevels rows={rows} />);
    expect(html).toContain('A$45.00');
    expect(html).toContain('>72.5<');
    expect(html).not.toContain('$72.5');
    expect(html).toContain('$170.00');
  });

  it('the old board on /today names the level and the price now the same way', () => {
    const html = renderToStaticMarkup(
      <WatchlistTriggerBoard rows={[
        row('BHP.AX', { targetBuyZone: 45, currentPrice: 44.1, distanceToTarget: 1, triggerState: 'approaching' }),
        row('VOD.L', { targetBuyZone: 72.5, currentPrice: 71.25, distanceToTarget: 2, triggerState: 'approaching' }),
      ]} />,
    );
    expect(html).toContain('your A$45.00 buy zone');
    expect(html).toContain('A$44.10');
    expect(html).not.toMatch(/[^A]\$44\.10/);
    expect(html).toContain('your 72.5 buy zone');
    expect(html).toContain('71.25');
    expect(html).not.toContain('$72.5');
    expect(html).not.toContain('$71.25');
  });
  it('the old board on /today shows a US name in $ and an ASX name in A$, for the level and the price now', () => {
    const html = renderToStaticMarkup(
      <WatchlistTriggerBoard rows={[
        row('NVDA', { targetBuyZone: 170, currentPrice: 171.5, distanceToTarget: 1, triggerState: 'approaching' }),
        row('BHP.AX', { targetBuyZone: 45, currentPrice: 44.1, distanceToTarget: 1, triggerState: 'approaching' }),
      ]} />,
    );
    expect(html).toContain('your $170.00 buy zone');
    expect(html).toContain('$171.50');
    expect(html).not.toContain('A$171.50');
    expect(html).toContain('your A$45.00 buy zone');
    expect(html).toContain('A$44.10');
    expect(html).not.toMatch(/[^A]\$44\.10/);
  });
});

describe('compact money in its own currency', () => {
  it('keeps $ for a US holding, A$ for an ASX one, and no sign when the currency is unknown', () => {
    expect(formatCompactCurrency(12_340)).toBe('$12.3K');
    expect(formatCompactCurrency(12_340, 'AUD')).toBe('A$12.3K');
    expect(formatCompactCurrency(2_500_000, 'AUD')).toBe('A$2.5M');
    expect(formatCompactCurrency(12_340, 'unknown')).toBe('12.3K');
    expect(formatCompactCurrency(450, 'AUD')).toBe('A$450.00');
  });
});

describe('What to check next', () => {
  it('says what happened to a name, and never offers to buy, sell or hold', () => {
    const html = renderToStaticMarkup(
      <SimpleCheckNext
        signals={[{ symbol: 'NVDA', companyName: 'NVIDIA', score: 82, status: 'strong_setup' }]}
        portfolio={[{ symbol: 'TSLA', unrealisedPnl: -900, marketValue: 4100, riskState: 'elevated' }]}
        watchlist={[{ symbol: 'AMD', triggerState: 'approaching' }]}
      />,
    );
    expect(html).toContain('What to check next');
    expect(html).toContain('TSLA');
    expect(html).toContain('Against cost');
    expect(html).toContain('NVDA');
    expect(html).toContain('href="/tickers/NVDA" data-prefetch="false"');
    expect(html).not.toMatch(/\b(buy|sell|hold)\b/i);
    expect(html).not.toContain('Add to watchlist');
  });

  it('leaves the company blank for a name the scan has no company for, so the ticker shows once', () => {
    const html = renderToStaticMarkup(
      <SimpleCheckNext signals={[]} portfolio={[{ symbol: 'TSLA', unrealisedPnl: -900, marketValue: 4100, riskState: 'elevated' }]} watchlist={[]} />,
    );
    const text = html.replace(/<[^>]+>/g, ' ');
    expect(text.match(/\bTSLA\b/g)).toHaveLength(1);
  });

  it('shows the header and one line when nothing is new', () => {
    const html = renderToStaticMarkup(<SimpleCheckNext signals={[]} portfolio={[]} watchlist={[]} />);
    expect(html).toContain('Nothing new');
  });

  const friday = { open: false, day: 'Friday' };
  /** Each row's words, without the letter a logo falls back to. */
  const rowsOf = (html: string) =>
    html.split('<li').slice(1).map((part) => `<li${part}`.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().replace(/^[A-Z] (?=[A-Z])/, ''));

  it('says the day of the close each fact is from, and "Now strong" only for a score that crossed the line then', () => {
    const at = (scoreDelta: number) =>
      rowsOf(renderToStaticMarkup(
        <SimpleCheckNext
          signals={[{ symbol: 'NVDA', companyName: 'NVIDIA', score: 82, scoreDelta, status: 'strong_setup' }]}
          portfolio={[{ symbol: 'TSLA', unrealisedPnl: -900, marketValue: 4100, riskState: 'elevated' }]}
          watchlist={[{ symbol: 'AMD', triggerState: 'approaching' }]}
          session={friday}
        />,
      ));
    const crossed = at(9);
    expect(crossed[0]).toMatch(/^TSLA .*-18% Against cost/);
    expect(crossed.find((row) => row.startsWith('AMD'))).toMatch(/Fri Near level/);
    expect(crossed.find((row) => row.startsWith('NVDA'))).toMatch(/Fri Now strong/);
    // 82 up 2 was 80 before: already past the line, so nothing about it is new.
    const already = at(2).find((row) => row.startsWith('NVDA'));
    expect(already).toMatch(/Fri Strong/);
    expect(already).not.toContain('Now strong');
  });

  it('gives a name one row, its loss before its level', () => {
    const rows = rowsOf(renderToStaticMarkup(
      <SimpleCheckNext
        signals={[]}
        portfolio={[{ symbol: 'TSLA', unrealisedPnl: -900, marketValue: 4100, riskState: 'elevated' }]}
        watchlist={[{ symbol: 'TSLA', triggerState: 'triggered' }]}
        session={friday}
      />,
    ));
    expect(rows).toHaveLength(1);
    expect(rows[0]).toContain('Against cost');
  });

  it('lists a held or watched name that reports today, once, after a loss and before the rest, and no other name', () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    // Mon 21 Dec 2026, 10am in New York.
    vi.setSystemTime(new Date('2026-12-21T15:00:00Z'));
    try {
      const report = (ticker: string, date = '2026-12-21'): CalendarEvent => ({ id: `earnings-${ticker}`, date, type: 'earnings', ticker, title: `${ticker} Earnings`, importance: 'high' });
      const rows = rowsOf(renderToStaticMarkup(
        <SimpleCheckNext
          signals={[]}
          portfolio={[{ symbol: 'TSLA', unrealisedPnl: -900, marketValue: 4100, riskState: 'elevated' }]}
          watchlist={[{ symbol: 'AMD', triggerState: 'approaching' }, { symbol: 'NVDA', triggerState: 'approaching' }]}
          session={friday}
          events={[report('NVDA'), report('ZZZ'), report('AMD', '2026-12-22')]}
        />,
      ));
      expect(rows.map((row) => row.split(' ')[0])).toEqual(['TSLA', 'NVDA', 'AMD']);
      expect(rows[1]).toMatch(/Today Earnings/);
      expect(rows[2]).toMatch(/Fri Near level/);
    } finally {
      vi.useRealTimers();
    }
  });
});
