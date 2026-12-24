// @vitest-environment jsdom
import { cleanup, render } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import { ScanCoverageLine } from '@/components/ScanCoverageLine';

afterEach(cleanup);

it('shows the same-run account counts and an explicit unknown state for older runs', () => {
  const live = render(<ScanCoverageLine data={{ mode: 'supabase', latestRun: { coverage: { listed: 5, scored: 2, priceOnly: 1 } } as never }} />);
  expect(live.container.textContent).toContain('2 of 5 listed names. Prices only: 1.');
  live.unmount();
  const old = render(<ScanCoverageLine data={{ mode: 'supabase', latestRun: {} as never }} />);
  expect(old.container.textContent).toContain('unavailable');
  old.unmount();
  const legacy = render(<ScanCoverageLine data={{ mode: 'supabase' }} />);
  expect(legacy.container.textContent).toContain('unavailable');
});

it('says when the counted scan finished, in Sydney time first, and nothing when the time was not kept', () => {
  const coverage = { listed: 5, scored: 2, priceOnly: 1 };
  const dated = render(<ScanCoverageLine data={{ mode: 'supabase', latestRun: { coverage, finishedAt: '2026-12-23T22:05:00Z' } as never }} />);
  expect(dated.container.querySelector('time')?.getAttribute('datetime')).toBe('2026-12-23T22:05:00Z');
  expect(dated.container.textContent).toContain('Prices only: 1. Finished ');
  dated.unmount();
  // The last is a run stored with no finish: the app copies its start time in, and that is not when it finished.
  for (const latestRun of [{ coverage }, { finishedAt: '2026-12-23T22:05:00Z' }, { coverage, startedAt: '2026-12-23T22:05:00Z', finishedAt: '2026-12-23T22:05:00Z' }]) {
    const bare = render(<ScanCoverageLine data={{ mode: 'supabase', latestRun: latestRun as never }} />);
    expect(bare.container.textContent).not.toContain('Finished');
    bare.unmount();
  }
});

it('does not borrow account scan counts for Solo, and says what Solo does in plain words', () => {
  const solo = render(<ScanCoverageLine data={{ mode: 'solo', latestRun: { coverage: { listed: 5, scored: 2, priceOnly: 1 } } as never }} />);
  expect(solo.container.textContent).toBe('Solo scores its own list of names from daily prices.');
  expect(solo.container.textContent).not.toContain('2 of 5');
});
