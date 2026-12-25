import { AppShell } from '@/components/AppShell';
import { TradePlanCard, type PlanSymbolContext } from '@/components/plan/TradePlanCard';
import { groupsBySymbol } from '@/lib/group-names';
import { getDashboardData } from '@/lib/data';
import { getUserConstraints } from '@/lib/ai/user-context';
import { getThemeCompanies } from '@/lib/world-radar';
import { backingFor, stageFor } from '@/lib/small-cap-lifecycle';
import { getFundMovesRead } from '@/lib/investor-filings';
import { fundStatusWords } from '@/lib/world-radar';
import { DataUnavailable } from '@/components/DataUnavailable';
import { Notice } from '@/components/ScreenKit';
import { readSignalHistory } from '@/lib/signal-history';
import { bookTotals } from '@/lib/portfolio-totals';
import { oneNameLimit } from '@/lib/size-limit';

export const metadata = { title: 'Plan a trade' };

const humanizeTheme = (slug: string) => slug.replace(/-/g, ' ');

/**
 * The trade-plan surface: a cost-aware, expectancy-aware sizing sketch for one name against the
 * user's own capital. Per-symbol context (price, liquidity, lifecycle stage, past results) is
 * assembled server-side from the deterministic engine and handed to the pure client card, which
 * runs the sizing math live. Demo-safe: with no capital on file it starts from an example balance.
 */
type Props = { searchParams?: Promise<Record<string, string | string[] | undefined>> };

export default async function PlanPage({ searchParams }: Props) {
  const params = await searchParams;
  // "Other names Lyra scans" opens one tap deeper, as its own list.
  const allNames = params?.names === 'all';
  const data = await getDashboardData();
  // Solo keeps the reader's cash, limits and holdings in the browser, and so does a visitor on Look around:
  // the server has none of them, so the plan and its check read them from the device.
  const soloMode = data.lookAround === true || !(
    process.env.NEXT_PUBLIC_SUPABASE_URL &&
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  );
  const constraints = await getUserConstraints().catch(() => null);
  // Without their cash the plan would open on the example amount, as if they had saved none.
  if (constraints?.unread) return <AppShell data={data}><DataUnavailable what="your cash and currency" /></AppShell>;
  const companies = getThemeCompanies();
  const funds = await getFundMovesRead();
  const fundMoves = funds.moves;
  // Only a failed read is a notice: with no database connected (Solo) there is nothing to read and nothing to warn about.
  const fundUnknown = funds.status === 'failed' ? fundStatusWords('failed') : null;
  const groups = groupsBySymbol(data.tickers ?? []);

  // Cash with no saved currency is not on file in any currency: the plan starts from an example instead.
  const baseCurrency = constraints?.baseCurrency ?? null;
  const cash = typeof constraints?.cashAvailable === 'number' ? constraints.cashAvailable : null;
  const hasCapitalOnFile = cash !== null && cash > 0 && baseCurrency !== null;
  const cashWithoutCurrency = cash !== null && cash > 0 && baseCurrency === null;

  // 20 Dec ruling: the account is the whole account, cash plus the reader's own holdings (never the
  // practice account's), valued as every account surface values the book. With the example amount no
  // holding is counted, only this plan. A holding Lyra cannot value in the account's currency leaves the
  // book's worth unknown: then nothing is counted rather than part of it.
  const liveHoldings = data.portfolio.filter((holding) => !holding.retired);
  const book = hasCapitalOnFile ? bookTotals(liveHoldings, baseCurrency, cash ?? 0, data.fx ?? null) : null;
  const heldValue = book && book.currency === baseCurrency && book.valued.length === liveHoldings.length ? book.value : undefined;
  // How many were left unvalued, so the plan can say why no holding is counted.
  const unvaluedHoldings = book && heldValue === undefined ? Math.max(0, liveHoldings.length - book.valued.length) : 0;
  // The check before the trade counts what is already held of the name being planned. Only from a book
  // valued in full: part of a book would make every share of it look bigger than it is.
  const heldByName: Record<string, number> = {};
  for (const { holding, value } of heldValue === undefined ? [] : book?.valued ?? []) {
    const name = holding.symbol.toUpperCase();
    if (Number.isFinite(value)) heldByName[name] = (heldByName[name] ?? 0) + value;
  }
  const themeOf = (sym: string) => companies.find((c) => c.symbol.toUpperCase() === sym.toUpperCase())?.theme;
  const themeValue = new Map<string, number>();
  for (const { holding, value } of heldValue === undefined ? [] : book?.valued ?? []) {
    const t = themeOf(holding.symbol);
    if (t && Number.isFinite(value)) themeValue.set(t, (themeValue.get(t) ?? 0) + value);
  }

  // A sample close is not a price to size a trade from.
  const priced = data.signals.filter((s) => !s.sample);
  const history = await readSignalHistory(priced.map((s) => String(s.status)));
  const symbols: PlanSymbolContext[] = priced
    .map((s) => {
      const company = companies.find((c) => c.symbol.toUpperCase() === s.symbol.toUpperCase());
      const lifecycleStage = company ? stageFor(company, backingFor(company.symbol, undefined, fundMoves), s.score ?? 50) : undefined;
      // Same-theme money already held EXCLUDING this name (the guard adds this position on top).
      const theme = company?.theme;
      const selfInTheme = (book?.valued ?? [])
        .filter(({ holding }) => holding.symbol.toUpperCase() === s.symbol.toUpperCase() && themeOf(holding.symbol) === theme)
        .reduce((sum, { value }) => sum + (Number.isFinite(value) ? value : 0), 0);
      const sameThemeValue = theme && heldValue !== undefined ? Math.max(0, (themeValue.get(theme) ?? 0) - selfInTheme) : theme && !hasCapitalOnFile ? 0 : undefined;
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
        // No expected return is worked out from past setups: the plan says how many rose, and stops there.
        outcome: null,
        history: history[String(s.status)],
        themeLabel: theme ? humanizeTheme(theme) : undefined,
        sameThemeValue,
      };
    })
    .filter((x) => x.close > 0);

  const defaultAccountSize = hasCapitalOnFile ? Math.round(((cash ?? 0) + (heldValue ?? 0)) * 100) / 100 : 5000;
  const defaultMaxPositionPct = oneNameLimit(constraints?.maxPositionSizePct).pct;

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
      {fundUnknown ? <Notice kind="caution" headline={`${fundUnknown.charAt(0).toUpperCase()}${fundUnknown.slice(1)}`} lines={['A name\'s lifecycle stage may leave out fund backing.']} /> : null}
      <TradePlanCard
        emptyWhy={emptyWhy}
        onlySamples={onlySamples}
        mine={[...data.portfolio, ...data.watchlist].map((item) => item.symbol)}
        symbols={symbols}
        defaultAccountSize={defaultAccountSize}
        baseCurrency={baseCurrency}
        defaultMaxPositionPct={defaultMaxPositionPct}
        hasCapitalOnFile={hasCapitalOnFile}
        cashWithoutCurrency={cashWithoutCurrency}
        heldValue={heldValue}
        heldByName={heldByName}
        heldNames={liveHoldings.map((holding) => holding.symbol)}
        unvaluedHoldings={unvaluedHoldings}
        allNames={allNames}
        soloMode={soloMode}
      />
    </AppShell>
  );
}
