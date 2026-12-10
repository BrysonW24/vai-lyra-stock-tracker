// @vitest-environment jsdom
/** A table rendered with no symbol props must settle: fresh `[]` defaults once re-rendered it forever (hung CI). */
import { Profiler } from 'react';
import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { SignalRow } from '@/types/scanner';

vi.mock('@/lib/supabase/client', () => ({ isSupabaseConfigured: () => false, createSupabaseBrowserClient: () => null }));
vi.mock('next/navigation', () => ({ useSearchParams: () => new URLSearchParams(), useRouter: () => ({ push: () => undefined }) }));

import { SignalTable } from '@/components/SignalTable';

afterEach(cleanup);

const sig = {
  symbol: 'AMD', companyName: 'AMD', close: 100, rsi: 50, rsiDelta: 0, macdHistogram: 0.5, histDelta: 0.1, score: 52, scoreDelta: 29,
  priceChange1d: 0, volumeRatio: 1, lastAlert: 'x', lifecycleState: 'new', macdState: 'flat', status: 'No Signal', actionState: 'hold',
  distanceFromLow: 0.05, lastUpdated: '2026-06-11T09:00:00.000Z',
} as unknown as SignalRow;

const MAX_RENDERS = 15;

describe('SignalTable settles', () => {
  it('renders a bounded number of times with no symbol props, even after a second render', () => {
    let renders = 0;
    // Throwing past the cap stops a runaway loop in milliseconds instead of hanging the whole run.
    const onRender = () => {
      renders += 1;
      if (renders > MAX_RENDERS) throw new Error(`SignalTable re-rendered more than ${MAX_RENDERS} times: an effect is looping`);
    };
    const tree = (rows: SignalRow[]) => (
      <Profiler id="table" onRender={onRender}>
        <SignalTable signals={rows} />
      </Profiler>
    );
    const { rerender } = render(tree([sig]));
    rerender(tree([sig]));
    expect(renders).toBeLessThanOrEqual(MAX_RENDERS);
  });
});
