import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { ExecutiveStrip, stripAsOf } from '@/components/ExecutiveStrip';
import { demoDashboardData } from '@/lib/demo-data';

const base = demoDashboardData.signals[0];
const NOW = new Date('2026-12-10T20:45:00Z');
const at = (symbol: string, lastUpdated: string) => ({ ...base, symbol, lastUpdated });

describe('the tile strip says what its figures are as of (row 596)', () => {
  it('uses the newest bar time and never claims a scan', () => {
    const text = stripAsOf([at('AAA', '2026-12-08T21:00:00Z'), at('BBB', '2026-12-09T21:00:00Z')], NOW);
    expect(text).toBe('As of close, Wed 9 Dec');
    expect(text).not.toMatch(/scan/i);
  });
  it('uses the price bar day when the feed was fetched on the next day', () => {
    const signal = { ...at('AAA', '2026-12-11T14:00:00Z'), priceDay: '2026-12-10', priceFinal: true };
    expect(stripAsOf([signal], new Date('2026-12-11T14:01:00Z'))).toBe('As of close, Thu 10 Dec');
  });
  it('is dropped when no tile has a readable time', () => {
    expect(stripAsOf([at('AAA', '')], NOW)).toBeNull();
    const html = renderToStaticMarkup(<ExecutiveStrip panels={[{ label: 'Your book', signals: [at('AAA', '')] }]} />);
    expect(html).not.toContain('As of last scan');
    expect(html).not.toContain('strip-as-of');
  });
});
