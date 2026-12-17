// @vitest-environment jsdom
/** What the 0.425.0 walk found: no cases with no figures, one money format, one month spelling, honest Solo notes, an old filing marked. */
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { awardDate } from '@/components/simple/award-text';
import { hydrateIpoSeed, noScenarioWords, usdMillionsWords, type IpoSeed } from '@/lib/ipos';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }), usePathname: () => '/investors' }));

import { InvestorRadar } from '@/components/investors/InvestorRadar';
import type { Investor } from '@/lib/world-radar';

afterEach(cleanup);

const blank = (over: Partial<IpoSeed> = {}): IpoSeed => ({
  symbol: 'RACV', companyName: 'Blank cheque', ipoDate: '2027-01-20', exchange: 'NASDAQ', category: 'spac', status: 'upcoming',
  offerPrice: 10, sharesOfferedM: 20, proceedsUsdM: 200, valuationUsdM: 250, profitable: null, employees: 0, products: [], notableProjects: [], keyPeople: [], description: '', domain: '',
  ...over,
} as unknown as IpoSeed);

describe('IPO model scenario', () => {
  it('gives no cases when no revenue, growth or profit is known', () => {
    const ipo = hydrateIpoSeed(blank());
    expect(ipo.modelEstimate).toBeUndefined();
    expect(noScenarioWords(ipo)).toMatch(/no revenue, growth or profit figures.*nothing to base/);
  });
  it('still gives a range when one real figure is known', () => {
    expect(hydrateIpoSeed(blank({ revenueGrowthPct: 20 })).modelEstimate).toBeDefined();
    expect(hydrateIpoSeed(blank({ profitable: false })).modelEstimate).toBeDefined();
  });
  it('writes net income the way revenue is written', () => {
    expect(usdMillionsWords(1000)).toBe('$1.0B');
    expect(usdMillionsWords(3300)).toBe('$3.3B');
    expect(usdMillionsWords(850)).toBe('$850M');
    expect(usdMillionsWords(-120)).toBe('-$120M');
  });
});

describe('award dates', () => {
  it('writes September as Sep, like Aug and Nov', () => {
    expect(awardDate('2026-09-13')).toBe('13 Sep 2026');
    expect(awardDate('2026-08-03')).toBe('3 Aug 2026');
    expect(awardDate('2026-11-30')).toBe('30 Nov 2026');
  });
});

const manager = (id: string, periodEnd: string, source: Investor['source'] = 'sec'): Investor => ({
  id, name: id, firm: id, strategy: 's', themes: [], filingType: '13F-HR', filingDate: '2026-11-16', periodEnd, source, moves: [],
} as unknown as Investor);

describe('/investors', () => {
  it('says Solo does not read filings and shows no zero tiles', () => {
    render(<InvestorRadar investors={[manager('a', '2026-03-31', 'hand-typed')]} themesBySlug={{}} smallCapSymbols={[]} filingsConnected={false} />);
    expect(screen.getByText('Solo does not read filings')).toBeTruthy();
    expect(screen.queryByText('Filings read')).toBeNull();
  });
  it('marks a filing a year older than the rest', () => {
    const rest = ['b', 'c', 'd'].map((id) => manager(id, '2026-09-30'));
    render(<InvestorRadar investors={[...rest, manager('burry', '2025-09-30')]} themesBySlug={{}} smallCapSymbols={[]} />);
    const old = screen.getAllByTestId('old-filing');
    expect(old).toHaveLength(1);
    expect(old[0].textContent).toMatch(/Old filing: the others are for 30 Sep 2026, this one is for 30 Sep 2025/);
  });
});

import { SCENARIO_BAND_WORDS } from '@/lib/ipos';
describe('the band says what it is', () => {
  it('is one sentence, not a forecast', () => {
    expect(SCENARIO_BAND_WORDS).toBe('A fixed band around the offer price, moved a little by growth and profit. Not a forecast.');
  });
});

describe('usdMillionsWords rounds before it picks a unit', () => {
  it('999.6 is $1.0B and -0.4 has no minus', () => {
    expect(usdMillionsWords(999.6)).toBe('$1.0B');
    expect(usdMillionsWords(-0.4)).toBe('$0M');
    expect(usdMillionsWords(-999.6)).toBe('-$1.0B');
    expect(usdMillionsWords(0)).toBe('$0M');
  });
});
