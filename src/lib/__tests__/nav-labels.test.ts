import { describe, expect, it } from 'vitest';
import { briefingNavLabel } from '@/lib/nav-labels';

describe('menu label for the evening briefing (V4-053)', () => {
  it('says it is paused while it is switched off, so the menu makes no promise it is not keeping', () => {
    expect(briefingNavLabel(false)).toBe('Evening Brief (paused)');
  });

  it('drops "paused" once the briefing is switched on', () => {
    expect(briefingNavLabel(true)).toBe('Evening Brief');
  });
});
