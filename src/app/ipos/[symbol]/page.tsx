import { notFound } from 'next/navigation';
import { AppShell } from '@/components/AppShell';
import { Action, HeadlineFigure, KeyValueLine, ListCard, Notice, PlainRow, SourceLine } from '@/components/ScreenKit';
import { OpeningRow, PageHeader } from '@/components/ScreenKitForms';
import { SourceLink } from '@/components/SourceLink';
import { getDashboardData } from '@/lib/data';
import { getIpoBySymbolLive } from '@/lib/ipos-live';
import { closeDayOf } from '@/lib/price-as-of';
import {
  effectiveIpoStatus,
  ipoCategoryLabel,
  listingDayWords,
  listingFinancials,
  listingRows,
  noScenarioWords,
  offerPriceLabel,
  SCENARIO_BAND_WORDS,
} from '@/lib/ipos';
import { formatCurrency, formatNumber, formatSignedPercent } from '@/lib/format';

export const revalidate = 3600;

/** The tab is named for the listing: "HELX IPO · Lyra". */
export async function generateMetadata({ params }: { params: Promise<{ symbol: string }> }) {
  const { symbol } = await params;
  return { title: `${decodeURIComponent(symbol).toUpperCase()} IPO` };
}

/**
 * A listing opened, as explore-ipos.html draws it: the ticker and the company, the return since listing,
 * the listing's own rows, the way on to the ticker and the source. The rest of what Lyra holds about the
 * company waits one tap deeper, a row each, and only where there is something to show.
 */
export default async function IpoDetailPage({ params }: { params: Promise<{ symbol: string }> }) {
  const { symbol } = await params;
  const lookup = await getIpoBySymbolLive(symbol);
  if (!lookup) {
    notFound();
  }

  const { ipo, source } = lookup;
  const data = await getDashboardData();
  const est = ipo.modelEstimate;
  // Listed means trading: a priced or upcoming deal has an expected day, not a listing day.
  const shownStatus = effectiveIpoStatus(ipo, new Date());
  // The close Lyra already holds for a company in its scan set, with that close's date. Shown as stored, never turned into a return here.
  // Matched on the ticker AND the company (its exchange, or failing that its name): a reused ticker must never show another company's price.
  const norm = (name: string) => name.toLowerCase().replace(/\b(inc|corp|corporation|ltd|limited|plc|co|holdings|class [a-z])\b\.?/g, '').replace(/[^a-z0-9]/g, '');
  const held = data.signals.find((signal) => {
    if (signal.symbol !== ipo.symbol) return false;
    const setting = data.tickers.find((t) => t.symbol === signal.symbol);
    const sameExchange = Boolean(setting?.exchange) && ipo.exchange !== '-' && setting?.exchange.toLowerCase() === ipo.exchange.toLowerCase();
    const a = norm(signal.companyName ?? '');
    const b = norm(ipo.companyName);
    return sameExchange || (a.length > 2 && a === b);
  });
  // The close's own day, only once that session has closed, with the currency it is quoted in.
  const closeDay = held ? closeDayOf({ symbol: held.symbol, stamp: held.lastUpdated, priceDay: held.priceDay, priceFinal: held.priceFinal }) : null;
  // Currency: the quote's own word first, then the listing suffix (.AX), then a US exchange. Anything else is left out, never guessed as dollars.
  const quoted = (held as { currency?: string } | undefined)?.currency;
  const US_EXCHANGES = ['NASDAQ', 'NYSE', 'NYSE AMERICAN', 'NYSE ARCA', 'AMEX', 'BATS', 'CBOE'];
  const currencyCode = quoted && /^[A-Z]{3}$/.test(quoted)
    ? quoted
    : /\.[A-Z]{1,3}$/.test(ipo.symbol.toUpperCase()) && !ipo.symbol.toUpperCase().endsWith('.AX')
      ? null
      : ipo.symbol.toUpperCase().endsWith('.AX')
        ? 'AUD'
        : US_EXCHANGES.includes(ipo.exchange.toUpperCase()) ? 'USD' : null;
  const heldCurrency = currencyCode ? ({ USD: 'US$', AUD: 'A$' } as Record<string, string>)[currencyCode] ?? `${currencyCode} ` : null;
  const lastClose: [string, string] | undefined = held && closeDay && held.priceFinal === true && heldCurrency && Number.isFinite(held.close)
    ? [`Last close, ${closeDay}`, `${heldCurrency}${formatNumber(held.close, 2)}`]
    : undefined;

  // The render leads with the return since listing. With no return held, the day it listed (or is expected) leads instead.
  const figure = ipo.returnSinceIpoPct !== undefined && Number.isFinite(ipo.returnSinceIpoPct);
  const day = listingDayWords(ipo, shownStatus);
  const rows = listingRows(ipo, { status: shownStatus, figure, lastClose });
  const financials = listingFinancials(ipo);
  const sector = ipo.category === 'uncategorised' ? null : ipoCategoryLabel(ipo.category);

  return (
    <AppShell data={data}>
      <div className="space-y-3 pb-28 xl:pb-6">
        <PageHeader title={ipo.symbol} sub={[ipo.companyName, sector].filter(Boolean).join(' · ')} backFallback="/ipos" />

        {/* Sample records carry real company names beside made-up figures, so they say so before anything else. */}
        {source === 'sample' ? (
          <Notice kind="caution" headline="These are example figures, not a real listing." lines={['The dates, prices and valuations are made up to show how this page works.']} />
        ) : null}

        {figure ? (
          <section className="terminal-panel rounded-panel p-4" aria-label="Since listing">
            <HeadlineFigure
              label="Since listing"
              value={formatSignedPercent(ipo.returnSinceIpoPct as number)}
              tone={(ipo.returnSinceIpoPct as number) > 0 ? 'up' : (ipo.returnSinceIpoPct as number) < 0 ? 'down' : 'flat'}
              change={ipo.currentPrice ? `${formatCurrency(ipo.currentPrice)} now` : undefined}
              note={`${day}${Number.isFinite(ipo.offerPrice) ? ` at ${offerPriceLabel(ipo, formatCurrency)}` : ''}`}
            />
          </section>
        ) : (
          <p className="text-sub text-ink-2">{day}</p>
        )}

        {rows.length > 0 ? (
          <ListCard title="The listing">
            {rows.map(([name, value]) => <PlainRow key={name} name={name} value={value} />)}
          </ListCard>
        ) : null}

        <Action wide href={`/tickers/${encodeURIComponent(ipo.symbol)}`}>
          Open {ipo.symbol}
        </Action>

        {/* Not in the render: what the company is, its own figures, the modelled band and the rest, one tap deeper. */}
        <ListCard label="More about the listing">
          {ipo.description ? (
            <OpeningRow name="About the company">
              <p className="text-sub text-ink-2">{ipo.description}</p>
            </OpeningRow>
          ) : null}
          {financials.length > 0 ? (
            <OpeningRow name="Financials, last 12 months">
              <div className="space-y-1 text-sub">
                {financials.map(([label, value]) => <KeyValueLine key={label} label={label} value={value} />)}
              </div>
            </OpeningRow>
          ) : null}
          <OpeningRow name="Price band">
            {est ? (
              <div className="space-y-2">
                <div className="grid grid-cols-3 gap-2 text-center">
                  <p><span className="block text-xs text-ink-3">Bear</span><span className="font-mono text-sub text-negative">{formatCurrency(est.bearPrice)}</span></p>
                  <p><span className="block text-xs text-ink-3">Base</span><span className="font-mono text-sub text-ink">{formatCurrency(est.basePrice)}</span></p>
                  <p><span className="block text-xs text-ink-3">Bull</span><span className="font-mono text-sub text-positive">{formatCurrency(est.bullPrice)}</span></p>
                </div>
                <p data-testid="band-words" className="text-xs leading-5 text-ink-2">{SCENARIO_BAND_WORDS}</p>
                <p className="text-xs leading-5 text-ink-3">Confidence: {est.confidence}</p>
                <ul className="space-y-1">
                  {est.rationale.map((r, i) => (
                    <li key={i} className="text-xs leading-5 text-ink-2">• {r}</li>
                  ))}
                </ul>
                <p className="text-xs leading-4 text-ink-3">
                  This is a deterministic research range, not a forecast, price target, or recommendation. Vivacity is not a financial adviser.
                </p>
              </div>
            ) : (
              // No reference price -> no modelled range: never a $0.00 scenario (2026-08-14).
              <p className="text-sub text-ink-2">{noScenarioWords(ipo)}</p>
            )}
          </OpeningRow>
          {ipo.products.length > 0 ? (
            <OpeningRow name="Products">
              <ul className="space-y-1">{ipo.products.map((p) => <li key={p} className="text-sub text-ink-2">{p}</li>)}</ul>
            </OpeningRow>
          ) : null}
          {ipo.notableProjects.length > 0 ? (
            <OpeningRow name="Notable projects">
              <ul className="space-y-1">{ipo.notableProjects.map((p) => <li key={p} className="text-sub text-ink-2">{p}</li>)}</ul>
            </OpeningRow>
          ) : null}
          {ipo.keyPeople.length > 0 ? (
            <OpeningRow name="Key people">
              <ul className="space-y-1">
                {ipo.keyPeople.map((kp) => <li key={kp.name} className="text-sub text-ink-2"><span className="font-semibold text-ink">{kp.name}</span>, {kp.role}</li>)}
              </ul>
            </OpeningRow>
          ) : null}
        </ListCard>

        {/* Row 579: a live listing links the record it was read from, and when. */}
        {source !== 'sample' && ipo.source ? <SourceLink name={ipo.source.name} href={ipo.source.url} readAt={ipo.source.readAt} /> : null}
        <SourceLine words={source === 'sample' ? 'Finnhub IPO calendar · Figures are examples' : 'Finnhub IPO calendar'} />
      </div>
    </AppShell>
  );
}
