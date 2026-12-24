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

it('does not borrow account scan counts for Solo, and says what Solo does in plain words', () => {
  const solo = render(<ScanCoverageLine data={{ mode: 'solo', latestRun: { coverage: { listed: 5, scored: 2, priceOnly: 1 } } as never }} />);
  expect(solo.container.textContent).toBe('Solo scores its own list of names from daily prices.');
  expect(solo.container.textContent).not.toContain('2 of 5');
});
