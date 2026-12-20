// @vitest-environment jsdom
import { describe, it, expect, afterEach } from 'vitest';
import { render, cleanup } from '@testing-library/react';
import { EmergingWinnerView } from '@/components/emerging-winner/EmergingWinnerView';

/** Hydration error 418: the run time printed one way on the server (UTC) and another in the browser. */
afterEach(cleanup);

const queue = { queue: [], generated_at: '2026-11-17T20:00:00Z', engine_version: 'test', demo: false, note: '' };

describe('emerging winners run time', () => {
  it('prints Sydney time whatever zone it is rendered in', () => {
    const { container } = render(<EmergingWinnerView queue={queue} />);
    // The notice keeps "am Sydney" together with a no-break space, so the gap before Sydney is any space.
    expect(container.textContent).toMatch(/18 Nov 2026.{1,6}7:00.am\sSydney/);
  });
});
