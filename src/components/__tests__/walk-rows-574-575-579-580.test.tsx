// @vitest-environment jsdom
import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MetricStrip } from '@/components/MetricStrip';
import { foldHolding, positionWords, YourPosition } from '@/components/tickers/YourPosition';
import { inspectedSubsignals } from '@/components/models/lab/ResultsView';
import { SecFundamentalsView, secFilingsUrl } from '@/components/fundamentals/SecFundamentalsView';
import { computePortfolioActions } from '@/lib/portfolio-actions';
import { demoDashboardData } from '@/lib/demo-data';
import type { PortfolioHolding } from '@/types/scanner';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: () => {} }), usePathname: () => '/', useSearchParams: () => new URLSearchParams() }));
vi.mock('next/link', () => ({ default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => <a href={href} {...rest}>{children}</a> }));

afterEach(cleanup);

const holding = (over: Partial<PortfolioHolding>): PortfolioHolding =>
  ({
    symbol: 'MSFT', quantity: 5, averagePrice: 420, currentPrice: 400, marketValue: 2000, unrealisedPnl: -100,
    unrealisedPnlPercent: -4.7, portfolioWeight: 100, signalScore: 60, scoreDelta: 0, signalStatus: 'neutral',
    actionState: 'hold', rsi: 50, macdState: 'neutral', riskState: 'neutral', suggestedAction: '',
    explanation: {} as PortfolioHolding['explanation'], ...over,
  }) as PortfolioHolding;

describe('row 574 - a stock page names the reader\'s holding and watch rule and links both', () => {
  it('folds several lots into one holding line', () => {
    const lots = [
      { symbol: 'MSFT', quantity: 2, averagePrice: 400 },
      { symbol: 'msft', quantity: 3, averagePrice: 500 },
      { symbol: 'NVDA', quantity: 9, averagePrice: 100 },
    ];
    expect(foldHolding(lots, 'MSFT')).toEqual({ shares: 5, averagePrice: 460 });
    expect(foldHolding(lots, 'AMD')).toBeNull();
  });

  it('says whether the rule is met by the score on the page', () => {
    const w = positionWords({ shares: 5, averagePrice: 460 }, { scoreAt: 60, priceAt: null }, 80);
    expect(w.held).toContain('You hold 5 shares');
    expect(w.rule).toContain('a score of 60 or more (met: it reads 80 now)');
    expect(positionWords(null, { scoreAt: 70, priceAt: 395 }, 50).rule).toContain('(it reads 50 now) or a price at or below $395.00');
    expect(positionWords(null, null, 50)).toEqual({});
  });

  it('draws both lines with a link to each screen, and nothing when there is neither', () => {
    const { container } = render(<YourPosition symbol="MSFT" score={80} solo={false} serverHeld={{ shares: 1, averagePrice: 400 }} serverRule={{ scoreAt: 60, priceAt: null }} />);
    expect(container.textContent).toContain('You hold 1 share at an average of');
    expect([...container.querySelectorAll('a')].map((a) => a.getAttribute('href'))).toEqual(['/portfolio', '/watchlist']);
    cleanup();
    expect(render(<YourPosition symbol="MSFT" score={80} solo={false} />).container.textContent).toBe('');
  });
});

describe('row 575 - a one-holding book raises no alarm', () => {
  const input = (holdings: PortfolioHolding[]) => ({ holdings, cashAvailable: 0, equity: 2000 }) as Parameters<typeof computePortfolioActions>[0];

  it('no concentration warning for a single name', () => {
    const actions = computePortfolioActions(input([holding({})]));
    expect(actions.some((a) => a.kind === 'trim_concentration')).toBe(false);
    expect(actions.some((a) => a.urgency === 'urgent')).toBe(false);
  });

  it('still warns when one of several names is far too large', () => {
    const actions = computePortfolioActions(input([holding({ portfolioWeight: 90 }), holding({ symbol: 'AMD', portfolioWeight: 10 })]));
    expect(actions.some((a) => a.kind === 'trim_concentration' && a.symbol === 'MSFT')).toBe(true);
  });

  it('the Winner tile does not name a lone holding, least of all one that is down', () => {
    const data = { ...demoDashboardData, portfolio: [holding({})] };
    const text = render(<MetricStrip data={data} />).container.textContent!;
    expect(text).not.toMatch(/Winner\s*MSFT/);
    expect(text).toContain('Needs a second holding');
  });
});

describe('row 579 - the source and read time are on the screen where the figure is', () => {
  it('the institutional sentence is never cut at ten rows', () => {
    const subs = Array.from({ length: 14 }, (_, i) => ({ name: `s${i}`, value: i, score: i }));
    subs.push({ name: 'institutional_ownership_change_pct', value: 4.2 as number, score: 60 });
    const domains = [{ key: 'd', label: 'D', score: 50, coverage: 'full', reason: '', subsignals: subs }] as Parameters<typeof inspectedSubsignals>[0];
    const shown = inspectedSubsignals(domains);
    expect(shown).toHaveLength(10);
    expect(shown.some((x) => x.text?.includes('Institutional ownership change: +4.2%'))).toBe(true);
  });

  it('every fundamentals row links to its SEC filings and says when it was read', () => {
    const rows = [{
      symbol: 'NVDA', name: 'Nvidia', state: 'ok' as const, readAt: '2026-12-07T00:00:00Z',
      figures: { periodEnd: '2026-01-25', filed: '2026-02-25', form: '10-K', revenue: 1e11, revenueGrowth: 5, grossMargin: 70, operatingMargin: null, netIncome: null, freeCashFlow: null, cash: null, longTermDebt: null },
    }];
    const { container } = render(<SecFundamentalsView rows={rows} />);
    const hrefs = [...container.querySelectorAll('a')].map((a) => a.getAttribute('href'));
    expect(hrefs.length).toBeGreaterThan(0);
    expect(hrefs.every((h) => h === secFilingsUrl('NVDA'))).toBe(true);
    expect(container.textContent).toMatch(/read .*Dec/);
  });
});

describe('row 580 - while a scan runs the tiles say so instead of zeros', () => {
  it('shows Scanning now, never "0" coverage or "Overlay 0/0"', () => {
    const data = {
      ...demoDashboardData,
      generatedFrom: 'supabase' as const,
      latestRun: { ...demoDashboardData.latestRun, status: 'running' as const, tickersScanned: 0, alertsSent: 0, portfolioOverlaysCreated: 0, watchlistOverlaysCreated: 0 },
    };
    const text = render(<MetricStrip data={data} />).container.textContent!;
    expect(text).toContain('Scanning now');
    expect(text).not.toContain('Overlay 0/0');
  });
});
