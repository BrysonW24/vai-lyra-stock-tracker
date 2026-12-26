import type { ComponentProps } from 'react';
import { AppShell } from '@/components/AppShell';
import { GovAwardsLoading } from '@/components/gov/GovAwardsLoading';
import { GovAwardsView } from '@/components/gov/GovAwardsView';
import { getDashboardData } from '@/lib/data';
import type { GovAward } from '@/lib/gov-awards';
import type { WeekContract, WeekContracts } from '@/lib/new-this-week';

export const metadata = { title: "Visual library: This week's contracts" };

const TITLE = 'Government contracts';
const READ_AT = '2026-12-24T06:34:00Z';
const record = (id: string) => `https://www.usaspending.gov/award/EXAMPLE-${id}`;

const contract = (id: string, symbol: string, agency: string, description: string, amountText: string, awardedOn: string): WeekContract => ({
  id: `new-${id}`, agency, recipient: symbol, amountUsd: 1, amountText, awardedOn, description, sourceUrl: record(id), tickers: [symbol], readAt: READ_AT,
});
const award = (id: string, symbol: string, summary: string, amount: string, date: string): GovAward => ({
  id: `usa-${id}`, region: 'US', kind: 'contract', agency: 'Example agency', recipient: symbol, tickers: [symbol], theme: 'example', amount, date, summary, why: '',
  source: { name: 'USAspending', domain: 'usaspending.gov', url: record(id) },
});

const TWO = [
  contract('A', 'NWRX', 'Department of Veterans Affairs', 'Example claims records', '$42M', '2026-12-22'),
  contract('B', 'HGDX', 'Department of Health and Human Services', 'Example disease tracking software and support', '$18M', '2026-12-21'),
];
const MANY = [
  ...TWO,
  contract('C', 'ADBX', 'National Aeronautics and Space Administration', 'Example of a long description of work that runs past two lines on a narrow phone before it is cut', '$1.4B', '2026-12-22'),
  contract('D', 'KSL', 'Department of Energy', 'Example grid study', '$9M', '2026-12-17'),
  contract('E', 'VRDC', 'Department of the Interior', 'Example survey', '$4M', '2026-12-24'),
  contract('F', 'NWRX', 'Department of Commerce', 'Example weather records', '$2M', '2026-12-18'),
];
const week = (contracts: WeekContract[]): WeekContracts => ({ since: '2026-12-17', to: '2026-12-24', readAt: READ_AT, contracts });

const OLDER = [award('1', 'AMXC', 'Example motor', '$5M', '2025-09-24'), award('B', 'HGDX', 'Example disease tracking software and support', '$18M', '2027-01-04')];
const base: ComponentProps<typeof GovAwardsView> = {
  title: TITLE, awards: OLDER, companies: { NWRX: 'Northwind Records', HGDX: 'Highgate Diagnostics', ADBX: 'Adabright', AMXC: 'Amberline Motors' }, themes: { example: 'Example theme' },
  readStatus: 'complete', fetchedAt: READ_AT, stockPages: ['HGDX'],
};
/** One state an address (?state=none), so each can be pictured and measured. */
const STATES: Record<string, ComponentProps<typeof GovAwardsView>> = {
  two: { ...base, week: week(TWO) },
  many: { ...base, week: week(MANY) },
  none: { ...base, week: week([]) },
  'not-read': { ...base, week: null },
  'older-not-read': { ...base, week: week(TWO), readStatus: 'failed' },
};

/** Government contracts with a made-up week (tests/e2e/this-weeks-contracts.e2e.ts). Nothing links here. */
export default async function VisualLibraryThisWeeksContractsPage({ searchParams }: { searchParams: Promise<{ state?: string | string[] }> }) {
  const [{ state }, data] = await Promise.all([searchParams, getDashboardData()]);
  const name = typeof state === 'string' ? state : 'two';
  return (
    <AppShell data={data}>
      <div data-contracts-state={name} className="mx-auto max-w-3xl space-y-[12px] pb-28 xl:pb-6">
        <p className="text-small text-ink-3">Made-up companies and figures</p>
        {name === 'loading' ? <GovAwardsLoading title={TITLE} /> : <GovAwardsView {...((Object.hasOwn(STATES, name) ? STATES[name] : undefined) ?? STATES.two!)} />}
      </div>
    </AppShell>
  );
}
