import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { TickerPriceTile } from '@/components/tickers/TickerPriceTile';

const NOW = new Date('2026-12-10T20:45:00Z');

describe('the ticker page price tile (row 517)', () => {
  it('shows the price with the session it is from', () => {
    const html = renderToStaticMarkup(<TickerPriceTile symbol="NVDA" close={180.5} stamp="2026-12-09T21:00:00Z" now={NOW} />);
    expect(html).toContain('$180.50');
    expect(html).toContain('as of close, Wed 9 Dec');
  });
  it('marks a price that stopped updating as stale', () => {
    expect(renderToStaticMarkup(<TickerPriceTile symbol="NVDA" close={180.5} stamp="2026-12-03T21:00:00Z" now={NOW} />)).toContain('- stale');
  });
});
