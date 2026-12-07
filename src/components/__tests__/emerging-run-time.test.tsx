import { readFileSync } from 'node:fs';
import { describe, it, expect } from 'vitest';

/** Hydration error 418: a bare toLocaleString() prints one thing on the server and another in the browser. */
describe('emerging winners run time', () => {
  it('names its locale and time zone', () => {
    const source = readFileSync('src/components/emerging-winner/EmergingWinnerView.tsx', 'utf8');
    expect(source).not.toMatch(/toLocale\w*\(\s*\)/);
    expect(source).toContain("timeZone: 'Australia/Sydney'");
  });
});
