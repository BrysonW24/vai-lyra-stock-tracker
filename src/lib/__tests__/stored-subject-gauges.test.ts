import { describe, expect, it } from 'vitest';
import { regionWords, subjectParts } from '@/lib/stored-subject';
import contract from '../../../contracts/market-events.json';

describe('a market gauge stored by its code', () => {
  it('reads as the name a reader knows, with its kind, and keeps the code', () => {
    expect(subjectParts('^TWII', 'asia')).toEqual({ name: 'Taiex', kind: 'Index', region: 'Asia', code: '^TWII' });
    expect(subjectParts('^GSPC', 'us')).toEqual({ name: 'S&P 500', kind: 'Index', region: 'United States', code: '^GSPC' });
  });

  it('names every index the market events job can record', () => {
    for (const index of contract.indexes) {
      const part = subjectParts(index.symbol, index.region);
      expect(part.kind, index.symbol).toBe('Index');
      expect(part.name, index.symbol).not.toMatch(/\^/);
    }
  });

  it('leaves a share ticker as it is, with no kind, so the row can still find its company', () => {
    expect(subjectParts('NOW', 'us')).toEqual({ name: 'NOW', kind: '', region: 'United States' });
    // A share on the world board too: its code is what a reader types.
    expect(subjectParts('2330.TW', 'asia')).toEqual({ name: '2330.TW', kind: '', region: 'Asia' });
  });

  it('leaves a code it does not know exactly as stored', () => {
    expect(subjectParts('^NOPE', 'us').name).toBe('^NOPE');
  });
});

describe('a stored region in words', () => {
  it('says Asia and Europe, not the upper-cased code', () => {
    expect(regionWords('asia')).toBe('Asia');
    expect(regionWords('europe')).toBe('Europe');
    expect(regionWords('us')).toBe('United States');
  });
  it('still upper-cases a code it does not know', () => {
    expect(regionWords('latam')).toBe('LATAM');
  });
});
