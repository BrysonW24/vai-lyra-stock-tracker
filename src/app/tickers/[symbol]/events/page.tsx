import { AppShell } from '@/components/AppShell';
import { PageHeader } from '@/components/ScreenKitForms';
import { EventsOnPage } from '@/components/tickers/EventsOnPage';
import { readEvents } from '@/components/tickers/read-events';
import { getDashboardData } from '@/lib/data';

interface EventsPageProps {
  params: Promise<{ symbol: string }>;
}

const nameOf = async ({ params }: EventsPageProps) => decodeURIComponent((await params).symbol).toUpperCase();

export async function generateMetadata(props: EventsPageProps) {
  return { title: `All events for ${await nameOf(props)}` };
}

/** Every dated thing Lyra has stored about one company, opened from "Everything older" on its page. */
export default async function TickerEventsPage(props: EventsPageProps) {
  const symbol = await nameOf(props);
  const [data, events] = await Promise.all([getDashboardData(), readEvents(symbol)]);
  const company = [...data.signals, ...data.tickers].find((row) => row.symbol.toUpperCase() === symbol)?.companyName;
  return (
    <AppShell data={data}>
      <div className="mx-auto grid max-w-2xl gap-[12px] px-3 pb-28 pt-2" data-testid="events-screen">
        {/* Back is not loaded ahead of a tap: the name may be the reader's own. */}
        <PageHeader title={`All events for ${symbol}`} sub={company} backHref={`/tickers/${encodeURIComponent(symbol)}`} backPrefetch={false} />
        <EventsOnPage symbol={symbol} events={events} />
      </div>
    </AppShell>
  );
}
