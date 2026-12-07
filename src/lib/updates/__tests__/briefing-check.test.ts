/**
 * The app's own check on a briefing item the writer sends: the same four rules as the worker's
 * guard, run again against the window of page text the model was shown. An item that fails is
 * dropped, never edited, and the grounding is never stored.
 */
import { describe, expect, it } from 'vitest';
import { checkBriefingItem, itemText, storedItem, tickerPrinted, type IncomingBriefingItem } from '../briefing-check';

const PAGE = [
  'Lumen Foundry raises $1.2 billion for photonic AI chips',
  '',
  'Lumen Foundry said on Tuesday it had raised $1.2 billion in a Series D round that values it at $9.8 billion.',
  'The money funds its second chip, L2, and reserves packaging capacity for 2 years.',
  'Its partner Nvidia (NASDAQ: NVDA) said it would buy chips from the second line.',
].join('\n');

function item(overrides: Partial<IncomingBriefingItem> = {}): IncomingBriefingItem {
  return {
    headline: 'Lumen Foundry',
    lead: 'Lumen Foundry raises $1.2 billion for photonic AI chips.',
    theme: 'semiconductors',
    desk: 'venture',
    listed: false,
    exchange: '',
    ticker: '',
    what_happened: 'Lumen Foundry raised $1.2 billion in a Series D at a $9.8 billion valuation.',
    why_it_matters: 'The money funds its second chip, L2, for 2 years of packaging capacity.',
    risks: 'Its power claims rest on its own tests.',
    not_disclosed: 'Revenue and losses.',
    sources: [{ label: 'Lumen Foundry press release', url: 'https://lumen.example/news/series-d' }],
    lyra_symbols: [],
    catch_up: false,
    grounding: PAGE,
    ...overrides,
  };
}

describe('checkBriefingItem', () => {
  it('passes an item whose every figure is on the page and that only reports', () => {
    expect(checkBriefingItem(item())).toEqual({ ok: true, reasons: [] });
  });

  it('drops an item with a figure the page does not print', () => {
    expect(checkBriefingItem(item({ what_happened: 'Lumen Foundry raised $1.5 billion in a Series D.' }))).toEqual({ ok: false, reasons: ['figure not in source'] });
    // A year is a figure like any other.
    expect(checkBriefingItem(item({ why_it_matters: 'Its second chip is due in 2027.' })).reasons).toEqual(['figure not in source']);
  });

  it('drops an item that advises, wherever the advice sits', () => {
    expect(checkBriefingItem(item({ risks: 'You should buy NVDA before the second line ships.' })).reasons).toContain('advice');
    expect(checkBriefingItem(item({ lead: 'Buy NVDA now.' })).reasons).toContain('advice');
  });

  it('drops a call on a share price, but not what a company says it will do', () => {
    expect(checkBriefingItem(item({ why_it_matters: 'The stock is likely to rally on the news.' })).reasons).toEqual(['price call']);
    expect(checkBriefingItem(item({ why_it_matters: 'Shares will begin trading on Nasdaq on Friday.' })).ok).toBe(true);
  });

  it('keeps a ticker only where the page prints it', () => {
    expect(checkBriefingItem(item({ listed: true, ticker: 'NVDA', exchange: 'NASDAQ' })).ok).toBe(true);
    expect(checkBriefingItem(item({ listed: true, ticker: 'AMD', exchange: 'NASDAQ' })).reasons).toEqual(['ticker not in source']);
  });

  it('drops an item with no page behind it', () => {
    expect(checkBriefingItem(item({ grounding: '   ' })).reasons).toContain('no source');
    expect(checkBriefingItem(item({ sources: [{ label: 'x', url: 'javascript:alert(1)' }] })).reasons).toContain('no source');
  });

  it('names every reason once', () => {
    const result = checkBriefingItem(item({ lead: 'Buy NVDA now at $1.5 billion.', listed: true, ticker: 'AMD' }));
    expect(result.ok).toBe(false);
    expect(result.reasons.sort()).toEqual(['advice', 'figure not in source', 'ticker not in source']);
  });
});

describe('tickerPrinted', () => {
  it('finds the ticker as a word of its own, never inside another word', () => {
    expect(tickerPrinted('NVDA', '(NASDAQ: NVDA)')).toBe(true);
    expect(tickerPrinted('ARM', 'ALARMING growth at ARMX')).toBe(false);
    expect(tickerPrinted('BRK.B', 'shares of BRK.B rose')).toBe(true);
    expect(tickerPrinted('', 'anything')).toBe(true);
  });
});

describe('storedItem and itemText', () => {
  it('stores the item without the page text it was checked against', () => {
    const stored = storedItem(item());
    expect(stored).not.toHaveProperty('grounding');
    expect(stored).toMatchObject({ headline: 'Lumen Foundry', sources: [{ url: 'https://lumen.example/news/series-d' }] });
  });

  it('checks everything a reader sees', () => {
    expect(itemText(item())).toContain('Lumen Foundry raises $1.2 billion');
    expect(itemText(item())).toContain('Revenue and losses.');
  });
});
