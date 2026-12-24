import { describe, expect, it } from 'vitest';
import { changeNotNow, MAX_NOT_NOW, normaliseNotNow } from '@/lib/not-now';

describe('the rows put away', () => {
  it('keeps each once, newest last, and drops what is not a key', () => {
    expect(changeNotNow(['a', 'b'], { add: 'a' })).toEqual(['b', 'a']);
    expect(changeNotNow(['a', 'b', 'c'], { drop: ['b', 'z'] })).toEqual(['a', 'c']);
    expect(normaliseNotNow(['a', '', 4, null, 'x'.repeat(401), 'a'])).toEqual(['a']);
    for (const bad of [null, undefined, 'a', { a: 1 }]) expect(normaliseNotNow(bad)).toEqual([]);
  });

  it('lets the oldest go when there are too many, or when they are too long to keep together', () => {
    const many = Array.from({ length: MAX_NOT_NOW + 5 }, (_, i) => `key-${i}`);
    expect(normaliseNotNow(many)).toEqual(many.slice(5));
    const long = Array.from({ length: 20 }, (_, i) => `${i}`.padEnd(300, '-'));
    expect(normaliseNotNow(long)).toEqual(long.slice(10));
    // The one just put away is always kept.
    expect(changeNotNow(long, { add: 'new' }).at(-1)).toBe('new');
  });
});
