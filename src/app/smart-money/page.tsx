import { bookFor } from '@/lib/updates/book';
import { PageHeader } from '@/components/ScreenKitForms';
import { DataUnavailable } from '@/components/DataUnavailable';
import { Notice } from '@/components/ScreenKit';
import { AppShell } from '@/components/AppShell';
import { LocalTime } from '@/components/LocalTime';
import { SourceLink, safeSourceUrl } from '@/components/SourceLink';
import { SmartMoneyCard } from '@/components/SmartMoneyCard';
import { getDashboardData } from '@/lib/data';
import { fetchLiveSmartMoney } from '@/lib/smart-money-live';

export const metadata = { title: 'Smart Money' };

export default async function SmartMoneyPage() {
  const data = await getDashboardData();
  const read = await fetchLiveSmartMoney();
  const items = read.status === 'extracted' ? read.items : [];
  return (
    <AppShell data={data}>
      <div className="space-y-3 pb-28 xl:pb-6">
        <PageHeader title="Smart Money" sub="Government and big-tech money into small companies" />
        {read.status !== 'unavailable' && (
          <SourceLink name="Finnhub market news" href="https://finnhub.io/docs/api/market-news" readAt={read.readAt} />
        )}
        {read.status === 'extracted' && <SmartMoneyCard items={items} live book={bookFor(data)} />}
        {read.status === 'headlines' && (
          <section className="terminal-panel rounded-panel p-3">
            <h2 className="text-sm font-semibold">Latest source headlines</h2>
            <p className="mt-1 text-xs text-ink-2">The backing-event summary is unavailable.</p>
            {read.headlines.length === 0 && <p className="mt-2 text-xs text-ink-2">No linked headlines in the latest feed.</p>}
            <ul className="mt-2 divide-y divide-line">
              {read.headlines.map(({ headline, source, datetime, url }) => (
                <li className="py-2 text-xs" key={url + headline}>
                  <a className="text-accent underline" href={safeSourceUrl(url) ?? undefined} target="_blank" rel="noopener noreferrer">{headline}</a>
                  <p className="mt-1 text-ink-3">{source || 'Finnhub'} · <LocalTime iso={new Date(datetime * 1000).toISOString()} /></p>
                </li>
              ))}
            </ul>
          </section>
        )}
        {read.status === 'unavailable' && (data.mode === 'solo'
          ? <Notice kind="caution" headline="Solo has no headlines feed" lines={['This copy of Lyra does not read market news, so there is nothing to load or retry.']} />
          : <DataUnavailable what="the latest headlines" />)}
      </div>
    </AppShell>
  );
}
