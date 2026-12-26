import type { ReactNode } from 'react';
import Link from 'next/link';
import { ChevronRight } from 'lucide-react';
import { TickerQuickSearch } from '@/components/TickerQuickSearch';
import { TickerLogo } from '@/components/TickerLogo';
import { LocalTime } from '@/components/LocalTime';
import { Sentences } from '@/components/Sentences';
import { SourceLink } from '@/components/SourceLink';
import { HeadlineFigure, ICON, ListCard, PlainRow, SourceLine, kitLabelClass } from '@/components/ScreenKit';
import { endedListing } from '@/lib/ended-listings';
import { dayInWords } from '@/lib/local-day';
import { HOURLY_SCREEN_LINES } from '@/lib/bar-basis';
import type { DailyScore } from '@/lib/daily-scores';
import { formatSharePrice, statusLabel } from '@/lib/format';
import type { MarketQuote } from '@/lib/market/quote';
import { OwnedNotScored, type OwnedLine } from '@/components/OwnedNotScored';
import { NotScannedPrice, type Lookup } from '@/components/NotScannedPrice';
import { ScoreLabel } from '@/components/track-record/ScoreLabel';
import { getSmallCapCompanies } from '@/lib/world-radar';

/** The price card's figure when the server read one: the exchange's own quote, never a score. */
interface KnownPrice {
  figure: string;
  when: ReactNode;
  source: string;
  /** The original quote page (row 525); absent for a source with no public page. */
  href: string | null;
}

/**
 * The ticker page for a name with no score, in the same cards as a scored one (mockups/ticker.html, "Not
 * scored"): who, the price when there is one, then the score card with "-" and the plain reason, the reader's
 * holding and the source line. It never shows a figure Lyra has not read. The who row opens More about, which
 * holds the ASX company basics and the names Lyra scores now (Lyra-comms ruling 9). A name with no price, which
 * may be a typing slip, also gets the search and those names here, so it is never a dead end. When the server
 * looked for its price and found none, the page says no listing was found (Lyra-walk, 24 Dec: /tickers/ZZZZ
 * read as a real name whose price was late, under a card titled "Price only").
 */
export function TickerNotScanned({
  symbol,
  priceRead = null,
  examples,
  retired = false,
  accountLots = [],
  asxClose,
  daily: read,
  coverage,
}: {
  symbol: string;
  /**
   * The server's own read of the name's price and when it was read, so a signed-out visitor sees it with no wait.
   * A read the source answered with "nothing under this symbol" comes here as not valid, and is how the page
   * knows no listing was found. A read that did not come back comes as null: the browser asks, and the page
   * claims neither.
   */
  priceRead?: Lookup | null;
  examples: { symbol: string; companyName: string }[];
  /** Lyra used to cover this symbol and switched it off - say that, with no name or price. */
  retired?: boolean;
  /** The signed-in reader's own lots of this name; Solo readers' are read from the browser. */
  accountLots?: OwnedLine[];
  asxClose?: MarketQuote | null;
  /** The score read once a day, for a company the half-hourly scan does not cover. 'unread' when those could not be read. */
  daily?: DailyScore | 'unread';
  /** How much the scan covered: a footnote above the source line, which ends the page. */
  coverage?: ReactNode;
}) {
  const clean = symbol.trim().toUpperCase();
  const daily = read === 'unread' ? undefined : read;
  const priced = Boolean(asxClose) || Boolean(priceRead?.valid && typeof priceRead.price === 'number' && priceRead.price > 0);
  const known = retired ? null : knownPrice(clean, asxClose, priceRead);
  const company = retired ? null : asxClose?.name ?? (priced ? priceRead?.name : null) ?? null;
  // The server asked the price source and it has nothing under this symbol: not a name whose price is late.
  const notFound = !retired && !priced && !daily && priceRead?.valid === false;
  // What happened to a name Lyra stopped covering, where that has been checked: bought, or a new ticker.
  const ended = retired ? endedListing(clean) : null;
  // The Small Caps page's own list, so the row never opens a page that is not there. Not for a ticker that ended: it may be another company's now.
  const researched = !retired && getSmallCapCompanies().some((small) => small.symbol === clean);
  const heading = retired ? `Lyra no longer covers ${clean}` : notFound ? `No market listing found for ${clean}` : null;
  return (
    <div
      className="grid gap-[12px] pb-28 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)] lg:items-start lg:gap-x-[16px] xl:pb-6"
      data-testid="ticker-not-scored"
    >
      <div className="grid min-w-0 gap-[12px]">
        <Link href={`/tickers/${encodeURIComponent(clean)}/more`} prefetch={false} className="flex min-h-11 items-center gap-[12px]" data-testid="ticker-who">
          <TickerLogo symbol={clean} companyName={company ?? clean} size={44} />
          <div className="min-w-0 flex-1">
            <h1 className="break-words text-[20px] font-bold leading-[1.15] tracking-[-0.01em] text-ink">{clean}</h1>
            {company ? <p className="break-words text-[14px] text-ink-3">{company}</p> : null}
          </div>
          <ChevronRight aria-hidden size={ICON.small} strokeWidth={ICON.stroke} className="shrink-0 text-ink-3" />
        </Link>
        {known ? (
          <section aria-label="Price" data-testid="ticker-price" className="terminal-panel rounded-panel p-[16px]">
            <HeadlineFigure label="Price" value={known.figure} />
            <p className="mt-1 text-xs text-ink-3">{known.when}</p>
            {known.href ? <SourceLink name={known.source} href={known.href} className="mt-[8px]" /> : null}
          </section>
        ) : null}
        {!known && !retired && !notFound ? <NotScannedPrice symbol={clean} accountLots={accountLots} initial={priceRead} saysNoScore={!read} /> : null}
      </div>

      <div className="grid min-w-0 gap-[12px]">
        <section aria-label="Score" data-testid="ticker-score" className="terminal-panel rounded-panel p-[16px]">
          <p className={kitLabelClass}>Score</p>
          <p className="mt-[2px] font-mono text-[34px] font-bold leading-none tracking-[-0.02em] text-ink">{daily ? Math.round(daily.score) : '-'}</p>
          {heading ? <h2 className="mt-[12px] text-sub font-semibold text-ink">{heading}</h2> : null}
          {notFound ? (
            <>
              <p className="mt-1 text-sub leading-relaxed text-ink-2">Lyra found no price under this symbol.</p>
              <p className="text-sub leading-relaxed text-ink-2">Check the spelling, or search for the company.</p>
            </>
          ) : (
            <p className={`${heading ? 'mt-1' : 'mt-[12px]'} text-sub leading-relaxed text-ink-2`}>
              {ended ? (
                <Sentences
                  plain
                  headline={ended.sentence}
                  lines={[ended.note, `No price, score or history is shown for ${clean}.`, 'A holding or watch you have under it is kept.']}
                />
              ) : retired ? (
                <>
                  The company this symbol stood for is no longer tracked under it, so no price, score or
                  history is shown. A holding or watch you have under {clean} is kept.
                </>
              ) : daily ? (
                <Sentences plain headline={statusLabel(daily.status)} lines={[`Read once a day, last after the close on ${dayInWords(daily.day)}`, ...HOURLY_SCREEN_LINES]} />
              ) : read === 'unread' ? (
                <>The score for {clean} could not be read just now.</>
              ) : priced ? (
                <>Price only for {clean}. Lyra has no score, RSI or chart for this listing.</>
              ) : (
                <>Lyra has no score, RSI or chart for {clean}.</>
              )}
            </p>
          )}
          {daily ? <ScoreLabel /> : null}
          {ended?.now ? (
            <ul className="mt-[4px]">
              <PlainRow tall chevron name={`Open ${ended.now}`} href={`/tickers/${ended.now}`} />
            </ul>
          ) : null}
          {researched ? (
            <ul className="mt-[4px]">
              <PlainRow tall chevron name="Small company research" href={`/small-caps/${encodeURIComponent(clean)}`} />
            </ul>
          ) : null}
          {ended ? <SourceLink name={ended.source.name} href={ended.source.url} className="-ml-2 flex" /> : null}
        </section>
        {!retired && <OwnedNotScored symbol={clean} accountLots={accountLots} saysNoScore={!read} />}
      </div>

      {!priced ? (
        <div className="grid min-w-0 gap-[12px]">
          {!retired ? <TickerQuickSearch /> : null}
          {examples.length > 0 ? (
            <ListCard title="Names Lyra scores now" titleLook="label">
              <li className="grid grid-cols-2 gap-1.5 border-b border-line pb-[12px] sm:grid-cols-3">
                {examples.map((t) => (
                  <Link
                    key={t.symbol}
                    href={`/tickers/${t.symbol}`}
                    prefetch={false}
                    className="flex min-h-11 items-center gap-2 rounded-cell border border-line bg-panel px-2.5 py-1.5 transition-colors md:min-h-7 md:[@media(pointer:coarse)]:min-h-11 hover:border-line-strong hover:bg-line/30"
                  >
                    <TickerLogo symbol={t.symbol} companyName={t.companyName} size={18} />
                    <span className="truncate font-mono text-[12px] font-semibold text-ink-title">{t.symbol}</span>
                  </Link>
                ))}
              </li>
              <PlainRow tall name="See the full radar" href="/radar" chevron />
            </ListCard>
          ) : null}
        </div>
      ) : null}

      <div className="grid min-w-0 gap-[12px] lg:col-start-2" data-testid="ticker-source">
        {coverage}
        <SourceLine source={known ? `Prices: ${known.source}` : undefined} />
      </div>
    </div>
  );
}

/** The price the server read, dated by its exchange day or its quote time; null when it read none it can name a currency for. */
function knownPrice(symbol: string, asxClose: MarketQuote | null | undefined, read: Lookup | null): KnownPrice | null {
  if (asxClose) {
    if (asxClose.price === null || !asxClose.sessionDate) return null;
    return { figure: formatSharePrice(asxClose.price, 'AUD'), when: `${asxClose.olderClose ? 'Last checked ASX close' : 'ASX close'}, ${dayInWords(asxClose.sessionDate)}`, source: asxClose.source ?? 'EODHD', href: null };
  }
  if (!read?.valid || typeof read.price !== 'number' || read.price <= 0 || !read.currency) return null;
  const source = read.source ?? 'Yahoo Finance';
  return {
    figure: formatSharePrice(read.price, read.currency),
    when: read.sessionDate ? `Exchange close, ${dayInWords(read.sessionDate)}` : read.asOf ? <>Market price at <LocalTime iso={read.asOf} /></> : 'Price date unavailable',
    source,
    href: source === 'EODHD' ? null : `https://finance.yahoo.com/quote/${encodeURIComponent(symbol)}`,
  };
}
