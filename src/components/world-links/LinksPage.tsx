'use client';

import { useState } from 'react';
import { Hourglass } from 'lucide-react';
import { Action, EmptyState, HeadlineRow, ListCard, Notice } from '@/components/ScreenKit';
import { Chips, PageHeader, Segmented } from '@/components/ScreenKitForms';
import { MapKey, Star, WholeMap } from '@/components/world-links/LinksMap';
import type { Links, MapLink } from '@/lib/world-links/links';
import { ENOUGH, TABS, monthLabel, type Tab } from '@/lib/world-links/words';
import { dayLabel } from '@/lib/local-day';
import { listed } from '@/lib/world-today/words';

/** The charts most others hang off, one press away on a phone. Any other opens from a line. */
const HUBS = ['CM01', 'FX01', 'BD04', 'EQ02', 'CM05'];

/** "Bitcoin and Nasdaq moved apart", and the pairs that reached the line at times but did not hold. */
function Notices({ links, map, tab, of }: { links: MapLink[]; map: Links; tab: Exclude<Tab, 'long'>; of: string | null }) {
  const name = (id: string) => map.charts[id]!.short;
  const own = links.filter(({ a, b }) => of === null || a === of || b === of);
  const unsteady = of === null ? [] : own.flatMap(({ a, b, views }) => { const shown = views[tab]; return shown.state === 'none' && shown.unsteady ? [name(a === of ? b : a)] : []; });
  return (
    <>
      {own.flatMap(({ id, a, b, apart }) => (apart ? [
        <Notice key={id} kind="caution" headline={`${name(a)} and ${name(b)} moved apart`} lines={[`They usually lean ${apart.same ? 'the same way' : 'opposite ways'}.`, `20 days: ${name(a)} ${apart.a}, ${name(b)} ${apart.b}.`]} />,
      ] : []))}
      {of !== null && unsteady.length ? <Notice headline={`${name(of)} and ${listed(unsteady)}: no link`} lines={['There was a link at times, and it did not hold.']} /> : null}
    </>
  );
}

/**
 * "How they connect", as daily-charts/index.html draws it (parts 8a to 8h): one chart and its links on a phone, the
 * whole map on a laptop. A line is drawn only where the job's verdict is "linked".
 */
export function LinksPage({ map, start }: { map: Links; /** The chart a link in asked for. */ start?: string }) {
  const [tab, setTab] = useState<Tab>('week');
  const [of, setOf] = useState<string | null>(start && map.charts[start] ? start : null);
  const hubs = HUBS.filter((id) => map.charts[id]);
  const centre = of ?? hubs[0] ?? Object.keys(map.charts)[0]!;
  const to = `to ${dayLabel(map.through)}`;
  const sub = tab === 'long' ? `18 months ahead, on ten years ${to}` : tab === 'month' ? `Since ${monthLabel(map.since)}, ${to}` : `Past year, ${to}`;
  const chips = (hubs.includes(centre) ? hubs : [centre, ...hubs]).map((id) => ({ value: id, label: map.charts[id]!.short }));
  return (
    <>
      <PageHeader title="How they connect" sub={sub} backHref="/world" />
      <div className="xl:max-w-[420px]">
        <Segmented label="How long a move" value={tab} onChange={setTab} options={TABS} />
      </div>
      {tab === 'long' ? (
        <section className="terminal-panel rounded-card">
          <EmptyState
            icon={Hourglass}
            group="research"
            line="Too few to say"
            second={`Ten years holds only ${map.long} separate stretches of 18 months, and Lyra needs ${ENOUGH}.`}
            action={<Action quiet onClick={() => setTab('month')}>See month instead</Action>}
          />
        </section>
      ) : (
        <>
          <div className="xl:hidden">
            <Chips oneRow label="Chart in the middle" value={centre} onChange={setOf} options={chips} />
          </div>
          <section aria-label="Map" className="terminal-panel rounded-card">
            <div className="p-[16px] xl:hidden">
              <Star of={centre} links={map.links} names={map.charts} view={tab} onPick={setOf} />
            </div>
            <div className="hidden p-[16px] xl:block">
              <WholeMap of={of} links={map.links} names={map.charts} view={tab} onPick={setOf} />
            </div>
            <MapKey apart={map.links.some(({ apart }) => apart !== null)} />
          </section>
          <div className="grid gap-[12px] xl:hidden">
            <Notices links={map.links} map={map} tab={tab} of={centre} />
          </div>
          <div className="hidden gap-[12px] xl:grid">
            <Notices links={map.links} map={map} tab={tab} of={of} />
          </div>
        </>
      )}
      <ListCard label="More">
        <HeadlineRow href="/world/then" title="If this, then what" meta="What tended to follow" />
      </ListCard>
    </>
  );
}
