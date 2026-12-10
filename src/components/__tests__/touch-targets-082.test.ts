/** V4-082: the Muted/Alerts pill and the Sign in / Create account banner links are 44px up to the desktop breakpoint. */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

describe('44px targets', () => {
  it('the alert pill keeps min-h-11 on a phone and a tablet', () => {
    const src = readFileSync('src/components/AlertStatusBadge.tsx', 'utf8');
    expect(src).toContain('max-sm:min-h-11');
    expect(src).toContain('sm:max-xl:min-h-11');
  });

  it('both banner links do too', () => {
    const src = readFileSync('src/components/DemoConversionCta.tsx', 'utf8');
    expect(src.match(/max-sm:min-h-11 sm:max-xl:min-h-11/g)?.length).toBe(2);
  });
});
