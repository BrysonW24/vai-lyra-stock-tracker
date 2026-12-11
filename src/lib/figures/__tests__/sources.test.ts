import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { FIGURE_SOURCES } from '@/lib/figures/sources';

const register = JSON.parse(readFileSync(path.resolve(__dirname, '../../../../lyra-audits/figure-register/figures.json'), 'utf8')) as {
  figures: { id: string }[];
};
const ids = new Set(register.figures.map((f) => f.id));

describe('the tap-a-figure explanations (row 521, D1)', () => {
  it.each(Object.keys(FIGURE_SOURCES))('%s is a figure in the register and has all three plain-words lines', (id) => {
    expect(ids.has(id), `${id} is not in lyra-audits/figure-register/figures.json`).toBe(true);
    const text = FIGURE_SOURCES[id];
    for (const line of [text.source, text.how, text.age]) {
      expect(line.trim().length).toBeGreaterThan(10);
      expect(line).not.toMatch(/—/); // no em dash in copy
    }
  });
});
