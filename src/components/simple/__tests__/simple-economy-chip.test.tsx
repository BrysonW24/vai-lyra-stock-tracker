// @vitest-environment jsdom
/** V5B-027: the Simple home economy card never calls monthly national figures "Live". */
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { SimpleEconomy } from '@/components/simple/SimpleEconomy';
import type { EconomyRead } from '@/lib/economy/types';

afterEach(cleanup);
const read = (over: Partial<EconomyRead>) => ({ country: 'Australia', headline: 'Growth is steady.', overall: {}, livingStandards: {}, asOf: 'November 2026', questions: [], missing: [], empty: false, ...over }) as unknown as EconomyRead;

describe('Simple economy card chip', () => {
  it('says the period, not Live', () => {
    render(<SimpleEconomy read={read({})} />);
    expect(screen.getByText('As of November 2026')).toBeTruthy();
    expect(screen.queryByText('Live')).toBeNull();
  });
  it('says Partial when an indicator could not be read', () => {
    render(<SimpleEconomy read={read({ missing: ['CPI'] })} />);
    expect(screen.getByText('Partial - as of November 2026')).toBeTruthy();
  });
});
