// @vitest-environment jsdom
/** The catalyst radar's age is counted from when the list was curated, not from its last event. */
import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CatalystRadar } from '@/components/CatalystRadar';
import { CATALYSTS_CURATED_AS_OF, catalystRadarState } from '@/lib/catalysts';

const curatedPlus = (days: number) => new Date(Date.parse(`${CATALYSTS_CURATED_AS_OF}T12:00:00Z`) + days * 86_400_000);

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('catalyst radar age', () => {
  it('counts from the curation date', () => {
    expect(catalystRadarState(curatedPlus(183)).curatedDaysAgo).toBe(183);
  });

  it('says that age on the board', () => {
    vi.useFakeTimers();
    vi.setSystemTime(curatedPlus(183));
    expect(render(<CatalystRadar />).container.textContent).toContain(`${CATALYSTS_CURATED_AS_OF}`);
    expect(document.body.textContent).toContain('183 days ago');
  });
});
