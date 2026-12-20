import { Suspense } from 'react';
import { Sunrise } from 'lucide-react';
import { AppShell } from '@/components/AppShell';
import { CheckInCard } from '@/components/preferences/CheckInCard';
import { ScanCoverageLine } from '@/components/ScanCoverageLine';
import { PlainRow } from '@/components/ScreenKit';
import { TelegramOffer } from '@/components/simple/TelegramOffer';
import { BriefingPreview } from '@/components/updates/BriefingPreview';
import { MarketReadView, sessionDay } from '@/components/updates/MarketReadView';
import { SoloMarketRead, SoloMarketReadView } from '@/components/updates/SoloMarketRead';
import { UpdateRow } from '@/components/updates/UpdateRow';
import { WorldBoardLoader } from '@/components/updates/WorldBoardView';
import { briefingDayLabel, briefingHasStopped } from '@/lib/briefing';
import { getBriefings } from '@/lib/briefing-live';
import { getDashboardData } from '@/lib/data';
import { companyLine, knownGroupName } from '@/lib/group-names';
import { getTelegramConnected } from '@/lib/home-account';
import { checkInOn } from '@/lib/preferences/check-in';
import { bookFor } from '@/lib/updates/book';
import { loadFacts, loadLatestRead, updatesAvailable, type PublishedRead } from '@/lib/updates/store';
import { sessionView } from '@/lib/updates/session-view';

export const metadata = { title: 'Updates' };
export const dynamic = 'force-dynamic';
/** Solo's first reader after a close waits for a price read of every listed name. */
export const maxDuration = 60;

/** The board and Telegram are independent of the read. Neither should delay its first paint. */
export default async function UpdatesPage() {
  const available = updatesAvailable();
  const [data, briefings] = await Promise.all([getDashboardData(), getBriefings(1)]);
  const solo = data.mode === 'solo';
  const read = !solo && available ? await loadLatestRead().catch(() => null) : null;
  const figures = read ? await viewFor(read) : null;
  const briefing = briefings.briefings[0];
  const now = new Date();
  const rows = (
    <>
      <Suspense fallback={null}>
        <WorldBoardLoader />
      </Suspense>
      {!briefing || briefingHasStopped(briefing.date, now.getTime()) ? (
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
            companies={Object.fromEntries(briefing.items.map(({ ticker }) => {
              const name = data.tickers.find((item) => item.symbol === ticker);
              return [ticker, companyLine(name?.companyName, knownGroupName(name?.category))];
            }))}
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
          <SoloMarketRead now={now} afterRows={afterRows}>{rows}</SoloMarketRead>
        </Suspense>
      ) : (
        <MarketReadView read={read} available={available} view={figures?.view} computedAt={figures?.computedAt} now={now} coverage={<ScanCoverageLine data={data} />} afterRows={afterRows}>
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

/** Never combine a writer's words with numbers or a timestamp from a different read. */
async function viewFor(read: PublishedRead) {
  try {
    const facts = await loadFacts(read.session);
    return facts && facts.hash === read.factsHash ? { view: sessionView(facts, 'worker'), computedAt: facts.computedAt } : null;
  } catch {
    return null;
  }
}
