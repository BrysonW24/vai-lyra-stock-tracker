/** Row 439: the radar's filter chips are full-size tap targets on a tablet too, not only on a phone. */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

describe('radar filter chips', () => {
  it('keep their 44px hit area up to the desktop breakpoint', () => {
    const src = readFileSync('src/components/SignalTable.tsx', 'utf8');
    expect(src).toContain('max-md:min-h-11 max-md:min-w-11');
    expect(src).toContain('md:max-xl:min-h-11 md:max-xl:min-w-11');
  });
});
