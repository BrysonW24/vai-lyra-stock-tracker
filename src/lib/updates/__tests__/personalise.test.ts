/**
 * The in-app cut of a briefing is the worker's cut, case for case: the vector in
 * contracts/updates/personalise-vector.json was generated from workers/stock_scanner/
 * briefing_subscribers.personalise (which orders every subscriber's Telegram and email copy), and
 * tests/test_personalise_vector.py pins the Python side to the same file. Change either function
 * and one of the two fails.
 */
import { describe, expect, it } from 'vitest';
import vector from '../../../../contracts/updates/personalise-vector.json';
import { itemFromPayload, type BriefingItem } from '@/lib/briefing';
import { itemSymbols, personalise } from '../personalise';

const items = vector.items.map(itemFromPayload).filter((item): item is BriefingItem => item !== null);

describe('personalise matches the worker on every case in the shared vector', () => {
  it('reads every item in the vector', () => {
    expect(items).toHaveLength(vector.items.length);
  });

  for (const testCase of vector.cases) {
    it(testCase.name, () => {
      const cut = personalise(items, testCase.reader);
      expect({
        holdings_items: cut.holdingsItems.map((item) => item.headline),
        topic_items: cut.topicItems.map((item) => item.headline),
        matched: cut.matched,
        note: cut.note,
        themes_first: cut.themesFirst,
        desks: cut.desks,
      }).toEqual(testCase.expected);
    });
  }
});

describe('itemSymbols', () => {
  it('is the scanned symbols an item names plus its own ticker, upper case', () => {
    const [nvidia] = items;
    expect([...itemSymbols(nvidia!)]).toEqual(['NVDA']);
    expect([...itemSymbols({ ...nvidia!, lyraSymbols: ['amd', 'NVDA'], ticker: 'nvda' })].sort()).toEqual(['AMD', 'NVDA']);
  });
});

describe('a reader on the device', () => {
  it('matches holdings whatever case they were typed in, and keeps the book order otherwise', () => {
    const cut = personalise(items, { holdings: ['nvda'], topics: [] });
    expect(cut.holdingsItems.map((item) => item.headline)).toEqual(['Nvidia data centre']);
    expect(cut.topicItems).toHaveLength(items.length - 1);
  });
});
