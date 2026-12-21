import { CircleAlert } from 'lucide-react';
import { notFound } from 'next/navigation';
import { AppShell } from '@/components/AppShell';
import { Action, HeadlineFigure, KeyValueLine, ListCard, Notice, PlainRow, SourceLine } from '@/components/ScreenKit';
import { OpeningRow, PageHeader } from '@/components/ScreenKitForms';
import { SourceLink } from '@/components/SourceLink';
import { TryAgain } from '@/components/TryAgain';
import { ListingSourceLine } from '@/components/ipos/ListingSourceLine';
import { getDashboardData } from '@/lib/data';
import { getIpoBySymbolLive } from '@/lib/ipos-live';
import { closeDayOf } from '@/lib/price-as-of';
import { isRetired } from '@/lib/retired-symbols';
import {
  aboutWords,
  companyNameKey,
  effectiveIpoStatus,
  ipoCategoryLabel,
  isSpacUnit,
  listingDayWords,
  listingFinancials,
  listingPrice,
  listingRows,
  offerPriceLabel,
  SCENARIO_BAND_WORDS,
} from '@/lib/ipos';
import { formatNumber, formatSignedPercent } from '@/lib/format';

export const revalidate = 3600;

/** The tab is named for the listing: "HELX IPO · Lyra". */
export async function generateMetadata({ params }: { params: Promise<{ symbol: string }> }) {
  const { symbol } = await params;
  return { title: `${decodeURIComponent(symbol).toUpperCase()} IPO` };
}

/** The ticker in the address, only when it reads as one: a failed read cannot confirm what was asked for. */
function askedTicker(raw: string): string | null {
  let text = raw;
  try {
    text = decodeURIComponent(raw);
  } catch {
    // A broken escape in the address: read it as typed.
  }
  const symbol = text.toUpperCase();
  return /^[A-Z0-9.-]{1,12}$/.test(symbol) ? symbol : null;
}

/**
 * A listing opened, as explore-ipos.html draws it: the ticker and the company, the return since listing,
 * the listing's own rows, the way on to the ticker when Lyra covers it, and the source. The rest of what Lyra holds about the
 * company waits one tap deeper, a row each, and only where there is something to show.
 */
export default async function IpoDetailPage({ params }: { params: Promise<{ symbol: string }> }) {
  const { symbol } = await params;
  const lookup = await getIpoBySymbolLive(symbol);
  // Not found only when the read worked and the calendar has no such listing.
  if (!lookup) {
    notFound();
  }
  const data = await getDashboardData();
  // A failed read is not a missing listing: the render's failed-read frame, and nothing in the listing's place.
  if (lookup.source === 'unavailable') {
    return (
      <AppShell data={data}>
        <div className="space-y-3 pb-28 xl:pb-6">
          <PageHeader title={askedTicker(symbol) ?? 'New listings'} backFallback="/ipos" />
          <Notice kind="trouble" icon={CircleAlert} headline="Data unavailable" lines={['Lyra could not read the IPO calendar.', 'Nothing is shown in its place.']} />
          <TryAgain />
        </div>
      </AppShell>
    );
  }

  const { ipo, source } = lookup;
  const est = ipo.modelEstimate;
  // Listed means trading: a priced or upcoming deal has an expected day, not a listing day.
  const shownStatus = effectiveIpoStatus(ipo, new Date());
  // The ticker page's own test for a name it can show: the scan carries the ticker and it is not retired. Any
  // other name lands on "We don't cover X yet", so the button is drawn only when that page has something to open.
  const ticker = ipo.symbol.toUpperCase();
  const covered =
    data.signals.some((signal) => signal.symbol.toUpperCase() === ticker) &&
    !(data.retiredSymbols?.includes(ticker) ?? false) &&
    !(await isRetired(ticker));
  // A scan that could not be read cannot say either way.
  const scanRead = data.unavailable !== true;
  // The close Lyra already holds for a company in its scan set, with that close's date. Shown as stored, never turned into a return here.
  // Matched on the ticker AND the company (its exchange, or failing that its name): a reused ticker must never show another company's price.
  const held = data.signals.find((signal) => {
    if (signal.symbol !== ipo.symbol) return false;
    const setting = data.tickers.find((t) => t.symbol === signal.symbol);
    const sameExchange = Boolean(setting?.exchange) && ipo.exchange !== '-' && setting?.exchange.toLowerCase() === ipo.exchange.toLowerCase();
    const a = companyNameKey(signal.companyName ?? '');
    const b = companyNameKey(ipo.companyName);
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
  // One tap deeper, a row each, and only where there is something to show. The calendar's own rows store the company name as the description.
  const about = aboutWords(ipo);
  const record = source !== 'sample' && ipo.source ? ipo.source : null;
  const more = Boolean(about) || financials.length > 0 || Boolean(est) || ipo.products.length > 0 || ipo.notableProjects.length > 0 || ipo.keyPeople.length > 0 || Boolean(record);

  return (
    <AppShell data={data}>
      <div className="space-y-3 pb-28 xl:pb-6">
        <PageHeader title={ipo.symbol} sub={[ipo.companyName, sector].filter(Boolean).join(' · ')} backFallback="/ipos" />

        {/* Sample records carry real company names beside made-up figures, so they say so before anything else. */}
        {source === 'sample' ? (
          <Notice kind="caution" headline="These are example figures, not a real listing." lines={['The dates, prices and valuations are made up to show how this page works.']} />
        ) : null}

        {/* The list tags a SPAC unit beside its name. Opened, the page says it too, since it has no company figures to show. */}
        {isSpacUnit(ipo) ? (
          <p className="text-sub text-ink-2">This is a SPAC unit, a blank-check shell that raised money to buy a company later.</p>
        ) : null}

        {figure ? (
          <section className="terminal-panel rounded-panel p-4" aria-label="Since listing">
            <HeadlineFigure
              label="Since listing"
              value={formatSignedPercent(ipo.returnSinceIpoPct as number)}
              tone={(ipo.returnSinceIpoPct as number) > 0 ? 'up' : (ipo.returnSinceIpoPct as number) < 0 ? 'down' : 'flat'}
              change={ipo.currentPrice ? `${listingPrice(ipo.currentPrice)} now` : undefined}
              note={`${day}${Number.isFinite(ipo.offerPrice) ? ` at ${offerPriceLabel(ipo, listingPrice)}` : ''}`}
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

        {/* A button must lead somewhere: the ticker page only for a name the scan carries. */}
        {covered ? (
          <Action wide href={`/tickers/${encodeURIComponent(ipo.symbol)}`}>
            Open {ipo.symbol}
          </Action>
        ) : scanRead ? (
          <p className="text-sub text-ink-2">Lyra does not cover {ipo.symbol} yet, so it has no score or chart to open.</p>
        ) : (
          <p className="text-sub text-ink-2">Data unavailable: Lyra could not read its scan, so it cannot say whether it covers {ipo.symbol}.</p>
        )}

        {/* Not in the render: what the company is, its own figures, the modelled band and the rest, one tap deeper. */}
        {more ? (
        <ListCard label="More about the listing">
          {about ? (
            <OpeningRow name="About the company">
              <p className="text-sub text-ink-2">{about}</p>
            </OpeningRow>
          ) : null}
          {financials.length > 0 ? (
            <OpeningRow name="Financials, last 12 months">
              <div className="space-y-1 text-sub">
                {financials.map(([label, value]) => <KeyValueLine key={label} label={label} value={value} />)}
              </div>
            </OpeningRow>
          ) : null}
          {/* Shown only with a band to show: a listing with no price or no figures has no row saying so. */}
          {est ? (
            <OpeningRow name="Price band">
              <div className="space-y-2">
                <div className="grid grid-cols-3 gap-2 text-center">
                  <p><span className="block text-xs text-ink-3">Bear</span><span className="font-mono text-sub text-negative">{listingPrice(est.bearPrice)}</span></p>
                  <p><span className="block text-xs text-ink-3">Base</span><span className="font-mono text-sub text-ink">{listingPrice(est.basePrice)}</span></p>
                  <p><span className="block text-xs text-ink-3">Bull</span><span className="font-mono text-sub text-positive">{listingPrice(est.bullPrice)}</span></p>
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
            </OpeningRow>
          ) : null}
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
          {/* Row 579: a live listing links the record it was read from, and when. One tap deeper, so the page ends on one source line. */}
          {record ? (
            <OpeningRow name="Source record">
              <SourceLink name={record.name} href={record.url} readAt={record.readAt} />
            </OpeningRow>
          ) : null}
        </ListCard>
        ) : null}

        {/* One source line. A live listing's reads as the list's does, with the day it was read. */}
        {source === 'sample' ? <SourceLine words="Finnhub IPO calendar · Figures are examples" /> : <ListingSourceLine readAt={ipo.source?.readAt ?? null} />}
      </div>
    </AppShell>
  );
}
