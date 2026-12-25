/** Who traded, in the words explore-flows.html writes on a row. */
import { describe, expect, it } from 'vitest';
import { insiderRoleLine, insiderWord } from '@/lib/emerging-winner/insider-words';

const officer = (title?: string) => ({ kind: 'officer' as const, ...(title ? { title } : {}) });

describe('insiderWord', () => {
  it('says Chief executive only when the title is the head of the whole company', () => {
    for (const title of ['Chief Executive Officer', 'CEO', 'President and CEO', 'Chairman of the Board & Chief Executive Officer', 'Founder, C.E.O. and Director', 'President/CEO']) {
      expect([title, insiderWord(officer(title))]).toEqual([title, 'Chief executive']);
    }
  });

  it('says Officer for every other title, a division head included, and for no title', () => {
    for (const title of ['EVP, Chief Financial Officer', 'CEO, Cloud division', 'CEO of Example Bank NA', 'Co-CEO', 'See Remarks', 'General Counsel', undefined]) {
      expect([title, insiderWord(officer(title))]).toEqual([title, 'Officer']);
    }
  });

  it('names a director and a large shareholder, and falls back to Insider', () => {
    expect(insiderWord({ kind: 'director' })).toBe('Director');
    expect(insiderWord({ kind: 'large owner' })).toBe('Large shareholder');
    expect(insiderWord(undefined)).toBe('Insider');
  });
});

describe('insiderRoleLine', () => {
  it('writes the role in the form\'s own terms, with an officer\'s title as written', () => {
    expect(insiderRoleLine(officer('SVP, Sales'))).toBe('An officer of the company: SVP, Sales');
    expect(insiderRoleLine(officer())).toBe('An officer of the company');
    expect(insiderRoleLine({ kind: 'director' })).toBe('A director of the company');
    expect(insiderRoleLine({ kind: 'large owner' })).toBe('Owns more than 10% of the company');
    expect(insiderRoleLine(undefined)).toBeNull();
  });
});
