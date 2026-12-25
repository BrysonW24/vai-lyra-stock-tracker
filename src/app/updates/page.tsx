import { Suspense } from 'react';
import { Sunrise } from 'lucide-react';
import { AppShell } from '@/components/AppShell';
import { CheckInCard } from '@/components/preferences/CheckInCard';
import { ScanCoverageLine } from '@/components/ScanCoverageLine';
import { PlainRow } from '@/components/ScreenKit';
import { TelegramOffer } from '@/components/simple/TelegramOffer';
import { TryAgain } from '@/components/TryAgain';
import { BriefingPreview } from '@/components/updates/BriefingPreview';
import { MarketReadView, sessionDay } from '@/components/updates/MarketReadView';
import { WorthALook } from '@/components/updates/OneRead';
import { SoloMarketRead, SoloMarketReadView } from '@/components/updates/SoloMarketRead';
import { StoryParts } from '@/components/updates/StoryParts';
import { UpdateRow } from '@/components/updates/UpdateRow';
import { WorthALookLoader, YourNamesLines } from '@/components/updates/WorthALookLoader';
import { YourNames } from '@/components/updates/YourNames';
import { ScoreLabel } from '@/components/track-record/ScoreLabel';
import { WorldBoardLoader } from '@/components/updates/WorldBoardView';
import { briefingDayLabel, briefingHasStopped } from '@/lib/briefing';
import { readLatestBriefing } from '@/lib/briefing-live';
import { getDashboardData } from '@/lib/data';
import { knownGroupName } from '@/lib/group-names';
import { getTelegramConnected } from '@/lib/home-account';
import { checkInOn } from '@/lib/preferences/check-in';
import { bookFor } from '@/lib/updates/book';
import { latestReadForPage } from '@/lib/updates/last-read';
import { withSavedFigures } from '@/lib/updates/saved-facts';
import type { SessionView } from '@/lib/updates/session-view';
import { quotesFor, yourNames } from '@/lib/updates/your-names';
import { updatesAvailable } from '@/lib/updates/store';

export const metadata = { title: 'Updates' };
export const dynamic = 'force-dynamic';
/** Solo's first reader after a close waits for a price read of every listed name. */
export const maxDuration = 60;

/** The board and Telegram are independent of the read. Neither should delay its first paint. */
export default async function UpdatesPage() {
  const available = updatesAvailable();
  const [data, latestBriefing] = await Promise.all([getDashboardData(), readLatestBriefing()]);
  const solo = data.mode === 'solo';
  const latest = !solo && available ? await withSavedFigures(await latestReadForPage()) : null;
  const briefing = latestBriefing.status === 'stored' ? latestBriefing.briefing : undefined;
  const now = new Date();

  // The reader's own names, second on the page. An account's are its record on the server; with no account
  // they are on the device and read there. A book that could not be read draws no card: that is not "none".
  const book = bookFor(data);
  const held = book.mode === 'account' ? data.portfolio.map((holding) => holding.symbol.toUpperCase()) : [];
  const watched = book.mode === 'account' ? data.watchlist.map((row) => row.symbol.toUpperCase()) : [];
  const quotes = quotesFor(data);
  const mine = book.mode === 'account' ? yourNames(held, watched, quotes).rows.map((row) => row.symbol) : [];
  const mineProps = { book: book.mode, held, watched, quotes: book.mode === 'device' ? quotes : quotesFor(data, [...held, ...watched]) };
  // The rows are sent at once with each line's space kept; the 30-day lines follow, so the page never waits on them.
  // A book kept on the device has no lines: its names never leave the device, so the server cannot read their closes.
  const names = book.mode === 'none' && data.mode !== 'demo' ? null : mine.length === 0 ? <YourNames {...mineProps} /> : (
    <Suspense fallback={<YourNames {...mineProps} pending />}>
      <YourNamesLines {...mineProps} symbols={mine} />
    </Suspense>
  );
  // One setup, with its price, its 30 days and one fact that could go wrong. The closes are read behind the card.
  const worth = (view: SessionView) => {
    const pick = view.strong.find((name) => name.isNew);
    const quote = pick ? quotes[pick.symbol.toUpperCase()] : undefined;
    return (
      <Suspense fallback={<WorthALook view={view} quote={quote} label={<ScoreLabel />} />}>
        <WorthALookLoader view={view} quote={quote} label={<ScoreLabel />} />
      </Suspense>
    );
  };
  const story = <StoryParts />;
  const rows = (
    <>
      <Suspense fallback={null}>
        <WorldBoardLoader />
      </Suspense>
      {latestBriefing.status === 'failed' ? (
        // "Could not look" is never "there is none".
        <>
          <PlainRow name="Evening briefing" icon={Sunrise} group="research" second="Could not load just now" />
          {/* The read above failed too and has its own Try again, which reloads the whole page: one button, not two. */}
          {latest?.failed && latest.read ? null : (
            <li className="border-b border-line py-2 last:border-b-0">
              <TryAgain />
            </li>
          )}
        </>
      ) : !briefing || briefingHasStopped(briefing.date, now.getTime()) ? (
        <PlainRow
          name="Evening briefing"
          icon={Sunrise}
          group="research"
          second={briefing ? `None since ${briefingDayLabel(briefing.date)}` : 'None published yet'}
          href="/briefing"
          chevron
        />
      ) : (
        <UpdateRow name="Evening briefing" second={briefingDayLabel(briefing.date)}>
          <BriefingPreview
            briefing={briefing}
            book={bookFor(data)}
            companies={Object.fromEntries(
              data.tickers
                .filter(({ symbol }) => briefing.items.some((item) => item.lyraSymbols[0] === symbol))
                .map(({ symbol, companyName, category }) => [symbol, { name: companyName === symbol ? '' : companyName, industry: knownGroupName(category) ?? '' }]),
            )}
          />
        </UpdateRow>
      )}
    </>
  );
  const afterRows = (
    <>
      {checkInOn() && <CheckInCard />}
      {data.mode === 'supabase' && (
        <Suspense fallback={null}>
          <UpdatesTelegram closed={sessionDay(now).closed} />
        </Suspense>
      )}
    </>
  );

  return (
    <AppShell data={data} publicPage>
      {solo ? (
        <Suspense fallback={<SoloMarketReadView now={now} read={undefined}>{rows}</SoloMarketReadView>}>
          <SoloMarketRead now={now} afterRows={afterRows} names={names} worth={worth} story={story}>{rows}</SoloMarketRead>
        </Suspense>
      ) : (
        <MarketReadView read={latest?.read ?? null} failed={latest?.failed} available={available} view={latest?.figures?.view} computedAt={latest?.figures?.computedAt} now={now} coverage={<ScanCoverageLine data={data} />} afterRows={afterRows} names={names} worth={worth} story={story}>
          {rows}
        </MarketReadView>
      )}
    </AppShell>
  );
}

async function UpdatesTelegram({ closed }: { closed: boolean }) {
  return (
    <TelegramOffer
      connected={await getTelegramConnected()}
      // Connect is the page's one gradient button on a weekend too (revision 3). Only the example waits for a session day.
      preview={!closed && (
        <div className="rounded-control bg-well p-[12px]">
          <p className="mb-1 text-xs text-ink-3">Example</p>
          <p className="w-fit max-w-full rounded-panel rounded-bl-[4px] bg-panel px-[11px] py-[8px] text-sub leading-[1.35] text-ink">
            <b className="font-semibold">Fell below your US$170 level</b>
            <span className="block">Texas Instruments (TXN) · Chips</span>
            <span className="block"><b className="font-semibold text-negative">US$168.40</b> at the last hourly close</span>
          </p>
        </div>
      )}
    />
  );
}
