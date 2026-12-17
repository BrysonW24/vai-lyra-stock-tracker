import { describe, expect, it } from 'vitest';
import { didNotLoadHeadline, moreHref, openPanels } from '@/lib/ticker-more';

describe('the More about screen addresses', () => {
  it('opens nothing when nothing is named, and drops words it does not know', () => {
    expect(openPanels(undefined)).toEqual([]);
    expect(openPanels('')).toEqual([]);
    expect(openPanels('nonsense,<script>')).toEqual([]);
  });

  it('names the open panels in the screen order, each once', () => {
    expect(openPanels('insider,figures,insider')).toEqual(['figures', 'insider']);
  });

  it('opens the chart for a full-setup link', () => {
    expect(openPanels(undefined, 'setup')).toEqual(['chart']);
    expect(openPanels('figures', 'setup')).toEqual(['figures', 'chart']);
  });

  it('a row opens its panel when shut and shuts it when open, keeping the rest', () => {
    expect(moreHref('NVDA', [], 'figures')).toBe('/tickers/NVDA/more?open=figures');
    expect(moreHref('NVDA', ['figures'], 'insider')).toBe('/tickers/NVDA/more?open=figures%2Cinsider');
    expect(moreHref('NVDA', ['figures', 'insider'], 'figures')).toBe('/tickers/NVDA/more?open=insider');
    expect(moreHref('NVDA', ['figures'], 'figures')).toBe('/tickers/NVDA/more');
  });

  it('keeps the setup view and encodes the symbol', () => {
    expect(moreHref('BRK-B', ['chart'], 'prices', 'setup')).toBe('/tickers/BRK-B/more?open=chart%2Cprices&view=setup');
    expect(moreHref('BHP.AX', [], 'chart')).toBe('/tickers/BHP.AX/more?open=chart');
  });

  it('shuts the chart that a full-setup link opened, and leaves it shut', () => {
    const open = openPanels(undefined, 'setup');
    expect(open).toEqual(['chart']);
    const shut = moreHref('NVDA', open, 'chart', 'setup');
    expect(shut).toBe('/tickers/NVDA/more');
    const next = new URL(shut, 'https://x.test').searchParams;
    expect(openPanels(next.get('open') ?? undefined, next.get('view') ?? undefined)).toEqual([]);
  });

  it('keeps the full-setup chart open while another row is opened', () => {
    const open = openPanels(undefined, 'setup');
    const next = new URL(moreHref('NVDA', open, 'figures', 'setup'), 'https://x.test').searchParams;
    expect(openPanels(next.get('open') ?? undefined, next.get('view') ?? undefined)).toEqual(['figures', 'chart']);
  });

  it('counts what did not load in words', () => {
    expect(didNotLoadHeadline(1)).toBe('One of these did not load.');
    expect(didNotLoadHeadline(2)).toBe('Two of these did not load.');
  });
});
