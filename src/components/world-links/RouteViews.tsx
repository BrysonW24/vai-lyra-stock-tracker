'use client';

import { useState } from 'react';
import Link from 'next/link';
import { BarChart3, ChevronRight, CircleDollarSign, Droplet, Landmark, Percent, type LucideIcon } from 'lucide-react';
import { HeadlineRow, ICON, IconTile, ListCard, Notice, type TileGroup } from '@/components/ScreenKit';
import { PageHeader, Segmented } from '@/components/ScreenKitForms';
import type { Counted, Kind, Route, Step } from '@/lib/world-links/routes';
import { ENOUGH, NOT_READ, TABS, monthLabel, type Tab } from '@/lib/world-links/words';

const KIND: Record<Kind, { icon: LucideIcon; group: TileGroup; label: string }> = {
  commodity: { icon: Droplet, group: 'practice', label: 'Commodity' },
  currency: { icon: CircleDollarSign, group: 'learn', label: 'Currency' },
  shares: { icon: BarChart3, group: 'research', label: 'Shares' },
  rates: { icon: Percent, group: 'desk', label: 'Rates and prices' },
  bank: { icon: Landmark, group: 'discover', label: 'Central bank' },
};

const KindTile = ({ kind, small = false }: { kind: Kind; small?: boolean }) => <IconTile icon={KIND[kind].icon} group={KIND[kind].group} small={small} row={!small} />;

const Tabs = ({ tab, onChange }: { tab: Tab; onChange: (tab: Tab) => void }) => (
  <div className="xl:max-w-[420px]">
    <Segmented label="How far ahead" value={tab} onChange={onChange} options={TABS} />
  </div>
);

const timesWords = (n: number | null) => (n === null ? 'Not read' : n >= ENOUGH ? `${n} times` : `${n}: too few`);

/** The routes, as daily-charts/index.html draws them (9a, 9d): each named, with its steps as tiles and how many past cases stand behind it. */
export function RoutesList({ routes }: { routes: Route[] }) {
  const [tab, setTab] = useState<Tab>('week');
  const kinds = (Object.keys(KIND) as Kind[]).filter((kind) => routes.some((route) => route.kind === kind || route.steps.some((step) => step.kind === kind)));
  return (
    <>
      <PageHeader title="If this, then what" sub={tab === 'long' ? '18 months ahead' : 'What tended to follow'} backHref="/world/links" />
      <Tabs tab={tab} onChange={setTab} />
      <ul aria-label="What each picture means" className="flex flex-wrap gap-x-[16px] gap-y-[8px]">
        {kinds.map((kind) => (
          <li key={kind} className="flex items-center gap-[8px] text-small text-ink-2">
            <KindTile kind={kind} small />
            {KIND[kind].label}
          </li>
        ))}
      </ul>
      <ul aria-label="Routes" className="terminal-panel divide-y divide-line rounded-card px-[16px]">
        {routes.map((route) => (
          <li key={route.id}>
            <Link href={`/world/then/${route.id}?ahead=${tab}`} prefetch={false} className="flex min-h-[72px] items-center gap-[12px] py-[10px] xl:min-h-[60px]">
              <span className="grid min-w-0 flex-1 grid-cols-[minmax(0,1fr)_auto] items-center gap-x-[12px] gap-y-[6px] xl:grid-cols-[200px_minmax(0,1fr)_auto]">
                <b className="text-body font-semibold text-ink">{route.name}</b>
                <span className="text-small text-ink-3 xl:order-last">{timesWords(tab === 'long' ? (route.long.unread ? null : route.long.cases.length) : route.cases[tab])}</span>
                <span className="col-span-2 flex flex-wrap items-center gap-[2px] min-[360px]:gap-[4px] xl:col-span-1">
                  <KindTile kind={route.kind} small />
                  <ChevronRight aria-hidden size={ICON.small} strokeWidth={ICON.stroke} className="text-ink-3" />
                  {route.steps.map((step) => <KindTile key={step.chart} kind={step.kind} small />)}
                  <span className="sr-only">{`then ${route.steps.map(({ name }) => name).join(', ')}`}</span>
                </span>
              </span>
              <ChevronRight aria-hidden size={ICON.small} strokeWidth={ICON.stroke} className="shrink-0 text-ink-3" />
            </Link>
          </li>
        ))}
      </ul>
    </>
  );
}

const WENT = { up: 'Rose', down: 'Fell' } as const;

/** One step's count. The bar and the usual mark are drawn only with enough cases behind them. */
function Count({ step, count }: { step: Step; count: Counted }) {
  if (count.verdict === 'unread') return <span className="block text-small text-ink-3">{NOT_READ}</span>;
  const line = `${WENT[step.way]} ${count.right} of ${count.n} · ${count.span}`;
  if (count.verdict === 'too_few') {
    return (
      <>
        <span className="block text-small text-ink-3">{line}</span>
        <b className="block text-small font-semibold text-ink-2">Too few to say</b>
      </>
    );
  }
  const rate = Math.round((100 * count.right) / count.n);
  return (
    <>
      <span role="img" aria-label={`${rate}% of the time, against a usual ${count.usual}%`} className="relative my-[8px] block h-[6px] max-w-[320px] rounded-full bg-well">
        <span className={`absolute inset-y-0 left-0 rounded-full ${count.verdict === 'no_better' ? 'bg-line-strong' : 'bg-blue-info'}`} style={{ width: `${rate}%` }} />
        <span className="absolute bottom-[-3px] top-[-3px] w-[2px] bg-ink" style={{ left: `${count.usual}%` }} />
      </span>
      <span className="block text-small text-ink-3">{line}</span>
      {count.verdict === 'more' ? null : <span className="block text-small text-ink-3">{count.verdict === 'less' ? 'Less often than usual' : 'No better than usual'}</span>}
    </>
  );
}

const stepTitle = (step: Step, { verdict }: Counted) => (verdict === 'more' ? `${step.name} tended to ${step.way === 'up' ? 'rise' : 'fall'}` : step.name);

const signed = (value: number) => `${Math.round(value) > 0 ? '+' : ''}${Math.round(value) || 0}%`;
const dot = (value: number) => (value > 0 ? 'bg-positive' : value < 0 ? 'bg-negative' : 'bg-ink-3');

/** Each past case on its own bar: how far it went each way, and where it ended. No average, whatever the count. */
function Cases({ name, cases }: Pick<Route['long'], 'name' | 'cases'>) {
  const low = Math.min(0, ...cases.map((one) => one.low));
  const high = Math.max(0, ...cases.map((one) => one.high));
  const at = (value: number) => (100 * (value - low)) / (high - low || 1);
  return (
    <section aria-label={`${name}, each past case`} className="terminal-panel rounded-card px-[16px] pb-[12px] xl:max-w-[640px]">
      <h2 className="pb-[4px] pt-[12px] text-body font-[650] text-ink">{`${name}, each past case`}</h2>
      <ul>
        {cases.map((one) => (
          <li key={one.from} aria-label={`From ${monthLabel(one.from)}: ended ${signed(one.end)}, between ${signed(one.low)} and ${signed(one.high)}`} className="flex h-[34px] items-center gap-[12px]">
            <span aria-hidden className="w-[60px] shrink-0 text-small text-ink-3">{monthLabel(one.from)}</span>
            <span aria-hidden className="relative h-full min-w-0 flex-1">
              <span className="absolute inset-y-0 w-px bg-line-strong" style={{ left: `${at(0)}%` }} />
              <span className="absolute top-[14px] h-[6px] rounded-full bg-line-strong" style={{ left: `${at(one.low)}%`, width: `${at(one.high) - at(one.low)}%` }} />
              <span className={`absolute top-[11px] h-[12px] w-[12px] -translate-x-1/2 rounded-full ${dot(Math.round(one.end))}`} style={{ left: `${at(one.end)}%` }} />
            </span>
            <span aria-hidden className="w-[40px] shrink-0 text-right text-small tabular-nums text-ink">{signed(one.end)}</span>
          </li>
        ))}
      </ul>
      <p className="pt-[6px] text-small text-ink-3">
        <span className="block">Grey: how far it went each way</span>
        <span className="block">Dot: where it ended</span>
      </p>
    </section>
  );
}

/** One route opened, as drawn in 9b, 9c and 9e: its steps down a phone and across a laptop. */
export function RoutePage({ route, start }: { route: Route; start: Tab }) {
  const [tab, setTab] = useState<Tab>(start);
  const { long } = route;
  const marked = tab !== 'long' && route.steps.some(({ ahead }) => !['too_few', 'unread'].includes(ahead[tab].verdict));
  return (
    <>
      <PageHeader title={route.title} sub={tab === 'long' ? '18 months ahead' : 'What tended to follow'} backHref="/world/then" />
      <Tabs tab={tab} onChange={setTab} />
      {tab === 'long' ? (
        <>
          {long.cases.length ? <Cases name={long.name} cases={long.cases} /> : null}
          <Notice
            headline={long.unread ? NOT_READ : long.cases.length ? `${long.cases.length} ${long.cases.length === 1 ? 'case' : 'cases'}: too few to say` : 'No finished case yet'}
            lines={long.unread ? [`${long.unread} did not arrive in the last run.`] : long.cases.length ? ['So each one is drawn, with no average.'] : ['Each one needs 18 months to play out.']}
          />
        </>
      ) : (
        <section aria-label="What tended to follow" className="terminal-panel rounded-card px-[16px] pt-[16px]">
          <ol className="xl:grid xl:auto-cols-fr xl:grid-flow-col xl:gap-[12px]">
            {[null, ...route.steps].map((step, i, all) => (
              <li key={step?.chart ?? 'trigger'} className="grid grid-cols-[36px_minmax(0,1fr)] gap-x-[12px] xl:grid-cols-1 xl:content-start xl:gap-y-[8px]">
                <span aria-hidden className="flex flex-col items-center xl:flex-row">
                  <KindTile kind={step?.kind ?? route.kind} />
                  {i < all.length - 1 ? <span className="min-h-[12px] w-[2px] flex-1 bg-line-strong xl:ml-[12px] xl:h-[2px] xl:min-h-0 xl:w-auto" /> : null}
                </span>
                <div className="pb-[16px] pt-[6px] xl:pt-0">
                  <b className="block text-body font-semibold leading-[1.3] text-ink">{step ? stepTitle(step, step.ahead[tab]) : route.trigger}</b>
                  {step ? <Count step={step} count={step.ahead[tab]} /> : <span className="block text-small text-ink-3">{route.times}</span>}
                </div>
              </li>
            ))}
          </ol>
          <p className="pb-[12px] text-small text-ink-3">{marked ? 'Upright mark: the usual share. ' : ''}Every step is counted from the first move.</p>
        </section>
      )}
      <ListCard label="More">
        <HeadlineRow href={`/world/links?of=${route.chart}`} title={`How ${/^[A-Z]{2}/.test(route.chartName) ? route.chartName : route.chartName.charAt(0).toLowerCase() + route.chartName.slice(1)} connects`} />
      </ListCard>
    </>
  );
}
