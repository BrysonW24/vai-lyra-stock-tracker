import { cache } from 'react';
import { NOTICE_LINK } from '@/components/ScreenKit';
import { SplitBar } from '@/components/ScreenKitCharts';
import type { CompanyFacts } from '@/lib/ingestion/company-facts';
import { readSizeRank, type RankAnswer } from '@/lib/ingestion/size-rank';
import { localDayIso, writtenDay } from '@/lib/local-day';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import type { SignalRow, TickerSetting } from '@/types/scanner';
import { CompanyCard, CompanyUnread } from './CompanyCard';
import { readCompany } from './read-company';
import { exchangeWords, noPlaceWords, ofWords, placeWords, pricesWords } from './where-it-sits';

const TITLE = 'Where it sits';

/** What the card's place shows while the facts are read (ticker-v3.html, frame 5). */
export function WhereItSitsLoading() {
  return (
    <CompanyCard title={TITLE} busy>
      <span aria-hidden className="block h-[14px] w-full rounded-control bg-well" />
      <span aria-hidden className="block h-[8px] w-full rounded-control bg-well" />
    </CompanyCard>
  );
}

export function WhereItSitsCard({ sits, exchange, answer }: { sits?: CompanyFacts['sits']; exchange?: string | null; answer: RankAnswer | 'unread' }) {
  const where = [sits ? `${sits.town}, ${sits.country}` : null, exchangeWords(exchange)].filter(Boolean).join(' · ');
  const rank = answer && answer !== 'unread' && 'rank' in answer ? answer.rank : null;
  const without = noPlaceWords(answer);
  return (
    <CompanyCard title={TITLE}>
      {where ? <p className="break-words text-sub text-ink-2">{where}</p> : null}
      {rank ? (
        <>
          <SplitBar
            label={`${placeWords(rank.place)} of ${rank.of}`}
            parts={Array.from({ length: rank.of }, (_, at) => ({ name: String(at + 1), share: 1, tone: at + 1 === rank.place ? (0 as const) : ('off' as const) }))}
          />
          <p className="break-words text-sub text-ink-2">
            <b className="font-semibold text-ink">{placeWords(rank.place)}</b> {ofWords(rank)}
          </p>
        </>
      ) : null}
      {without ? <p className="break-words text-sub text-ink-2">{without}</p> : null}
      <p className="break-words text-small text-ink-3">
        {sits ? (
          <span className="block">
            <a href={sits.sourceUrl} target="_blank" rel="noopener noreferrer" className={NOTICE_LINK}>Address from SEC</a>
            {`, read ${writtenDay(localDayIso(new Date(sits.readAt)))}`}
          </span>
        ) : null}
        {rank ? (
          <>
            <span className="block">{`Size is its latest price times the shares it reported on ${writtenDay(rank.sharesOn)}`}</span>
            <span className="block">{pricesWords(rank.pricesOn)}</span>
            <span className="block">Industry named by SEC</span>
          </>
        ) : null}
      </p>
    </CompanyCard>
  );
}

/** The card is drawn twice, for a phone and for a laptop, and read once. */
const readRank = cache(async (symbol: string, tickers: readonly TickerSetting[], signals: readonly SignalRow[]) => readSizeRank(await createSupabaseServerClient().catch(() => null), symbol, tickers, signals));

/**
 * "Where it sits" on the stock page (mockups/ticker-v3.html, frames 1c and 3b): its town and exchange, and its place by
 * size among the companies Lyra scans in the same industry. US companies only: no source Lyra keeps gives an ASX
 * company's town. With neither a town nor a place there is no card. A failed read says so.
 */
export async function WhereItSits({ symbol, exchange, tickers, signals }: { symbol: string; exchange?: string | null; tickers: readonly TickerSetting[]; signals: readonly SignalRow[] }) {
  const [{ facts, unread }, answer] = await Promise.all([readCompany(symbol), readRank(symbol, tickers, signals)]);
  if (unread === 'all') return <CompanyUnread title={TITLE} message="Where this company sits did not load." />;
  if (!facts.sits && !(answer && answer !== 'unread' && 'rank' in answer)) return null;
  return <WhereItSitsCard sits={facts.sits} exchange={exchange} answer={answer} />;
}
