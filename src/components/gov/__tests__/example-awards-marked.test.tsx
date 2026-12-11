// @vitest-environment jsdom
/** Audit V4-059: the awards page shows only live USAspending rows; with none, an honest empty state, never made-up examples. */
import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { GovAwardsView, isLiveAward } from '@/components/gov/GovAwardsView';
import { listAwards, type GovAward } from '@/lib/gov-awards';

afterEach(cleanup);

const sample = listAwards();
const sampleTickers = [...new Set(sample.flatMap((a) => a.tickers))];

describe('awards page shows no made-up rows', () => {
  it('knows a live row by its usa- id', () => {
    expect(isLiveAward({ id: 'usa-qbts-abc' })).toBe(true);
    expect(isLiveAward({ id: 'au-arena-grid' })).toBe(false);
  });

  it('with only sample awards, shows the empty state and no sample row', () => {
    const { container, getByTestId } = render(<GovAwardsView awards={sample} source="sample" fetchedAt="2026-12-10T00:00:00Z" liveAwardCount={0} />);
    const empty = getByTestId('awards-empty');
    expect(empty.textContent).toContain('USAspending.gov');
    expect(empty.textContent).toContain('AusTender');
    expect(empty.textContent).toContain('Last attempted');
    expect(empty.textContent).not.toContain('nothing matched');
    for (const a of sample) expect(container.textContent).not.toContain(a.summary);
    expect(container.querySelectorAll('a[href*="/tickers/"]')).toHaveLength(0);
    expect(sampleTickers.length).toBeGreaterThan(0);
  });

  it('with nothing passed, shows the empty state rather than falling back to examples', () => {
    const { getByTestId, container } = render(<GovAwardsView />);
    expect(getByTestId('awards-empty')).toBeTruthy();
    for (const a of sample) expect(container.textContent).not.toContain(a.summary);
  });

  it('shows a live row and drops the sample rows beside it', () => {
    const base = sample.find((a) => a.region === 'US')!;
    const live: GovAward = { ...base, id: 'usa-qbts-1', summary: 'Live award row', amount: '$314K' };
    const { container, queryByTestId } = render(<GovAwardsView awards={[...sample, live]} source="mixed" fetchedAt="2026-12-10T00:00:00Z" liveAwardCount={1} />);
    expect(container.textContent).toContain('$314K');
    expect(container.textContent).toContain('Live award row');
    expect(queryByTestId('awards-empty')).toBeNull();
    for (const a of sample) expect(container.textContent).not.toContain(a.summary);
  });
});
