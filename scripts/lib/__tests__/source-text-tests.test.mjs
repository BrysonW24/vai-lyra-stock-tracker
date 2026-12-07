/**
 * No NEW test may check the words of our source instead of running it. The ones that already do are
 * listed in tests/source-text-tests.json; after converting some (or when one is a deliberate
 * structural guard), run `node scripts/source-text-tests.mjs --write` and commit the list.
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { LIST, added, findAll, sourceTextTests } from '../../source-text-tests.mjs';

// Built from pieces, so this file does not look like one of the tests it is looking for.
const READ = ['read', 'FileSync'].join('');
const SOURCE = ['src/app/page', 'tsx'].join('.');

describe('tests that only match source text', () => {
  it('finds one, directly or through a helper in the same file', () => {
    const direct = `it('has a heading', () => { expect(${READ}('${SOURCE}', 'utf8')).toContain('h1'); });`;
    const helped = `const page = () => ${READ}('${SOURCE}', 'utf8');\nit('has a heading', () => { expect(page()).toContain('h1'); });`;
    expect(sourceTextTests('a.test.ts', direct)).toEqual(['has a heading']);
    expect(sourceTextTests('a.test.ts', helped)).toEqual(['has a heading']);
  });

  it('leaves alone a test that runs the code, or reads data', () => {
    expect(sourceTextTests('a.test.ts', "it('adds', () => { expect(add(1, 1)).toBe(2); });")).toEqual([]);
    expect(sourceTextTests('a.test.ts', `it('loads', () => { expect(${READ}('fixtures/a.json', 'utf8')).toBeTruthy(); });`)).toEqual([]);
  });

  it('flags only what was added', () => {
    expect(added({ 'a.test.ts': ['one', 'two'] }, { 'a.test.ts': ['one'] })).toEqual([{ file: 'a.test.ts', more: 1, names: ['two'] }]);
    expect(added({ 'a.test.ts': ['renamed'] }, { 'a.test.ts': ['one'] })).toEqual([]);
  });

  it('the repo has no new one', () => {
    expect(added(findAll(), JSON.parse(readFileSync(LIST, 'utf8')))).toEqual([]);
  }, 120_000);
});
