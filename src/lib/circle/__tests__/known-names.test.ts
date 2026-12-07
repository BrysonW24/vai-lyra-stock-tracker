import { describe, expect, it } from 'vitest';
import { readNamesReply } from '../commands';
import { PILOT_LINE } from '../ui';

describe('a name Lyra scans is a name it knows at sign-up', () => {
  it('saves scanned names and still asks about the ones that are everyday words', () => {
    expect(readNamesReply('tsla META googl')).toEqual({ kind: 'names', symbols: ['TSLA', 'META', 'GOOGL'] });
    for (const word of ['on', 'app', 'arm', 'shop', 'team']) expect(readNamesReply(word)?.kind).toBe('unknown');
  });

  it('does not take a small word beside a number as a name', () => {
    expect(readNamesReply('AT 5')).toEqual({ kind: 'unknown', words: ['AT'] });
    expect(readNamesReply('WXYZ 5')).toEqual({ kind: 'names', symbols: ['WXYZ'] });
  });

  it('states no fixed count of names at sign-up', () => {
    expect(PILOT_LINE).not.toMatch(/\d/);
  });
});
