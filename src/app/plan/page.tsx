import { AppShell } from '@/components/AppShell';
import { CurrencyNotSet } from '@/components/CurrencyNotSet';
import { TradePlanCard, type PlanSymbolContext } from '@/components/plan/TradePlanCard';
import { groupsBySymbol } from '@/lib/group-names';
import { getDashboardData } from '@/lib/data';
import { getUserConstraints } from '@/lib/ai/user-context';
import { getThemeCompanies } from '@/lib/world-radar';
import { backingFor, stageFor } from '@/lib/small-cap-lifecycle';
import { getFundMovesRead } from '@/lib/investor-filings';
import { fundStatusWords } from '@/lib/world-radar';
import { Notice } from '@/components/ScreenKit';
import { getOutcomeDistribution, expectancyFromOutcome } from '@/lib/outcomes';
import { getPaperAccountSummaryAuthAware } from '@/lib/trading/paper-account-repo';

export const metadata = { title: 'Plan a trade' };

const humanizeTheme = (slug: string) => slug.replace(/-/g, ' ');

/**
 * The trade-plan surface: a cost-aware, expectancy-aware sizing sketch for one name against the
 * user's own capital. Per-symbol context (price, liquidity, lifecycle stage, outcome base rate) is
 * assembled server-side from the deterministic engine and handed to the pure client card, which
 * runs the sizing math live. Demo-safe: with no capital on file it starts from an example balance.
 */
export default async function PlanPage() {
  const data = await getDashboardData();
  const soloMode = !(
    process.env.NEXT_PUBLIC_SUPABASE_URL &&
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  );
  const constraints = await getUserConstraints().catch(() => null);
  const companies = getThemeCompanies();
  const funds = await getFundMovesRead();
  const fundMoves = funds.moves;
  // Only a failed read is a notice: with no database connected (Solo) there is nothing to read and nothing to warn about.
  const fundUnknown = funds.status === 'failed' ? fundStatusWords('failed') : null;
  const groups = groupsBySymbol(data.tickers ?? []);

  // Real portfolio context so the plan is portfolio-aware, not just single-position: total open
  // exposure feeds the portfolio-heat guard, and same-theme exposure feeds the concentration guard.
  const paper = await getPaperAccountSummaryAuthAware().catch(() => null);
  const openPositions = paper?.positions ?? [];
  const openPositionsValue = openPositions.reduce((sum, p) => sum + (Number.isFinite(p.marketValue) ? p.marketValue : 0), 0);
  const themeOf = (sym: string) => companies.find((c) => c.symbol.toUpperCase() === sym.toUpperCase())?.theme;
  const themeValue = new Map<string, number>();
  for (const p of openPositions) {
    const t = themeOf(p.symbol);
    if (t) themeValue.set(t, (themeValue.get(t) ?? 0) + (Number.isFinite(p.marketValue) ? p.marketValue : 0));
  }

  const symbols: PlanSymbolContext[] = data.signals
    // A sample close is not a price to size a trade from.
    .filter((s) => !s.sample)
    .slice(0, 80)
    .map((s) => {
      const company = companies.find((c) => c.symbol.toUpperCase() === s.symbol.toUpperCase());
      const lifecycleStage = company ? stageFor(company, backingFor(company.symbol, undefined, fundMoves), s.score ?? 50) : undefined;
      const dist = getOutcomeDistribution('momentum_recovery_v1', String(s.status));
      // Same-theme capital already deployed EXCLUDING this name (the guard adds this position on top).
      const theme = company?.theme;
      const selfInTheme = openPositions.some((p) => p.symbol.toUpperCase() === s.symbol.toUpperCase() && themeOf(p.symbol) === theme)
        ? (openPositions.find((p) => p.symbol.toUpperCase() === s.symbol.toUpperCase())?.marketValue || 0)
        : 0;
      const sameThemeValue = theme ? Math.max(0, (themeValue.get(theme) ?? 0) - selfInTheme) : undefined;
      return {
        symbol: s.symbol,
        name: s.companyName,
        group: groups[s.symbol],
        lastUpdated: s.lastUpdated,
        // The bar's own day dates the price: lastUpdated is when the prices were read, a Sunday as often as not.
        priceDay: s.priceDay ?? null,
        priceFinal: s.priceFinal,
        close: Number(s.close) || 0,
        status: String(s.status),
        liquidity: company?.liquidity,
        lifecycleStage,
        outcome: expectancyFromOutcome(dist),
        provenance: dist?.provenance,
        themeLabel: theme ? humanizeTheme(theme) : undefined,
        sameThemeValue,
      };
    })
    .filter((x) => x.close > 0);

  // Cash with no saved currency is not on file in any currency: the plan starts from an example instead.
  const baseCurrency = constraints?.baseCurrency ?? null;
  const hasCapitalOnFile = typeof constraints?.cashAvailable === 'number' && constraints.cashAvailable > 0 && baseCurrency !== null;
  const defaultAccountSize = hasCapitalOnFile ? (constraints!.cashAvailable as number) : 5000;
  const defaultMaxPositionPct =
    typeof constraints?.maxPositionSizePct === 'number' && constraints.maxPositionSizePct > 0 ? constraints.maxPositionSizePct : 20;

  // Row 539 (V6-015): with no scored name the picker is empty. Say why, above it, instead of leaving
  // a blank list: every name on screen is a sample (no price to size from), or none is scored yet.
  const onlySamples = symbols.length === 0 && data.signals.length > 0 && data.signals.every((s) => s.sample);
  const emptyWhy =
    symbols.length > 0
      ? null
      : onlySamples
        ? 'The list is empty because the available prices are samples. You can type a ticker and enter your own price.'
        : 'The list has no scored names with a price yet. You can type a ticker and enter your own price.';

  return (
    <AppShell data={data}>
      {/* Signed in with no saved currency: say so, never plan in US dollars by default. */}
      {constraints && baseCurrency === null && <CurrencyNotSet leftOut="Your cash is left out of the plan until then." />}
      {fundUnknown ? <Notice kind="caution" headline={`${fundUnknown.charAt(0).toUpperCase()}${fundUnknown.slice(1)}`} lines={['A name\'s lifecycle stage may leave out fund backing.']} /> : null}
      <TradePlanCard
        emptyWhy={emptyWhy}
        onlySamples={onlySamples}
        mine={[...data.portfolio, ...data.watchlist].map((item) => item.symbol)}
        symbols={symbols}
        defaultAccountSize={defaultAccountSize}
        baseCurrency={baseCurrency}
        defaultMaxPositionPct={defaultMaxPositionPct}
        crossCurrencyDefault={baseCurrency !== null && baseCurrency.toUpperCase() !== 'USD'}
        hasCapitalOnFile={hasCapitalOnFile}
        openPositionsValue={openPositions.length > 0 ? openPositionsValue : undefined}
        soloMode={soloMode}
      />
    </AppShell>
  );
}
