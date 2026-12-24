// @vitest-environment jsdom
/**
 * The health card used to carry no word on whether the checks help. They were tested once inside the score's market
 * test (24 Dec 2026): 566 Strong setups, six four-week stretches, no clear lift. The card says exactly that, beside
 * the line that the checks never change the score, and never that passing makes a setup better.
 */
import { cleanup, render } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';

import { HealthChecks } from '@/components/fundamentals/HealthChecks';
import type { AnnualFigures } from '@/lib/sec/parse';

afterEach(cleanup);

const figures = {
  periodEnd: '2026-01-25', filed: '2026-02-26', form: '10-K', revenue: 100, revenueGrowth: 12, grossMargin: 60, operatingMargin: 30,
  netIncome: 20, freeCashFlow: 18, cash: 40, longTermDebt: 10, sharesGrowth: 1,
} as AnnualFigures;

it('says what the one test of the checks found, and no more', () => {
  const { container } = render(<HealthChecks figures={figures} />);
  // The last words of a line are kept together with non-breaking spaces; the reader sees ordinary ones.
  const text = (container.textContent ?? '').replace(/\u00a0/g, ' ');
  expect(text).toContain('Passes 5 of 5 checks');
  expect(text).toContain('Tested once, in December 2026, on 566 Strong setups over six four-week stretches: passing more checks showed no clear lift.');
  expect(text).toContain('never change it');
  expect(text).not.toMatch(/better|safer|stronger|improves|worse/i);
});
