/** Row 364: the public model section describes the current implementation instead of showing draft renders. */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const readme = readFileSync(join(process.cwd(), 'README.md'), 'utf8');
const section = readme.split('## 6 - The Modelling Stack')[1]?.split('## ✨ What you get')[0] ?? '';

describe('README model documentation', () => {
  it('lists the implemented classifier and its corpus limitation', () => {
    expect(section).toContain('Calibrated logistic regression trained on real historical outcomes');
    expect(section).toContain('Its backtest excludes delisted companies');
  });

  it('links to the current model catalogue and omits mock model renders', () => {
    expect(section).toContain('https://lyra.vivacityai.com.au/models');
    expect(section).not.toMatch(/<img\b|!\[/);
  });
});
