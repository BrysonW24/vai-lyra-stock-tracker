import { AppShell } from '@/components/AppShell';
import { LocalTime } from '@/components/LocalTime';
import { SourceLink, safeSourceUrl } from '@/components/SourceLink';
import { SmartMoneyCard } from '@/components/SmartMoneyCard';
import { getDashboardData } from '@/lib/data';
import { fetchLiveSmartMoney } from '@/lib/smart-money-live';
import { pageTitleClass } from '@/lib/ui';

export const metadata = { title: 'Government and big-tech backing' };

export default async function SmartMoneyPage() {
  const data = await getDashboardData();
  const read = await fetchLiveSmartMoney();
  const items = read.status === 'extracted' ? read.items : [];
  const gov = items.filter((s) => s.backer === 'government').length;
  const bigTech = items.filter((s) => s.backer === 'big-tech').length;
  const bigAi = items.filter((s) => s.backer === 'big-ai').length;

  return (
    <AppShell data={data}>
      <div className="space-y-3 pb-28 xl:pb-6">
        <section className="terminal-panel glass-hero rounded-panel p-3">
          <h1 className={pageTitleClass}>Government and big-tech backing</h1>
          <p className="mt-1 max-w-2xl text-[11px] leading-relaxed text-ink-2">
            Follow government, big-tech and big-AI money into small caps - a news-driven edge that sits outside the price
            engine.
          </p>
          {read.status === 'extracted' && <div className="mt-2 grid grid-cols-1 gap-1.5 min-[420px]:grid-cols-3">
            {([
              ['Government', gov, 'text-pending'],
              ['Big tech', bigTech, 'text-pending'],
              ['Big AI', bigAi, 'text-positive'],
            ] as const).map(([label, count, tone]) => (
              <div className="rounded-cell border border-line-strong bg-panel p-2" key={label}>
                <p className="text-xs uppercase tracking-[0.04em] text-ink-3">{label}</p>
                <p className={`numeric mt-0.5 truncate font-mono text-sm font-semibold md:text-base ${tone}`}>{count}</p>
              </div>
            ))}
          </div>}
        </section>

        {read.status !== 'unavailable' && (
          <SourceLink name="Finnhub market news" href="https://finnhub.io/docs/api/market-news" readAt={read.readAt} />
        )}
        {read.status === 'extracted' && <SmartMoneyCard items={items} live />}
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
        {read.status === 'unavailable' && <p className="text-sm text-ink-2">Finnhub headlines are unavailable.</p>}
      </div>
    </AppShell>
  );
}
