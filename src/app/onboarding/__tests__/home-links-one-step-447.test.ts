/** Row 447 (V4-099): a setup link from Home opens one step and returns home, not the whole chain of questions. */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

describe('row 447', () => {
  it.each(['src/components/SetupChecklist.tsx', 'src/components/simple/SimpleBook.tsx', 'src/components/simple/SimpleSetup.tsx', 'src/components/simple/SimpleWatching.tsx'])(
    '%s opens a single step',
    (file) => {
      const links = readFileSync(file, 'utf8').match(/\/onboarding\?beat=[a-z]+[^'"`]*/g) ?? [];
      expect(links.length).toBeGreaterThan(0);
      for (const link of links) expect(link).toContain('&only=1');
    },
  );
});
