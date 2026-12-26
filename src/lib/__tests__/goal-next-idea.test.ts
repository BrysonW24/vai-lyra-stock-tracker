/** The count of past strong setups, put into words. The idea itself is chosen by loop/read-idea.ts. */
import { describe, expect, it } from 'vitest';
import { ideaCount } from '@/lib/goal-next-idea';

const counted = { state: 'counted' as const, measured: 58, rose: 41, median: 2, mean: 3, newest: '2026-12-01' };

describe('the count beside the idea', () => {
  it('is put into words only when past setups were really counted', () => {
    expect(ideaCount(counted)).toBe('41 of 58 strong setups rose above costs in 20 trading days');
    expect(ideaCount({ ...counted, measured: 1200, rose: 1001 })).toBe('1,001 of 1,200 strong setups rose above costs in 20 trading days');
    expect(ideaCount({ ...counted, measured: 1, rose: 1 })).toBe('1 of 1 strong setup rose above costs in 20 trading days');
    for (const state of ['none', 'unread', 'not_kept', 'not_counted'] as const) expect(ideaCount({ state })).toBeNull();
    expect(ideaCount(undefined)).toBeNull();
  });
});
