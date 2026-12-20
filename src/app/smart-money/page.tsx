import { bookFor } from '@/lib/updates/book';
import { PageHeader } from '@/components/ScreenKitForms';
import { DataUnavailable } from '@/components/DataUnavailable';
import { GroupLabel, HeadlineRow, ListCard, Notice } from '@/components/ScreenKit';
import { AppShell } from '@/components/AppShell';
import { LocalTime } from '@/components/LocalTime';
import { SourceLink, safeSourceUrl } from '@/components/SourceLink';
import { SmartMoneyCard } from '@/components/SmartMoneyCard';
import { getDashboardData } from '@/lib/data';
import { fetchLiveSmartMoney } from '@/lib/smart-money-live';
import { aboutBacking } from '@/lib/smart-money';
import { clockIn } from '@/lib/timezone';

export const metadata = { title: 'Smart Money' };

export default async function SmartMoneyPage() {
  const data = await getDashboardData();
  const read = await fetchLiveSmartMoney();
  const items = read.status === 'extracted' ? read.items : [];
  // Only a headline about backing is worth showing in place of events; general world news never is (walk, 20 Dec).
  const backing = read.status === 'headlines' ? read.headlines.filter(({ headline }) => aboutBacking(headline)) : [];
  return (
    <AppShell data={data}>
      <div className="space-y-3 pb-28 xl:pb-6">
        <PageHeader title="Smart Money" sub="Government and big-tech money into small companies" />
        {read.status !== 'unavailable' && (
          <SourceLink name="Finnhub market news" href="https://finnhub.io/docs/api/market-news" readAt={read.readAt} />
        )}
        {read.status === 'extracted' && <SmartMoneyCard items={items} live book={bookFor(data)} />}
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
              <Notice headline="Backing events could not be worked out" lines={[`Lyra read the latest headlines at ${clockIn(new Date(read.readAt), 'Australia/Sydney')} Sydney time but could not pick out backing events from them.`]} />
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
          : <DataUnavailable what="the latest headlines" />)}
      </div>
    </AppShell>
  );
}
