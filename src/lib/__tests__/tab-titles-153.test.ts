/** Audit V4-153 (row 464): one tab-title pattern, "<Page> · Lyra", for Home and Set up too. */
import { describe, expect, it } from 'vitest';
import { metadata as onboarding } from '@/app/onboarding/layout';

describe('tab titles', () => {
  it('Set up is named', () => {
    expect(onboarding.title).toBe('Set up');
  });
});
