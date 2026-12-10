// @vitest-environment jsdom
/** Row 387: a sample award row is marked on the row itself, beside a live one that is not. */
import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { GovAwardsView, isLiveAward } from '@/components/gov/GovAwardsView';
import { listAwards, type GovAward } from '@/lib/gov-awards';

afterEach(cleanup);

describe('awards page marks each example row', () => {
  it('knows a live row by its usa- id', () => {
    expect(isLiveAward({ id: 'usa-qbts-abc' })).toBe(true);
    expect(isLiveAward({ id: 'au-arena-grid' })).toBe(false);
  });

  it('marks every sample row and leaves the live one clean', () => {
    const sample = listAwards();
    const live: GovAward = { ...sample.find((a) => a.region === 'US')!, id: 'usa-qbts-1', amount: '$314K' };
    const { container } = render(<GovAwardsView awards={[...sample, live]} source="mixed" fetchedAt="2026-12-10T00:00:00Z" liveAwardCount={1} />);
    expect(container.querySelectorAll('[data-example-mark]')).toHaveLength(sample.length);
    expect(container.textContent).toContain('$314K');
  });
});
