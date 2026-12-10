/**
 * Board row 364 (audit V2-C74): the README's model renders are design art, and the README says so. It names the
 * trained model truthfully (a logistic regression, not CatBoost or LightGBM), and no card caption presents an
 * example figure as a result.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const readme = readFileSync(join(process.cwd(), 'README.md'), 'utf8');
const deck = readme.slice(readme.indexOf('### The six-model deck'), readme.indexOf('### The event-model families'));

describe('README model renders', () => {
  it('say they are design art, that figures on them are examples, and that sources are live only if /models says so', () => {
    expect(deck).toMatch(/Design art, not a screenshot of what runs/);
    expect(deck).toMatch(/example, not a result/);
    expect(deck).toMatch(/live only if the in-app catalogue at \*\*\/models\*\* says so/);
  });

  it('give the true model name where a card names a different one', () => {
    expect(deck).toMatch(/logistic regression/i);
    expect(deck).toMatch(/CatBoost and LightGBM[^.]*are the planned replacement and are not built/);
    const model2 = deck.match(/alt="Model 2[^"]*"/)![0];
    expect(model2).toMatch(/design card/);
    expect(model2).toMatch(/logistic regression/);
  });

  it('calls the event-model families designed, none built', () => {
    expect(readme).toMatch(/### The event-model families \(designed, none built\)/);
  });
});
