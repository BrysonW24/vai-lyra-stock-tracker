/** Row 447 (V4-099): "Answer again" on the account page opens one step and returns, not the whole chain. */
import { describe, expect, it } from 'vitest';
import { setupSection } from '@/lib/knows/sections';

describe('row 447', () => {
  it('the Answer again link opens a single step', () => {
    const section = setupSection({ displayName: 'A' }, 'account');
    const link = section.links.find((l) => l.label === 'Answer again');
    expect(link?.href).toBe('/onboarding?beat=profile&only=1');
  });
});
