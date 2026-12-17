// @vitest-environment jsdom
/**
 * /usage shows the average session in whole minutes, as account-usage.html does ("14 min"). The
 * stored summary keeps its decimal; only the row rounds it.
 */
import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { UsageDashboard } from '@/components/UsageDashboard';
import { emptyUsage, recordSession, recordVisit, summarizeUsage } from '@/lib/usage';
import { installMemoryStorage } from '../../../tests/setup/memory-storage';

const NOW = '2026-12-02T01:00:00.000Z';

beforeEach(() => installMemoryStorage());
afterEach(cleanup);

describe('/usage average session', () => {
  it('reads 33 min where three sessions shared 100 minutes', async () => {
    let rec = recordSession(recordSession(recordSession(emptyUsage(NOW), NOW), NOW), NOW);
    for (let i = 0; i < 100; i += 1) rec = recordVisit(rec, '/', 60_000, NOW);
    expect(summarizeUsage(rec).avgSessionMinutes).toBe(33.3);
    window.localStorage.setItem('lyra.usage.v1', JSON.stringify(rec));
    render(<UsageDashboard />);
    const counts = await screen.findByRole('region', { name: 'Your counts' });
    const row = within(counts).getAllByRole('listitem')[1];
    expect(row.textContent).toBe('Average session33 min');
  });

  it('reads Under 1 min where sessions exist but the average rounds to nothing', async () => {
    const rec = recordVisit(recordSession(emptyUsage(NOW), NOW), '/', 20_000, NOW);
    expect(summarizeUsage(rec).avgSessionMinutes).toBe(0.3);
    window.localStorage.setItem('lyra.usage.v1', JSON.stringify(rec));
    render(<UsageDashboard />);
    const counts = await screen.findByRole('region', { name: 'Your counts' });
    expect(within(counts).getAllByRole('listitem')[1].textContent).toBe('Average sessionUnder 1 min');
  });
});
