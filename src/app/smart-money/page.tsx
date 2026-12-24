import { bookFor } from '@/lib/updates/book';
import { PageHeader } from '@/components/ScreenKitForms';
import { TryAgain } from '@/components/TryAgain';
import { GroupLabel, HeadlineRow, ListCard, Notice, SourceLine } from '@/components/ScreenKit';
import { AppShell } from '@/components/AppShell';
import { LocalTime } from '@/components/LocalTime';
import { safeSourceUrl } from '@/components/SourceLink';
import { SmartMoneyCard } from '@/components/SmartMoneyCard';
import { getDashboardData } from '@/lib/data';
import { fetchLiveSmartMoney } from '@/lib/smart-money-live';
import { aboutBacking, eventDay, sameCompany } from '@/lib/smart-money';
import { groupsBySymbol } from '@/lib/group-names';
import { clockIn } from '@/lib/timezone';

export const metadata = { title: 'Smart Money' };

export default async function SmartMoneyPage() {
  const data = await getDashboardData();
  const read = await fetchLiveSmartMoney();
  const items = read.status === 'extracted' ? read.items : [];
  // Only a headline about backing is worth showing in place of events; general world news never is (walk, 20 Dec).
  const backing = read.status === 'headlines' ? read.headlines.filter(({ headline }) => aboutBacking(headline)) : [];
  const readClock = read.status === 'unavailable' ? undefined : clockIn(new Date(read.readAt), 'Australia/Sydney');
  // The group and the score at the last scan, only where the scan list's company is the one the event names. A sample scan scores nothing here.
  const listed = groupsBySymbol(data.tickers ?? []);
  const groups: Record<string, string> = {};
  const scores: Record<string, number> = {};
  const scoredDays: Record<string, string> = {};
  for (const { ticker, company } of items) {
    const signal = data.signals.find((s) => s.symbol === ticker);
    if (!sameCompany(company, signal?.companyName ?? data.tickers.find((t) => t.symbol === ticker)?.companyName)) continue;
    if (listed[ticker]) groups[ticker] = listed[ticker];
    if (signal?.score != null && data.mode !== 'demo') {
      scores[ticker] = signal.score;
      if (signal.scoredDay) scoredDays[ticker] = signal.scoredDay;
    }
  }
  return (
    <AppShell data={data}>
      <div className="space-y-3 pb-28 xl:pb-6">
        <PageHeader title="Smart Money" sub="Government and big-tech money into small companies" />
        {read.status === 'extracted' && <SmartMoneyCard items={items} live book={bookFor(data)} groups={groups} scores={scores} scoredDays={scoredDays} readClock={readClock} />}
        {read.status === 'headlines' && (
          <>
            {read.headlines.length === 0 ? (
              <>
                <Notice headline="Backing events could not be worked out" lines={['Lyra read the latest headlines but could not pick out backing events from them.']} />
                <Notice headline="No headlines to show" lines={['The latest feed had no linked headlines.']} />
              </>
            ) : backing.length === 0 ? (
              // The summary step did not run and no headline names both a backer and money. That is not "Nothing found"
              // (only a step that ran can say so): the page says the events could not be worked out, with the time of the read.
              <Notice headline="Backing events could not be worked out" lines={[`Lyra read the latest headlines at ${readClock} Sydney time but could not pick out backing events from them.`]} />
            ) : (
              <>
                {/* The summary step did not run, so this is not "nothing found": the headlines about backing are shown as they are. */}
                <Notice headline="Backing events could not be worked out" lines={['Lyra read the latest headlines but could not pick out backing events from them.', 'The headlines are below as they came.']} />
                <GroupLabel>Headlines about backing</GroupLabel>
                <ListCard label="Headlines about backing">
                  {backing.map(({ headline, source, datetime, url }) => (
                    <HeadlineRow
                      key={url + headline}
                      title={headline}
                      meta={<>{source || 'Finnhub'} · <LocalTime iso={new Date(datetime * 1000).toISOString()} /></>}
                      href={safeSourceUrl(url) ?? undefined}
                      external
                    />
                  ))}
                </ListCard>
              </>
            )}
          </>
        )}
        {read.status === 'unavailable' && (data.mode === 'solo'
          ? <Notice kind="caution" headline="Solo has no headlines feed" lines={['This copy of Lyra does not read market news, so there is nothing to load or retry.']} />
          // The render's failed frame, in its words: what could not be read, and that nothing stands in for it.
          : (
            <section aria-label="Data unavailable" className="space-y-3">
              <Notice kind="trouble" headline="Data unavailable" lines={['Lyra could not read the latest headlines.', 'Nothing is shown in its place.']} />
              <TryAgain />
            </section>
          ))}
        {read.status !== 'unavailable' && <SourceLine words={`Headlines: Finnhub, read ${readClock}, ${eventDay(read.readAt)}`} />}
      </div>
    </AppShell>
  );
}
