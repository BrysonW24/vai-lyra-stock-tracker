import { describe, expect, it } from 'vitest';
import { KEPT_GROUPS, SHOWN_IN_SECTIONS } from '@/lib/knows/coverage';
import { PERSON_TABLES } from '@/lib/person-data';

describe('the knows page accounts for every per-person table', () => {
  it('gives each table on the export list exactly one home', () => {
    const homes = [...SHOWN_IN_SECTIONS, ...KEPT_GROUPS.flatMap((group) => group.tables)];
    expect([...homes].sort()).toEqual(PERSON_TABLES.map((entry) => entry.table).sort());
  });
});
