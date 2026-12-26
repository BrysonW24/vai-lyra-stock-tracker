'use client';

import { useMemo, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { ChevronRight, Sparkles } from 'lucide-react';
import type { DashboardData } from '@/types/scanner';
import type { MarketContextSnapshot } from '@/lib/market-context';
import type { CalendarEvent } from '@/lib/calendar';
import { bookBriefSentences, buildDailyBrief, type BriefLine } from '@/lib/daily-brief';
import { sharedSession } from '@/lib/home-words';
import type { LocalQuotes } from '@/lib/local-dashboard';
import { reportsToday } from '@/lib/own-reports';
import { bookOf, isPriced } from '@/lib/portfolio-totals';
import { BriefAiNarration } from '@/components/BriefAiNarration';
import { useDirectCalls } from '@/components/DirectCalls';
import { DataMark } from '@/components/phone/DataLabel';
import { ICON } from '@/components/ScreenKit';
import { OpeningRow } from '@/components/ScreenKitForms';
import { bookDayChange, bookMoveSources } from '@/components/simple/SimpleBook';
import { SimpleSection } from '@/components/simple/SimpleSection';

interface DailyBriefCardProps {
  data: DashboardData;
  market: MarketContextSnapshot;
  /** The calendar's dates, or null when it was not read: then nothing is said about who reports. */
  events?: CalendarEvent[] | null;
  /** Solo only: the prices read for held names the scan does not cover. */
  quotes?: LocalQuotes;
  /** Solo only: the book on this device, or its first prices, are still being read. */
  reading?: boolean;
}

const NO_QUOTES: LocalQuotes = {};

/** One line of the brief: what it is about, then the sentence. A line about a name opens its setup. */
function BriefRow({ line }: { line: BriefLine }) {
  const text = (
    <span className="flex min-w-0 flex-1 flex-col">
      <span className="text-xs text-ink-3">{line.label}</span>
      <span className="break-words text-sm leading-snug text-ink">{line.text}</span>
    </span>
  );
  const look = 'flex min-h-11 items-center gap-3 py-2';
  return (
    <li className="border-b border-line last:border-b-0">
      {line.symbol ? (
        // These lines name the reader's own holdings and watchlist, so the link is never prefetched.
        <Link prefetch={false} href={`/tickers/${line.symbol}/more?view=setup`} className={`${look} transition hover:bg-panel`}>
          {text}
          <ChevronRight aria-hidden size={ICON.small} strokeWidth={ICON.stroke} className="shrink-0 text-ink-3" />
        </Link>
      ) : (
        <div className={look}>{text}</div>
      )}
    </li>
  );
}

/**
 * "Daily brief" on Home (home-widgets-markets.html): two sentences about the reader's own book, from the
 * same figures "Your book" and "Coming up" show. Everything the brief said before - the headline, the
 * backdrop, every line and the AI's wording - is one tap deeper under "The whole brief". All of it comes
 * from the scan; nothing here is AI-invented. The AI's request waits until that row is opened, and the
 * lines it says it sends "as shown here" are in the same row. A reader who watches names but holds none
 * is asked for what they own, and still gets the whole brief: the market and their watched names.
 */
export function DailyBriefCard({ data, market, events = null, quotes = NO_QUOTES, reading = false }: DailyBriefCardProps) {
  const direct = useDirectCalls();
  const [opened, setOpened] = useState(false);
  const brief = useMemo(() => buildDailyBrief(data, market, direct), [data, market, direct]);
  // The same brief with nobody's book in it: what a free model is shown for a no-account reader
  // who has not switched on "Include my portfolio".
  const marketBrief = useMemo(() => buildDailyBrief({ ...data, portfolio: [], watchlist: [] }, market), [data, market]);
  const sample = data.mode === 'demo';
  const frame = (sub: string, children?: ReactNode) => (
    <SimpleSection title="Daily brief" icon={Sparkles} group="desk" sub={sub} href="/portfolio" linkLabel="Open your portfolio" chip={sample ? <DataMark kind="sample" /> : undefined}>
      {children}
    </SimpleSection>
  );
  const whole = (edge: string) => (
    <ul className={edge} onClick={() => setOpened(true)}>
      <OpeningRow name="The whole brief">
        <p className="text-base leading-snug text-ink-title">{brief.headline}</p>
        {/* The backdrop is named only from a live market read; a sample one is said in the Market line. */}
        {market.source === 'live' ? <p className="text-xs text-ink-3">{`${brief.regimeLabel} backdrop`}</p> : null}
        {/* AI narration appears here when enabled in Account; otherwise nothing renders. */}
        {opened ? (
          <div className="-mx-[16px] mt-2 border-t border-line empty:hidden [&>div]:border-b-0">
            <BriefAiNarration brief={brief} marketBrief={marketBrief} />
          </div>
        ) : null}
        <ul className="mt-2 border-t border-line">
          {brief.lines.map((line) => (
            <BriefRow key={`${line.label}-${line.text}`} line={line} />
          ))}
        </ul>
        <div className="border-t border-line pt-2 text-xs text-ink-3">
          <p>Auto-generated from the latest scan.</p>
          <p>Enable AI in Account to have it written for you.</p>
        </div>
      </OpeningRow>
    </ul>
  );
  // The book on this device, or its first prices, not read yet: nothing is said about it.
  if (reading) return frame('About your book');
  if (data.portfolio.length === 0) return frame('Add what you own to get a brief', data.watchlist.length > 0 ? whole('-my-2') : undefined);

  const priced = data.portfolio.every(isPriced);
  const doubted = data.portfolio.some((holding) => holding.splitCheck);
  const change = priced && !doubted ? bookDayChange(data, data.portfolio, quotes, bookOf(data)) : null;
  const sentences = bookBriefSentences({
    pct: change?.pct ?? null,
    // The move's own day, from the holdings it adds up: the scan's newest day can be another market's.
    session: sharedSession(bookMoveSources(data, data.portfolio, quotes)),
    reporting: events ? reportsToday(new Date(), events, data.portfolio.map((holding) => holding.symbol)).length : null,
  });
  return frame(
    'About your book',
    <>
      {sentences.map((sentence) => (
        <p key={sentence} data-brief-line className="text-body leading-snug text-ink">{sentence}</p>
      ))}
      {whole('-mb-2 mt-2 border-t border-line')}
    </>,
  );
}
