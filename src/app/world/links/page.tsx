import { AppShell } from '@/components/AppShell';
import { Notice, SourceLine } from '@/components/ScreenKit';
import { PageHeader } from '@/components/ScreenKitForms';
import { LinksPage } from '@/components/world-links/LinksPage';
import { NotReady } from '@/components/world-links/NotReady';
import { getDashboardData } from '@/lib/data';
import { dayLabel, localDayIso } from '@/lib/local-day';
import { LINK_IDS, linksOf } from '@/lib/world-links/links';
import { isQuiet, readLinks } from '@/lib/world-links/read';
import { NOT_CAUSE } from '@/lib/world-links/words';

const TITLE = 'How they connect';
export const metadata = { title: TITLE, description: 'Which markets have moved together, and which have moved opposite ways.' };

export const dynamic = 'force-dynamic';

type Props = { searchParams: Promise<{ of?: string | string[] }> };

export default async function WorldLinksPage({ searchParams }: Props) {
  const [data, read, { of }] = await Promise.all([getDashboardData(), readLinks(LINK_IDS), searchParams]);
  const map = read.status === 'ok' ? linksOf(read.rows) : null;
  return (
    <AppShell data={data}>
      <div className="mx-auto max-w-3xl space-y-[12px] pb-28 xl:max-w-[1160px] xl:pb-6">
        {read.status === 'ok' && map ? (
          <>
            <LinksPage map={map} start={typeof of === 'string' ? of : undefined} />
            {isQuiet(read.day, localDayIso(new Date())) ? <Notice kind="caution" headline="Waiting on newer sums" lines={[`The last ones are from ${dayLabel(read.day)}.`]} /> : null}
          </>
        ) : (
          <>
            <PageHeader title={TITLE} sub={read.status === 'failed' ? 'Could not load' : undefined} backHref="/world" />
            <NotReady status={read.status === 'ok' ? 'empty' : read.status} />
          </>
        )}
        <SourceLine source={map ? `${map.publishers} · ${NOT_CAUSE}` : undefined} />
      </div>
    </AppShell>
  );
}
