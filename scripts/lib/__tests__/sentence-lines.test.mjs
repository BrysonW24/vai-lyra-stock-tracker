// "New sentences, new lines" (lyra-ux/PATTERNS.md): no file may gain a joined pair of sentences.
import { describe, expect, it } from 'vitest';
import { BUILDER_LIST, BUILDER_HOME, builderWords, compare, joins, readList, scanText, scanTree } from '../../check-sentence-lines.mjs';

const found = (source, name = 'src/a.tsx') => scanText(name, source).reduce((sum, hit) => sum + hit.count, 0);

describe('the sentence scan', () => {
  it('finds two sentences in a string, a template and JSX text', () => {
    expect(found("const a = 'Your trial ended. Your records are safe.';")).toBe(1);
    expect(found('const a = `Read at ${time}. Scans run twice an hour.`;')).toBe(1);
    expect(found('const a = <p>Saved here. Nothing is sent.</p>;')).toBe(1);
  });

  it('reads JSX text that is broken up by {values} and inline elements', () => {
    expect(found('const a = <p>You hold {count}. {name} is not scored.</p>;')).toBe(1);
    expect(found('const a = <p>Scored at {time}. Read {more} there.</p>;')).toBe(1);
    expect(found('const a = <p><strong>You are looking around.</strong> A free account keeps your setup.</p>;')).toBe(1);
  });

  it('leaves alone names, figures, short forms, step numbers, comments and unseen attributes', () => {
    expect(found("const a = 'Vivacity.ai charges $5.50 a month';")).toBe(0);
    expect(found("const a = 'Large names, e.g. Nvidia';")).toBe(0);
    expect(found("const a = '1. Scan';")).toBe(0);
    expect(found('const a = <p>{index + 1}. Scan</p>;')).toBe(0);
    expect(found('// First. Second.\nconst a = 1; console.log(`Failed. Retrying`);')).toBe(0);
    expect(found('const a = <div aria-label="Closed. Open it" className="a. B" />;')).toBe(0);
  });

  it('counts each join, so a third sentence on a listed line is still caught', () => {
    expect(joins('One is here. Two is here. Three is here.')).toBe(2);
  });

  it('reports more than allowed and less than recorded', () => {
    expect(compare({ a: 2, b: 1 }, { a: 1, b: 3 })).toEqual({ over: [{ name: 'a', now: 2, allowed: 1 }], under: [{ name: 'b', now: 1, allowed: 3 }] });
  });
});

describe('the whole tree', () => {
  const result = compare(scanTree(), readList());

  it('gains no new joined sentences: pass parts to <Sentences> instead', () => {
    expect(result.over).toEqual([]);
  }, 60_000);

  it('keeps the list exact: after converting a file, run node scripts/check-sentence-lines.mjs --write', () => {
    expect(result.under).toEqual([]);
  });
});

describe('builder talk', () => {
  it('is counted in running text, not in code', () => {
    expect(builderWords('Saved in Supabase by the worker.')).toBe(2);
    expect(builderWords('supabase')).toBe(0);
    expect(scanText('src/a.tsx', "const a = <p>Scored by a deterministic engine on {day}.</p>;", builderWords)[0].count).toBe(1);
  });

  const result = compare(scanTree(undefined, builderWords, BUILDER_HOME), readList(BUILDER_LIST));

  it('gains no new builder talk: put it behind the how-it-works link', () => {
    expect(result.over).toEqual([]);
  }, 60_000);

  it('keeps the list exact', () => {
    expect(result.under).toEqual([]);
  });
});
