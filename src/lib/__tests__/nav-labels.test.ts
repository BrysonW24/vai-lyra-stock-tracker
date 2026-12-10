import { describe, expect, it } from 'vitest';
import { BRIEFING_NAV_LABEL } from '@/lib/nav-labels';

describe('menu label for the paused AI briefing (V4-053)', () => {
  it('still names the page and says it is paused, so the menu makes no promise it is not keeping', () => {
    expect(BRIEFING_NAV_LABEL).toContain('AI Briefing');
    expect(BRIEFING_NAV_LABEL.toLowerCase()).toContain('paused');
  });
});
