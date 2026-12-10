// @vitest-environment jsdom
/** V5B-027: the Simple home economy card never calls monthly national figures "Live". */
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { SimpleEconomy } from '@/components/simple/SimpleEconomy';
import { periodLabel } from '@/lib/economy/period';
import type { EconomyRead } from '@/lib/economy/types';

afterEach(cleanup);
const read = (over: Partial<EconomyRead>) => ({ country: 'Australia', headline: 'Growth is steady.', overall: {}, livingStandards: {}, asOf: '2026-10', questions: [], missing: [], empty: false, ...over }) as unknown as EconomyRead;

describe('Simple economy card chip', () => {
  // asOf is the raw period code latestPeriod() returns: '2026-10' (monthly) or '2026-Q2' (quarterly).
  it('says the period in words for a monthly read, not Live and not the raw code', () => {
    render(<SimpleEconomy read={read({})} />);
    expect(screen.getByText(`As of ${periodLabel('2026-10')}`)).toBeTruthy();
    expect(periodLabel('2026-10')).toBe('October 2026');
    expect(screen.queryByText(/2026-10/)).toBeNull();
    expect(screen.queryByText('Live')).toBeNull();
  });
  it('says the period in words for a quarterly read', () => {
    render(<SimpleEconomy read={read({ asOf: '2026-Q2' })} />);
    expect(screen.getByText('As of June quarter 2026')).toBeTruthy();
  });
  it('says Partial when an indicator could not be read', () => {
    render(<SimpleEconomy read={read({ missing: ['CPI'] })} />);
    expect(screen.getByText('Partial - as of October 2026')).toBeTruthy();
  });
});
