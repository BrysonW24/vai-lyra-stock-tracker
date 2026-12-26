'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { ArrowUpRight, Landmark } from 'lucide-react';
import { LocalTime } from '@/components/LocalTime';
import { Action, HeadlineFigure, IconTile, ListCard, Notice } from '@/components/ScreenKit';
import { Chips, PageHeader } from '@/components/ScreenKitForms';
import { safeSourceUrl } from '@/components/SourceLink';
import { TickerLogo } from '@/components/TickerLogo';
import { AWARDS_SUB } from '@/components/gov/awards-words';
import { awardDate, firstSentence, nameCase, sentenceCase } from '@/components/simple/award-text';
import type { GovAward } from '@/lib/gov-awards';
import type { GovAwardsProvenance } from '@/lib/ingestion/usaspending';

/** Only an actual USAspending result can name a company beside a dollar amount. */
export function isLiveAward(award: Pick<GovAward, 'id'>): boolean {
  return award.id.startsWith('usa-');
}

export function amountWithCode(award: GovAward): string {
  if (award.amountUsd === null) return 'Not reported';
  if (award.amountUsd != null && award.amountUsd < 0) return `-US$${Math.abs(award.amountUsd).toLocaleString('en-US')}`;
  const amount = award.amount.trim();
  if (amount.startsWith('$')) return `${award.region === 'AU' ? 'A' : 'US'}${amount}`;
  return amount;
}

/** Older six-hour cache entries only carry the compact string. */
function dollars(award: GovAward): number {
  if (award.amountUsd !== undefined) return award.amountUsd ?? -Infinity;
  const match = award.amount.replaceAll(',', '').match(/^(?:US)?\$([\d.]+)([KMB]?)$/i);
  if (!match) return -Infinity;
  const scale: Record<string, number> = { K: 1e3, M: 1e6, B: 1e9 };
  return Number(match[1]) * (scale[match[2].toUpperCase()] ?? 1);
}

function started(award: GovAward) {
  // 1970 is the ingest's missing-date sentinel.
  return award.date === '1970-01-01' ? null : awardDate(award.date);
}

/** Words from the company names Lyra knows for this award, so the agency's capitals never lower them. */
function namesFor(award: GovAward, companies: Record<string, string>): string[] {
  return [award.recipient, ...award.tickers.map((t) => companies[t]).filter(Boolean)];
}

/** The award's own words in sentence case; the company's name where the record gave none. */
function readable(award: GovAward, companies: Record<string, string>): string {
  const name = (award.tickers[0] && companies[award.tickers[0]]) || nameCase(award.recipient);
  return award.summary.trim() ? sentenceCase(award.summary, namesFor(award, companies)) : name;
}

/** The award's own words as a title: its first sentence (explore-awards.html "An award opened"). */
function awardTitle(award: GovAward, companies: Record<string, string>): string {
  return award.summary.trim() ? firstSentence(readable(award, companies)) : readable(award, companies);
}

/** Ticker, company and industry, as the render's row and opened award read: "AMSC · American Superconductor · Power". */
function whoLine(award: GovAward, companies: Record<string, string>, industries: Record<string, string>, theme: string): string {
  const symbol = award.tickers[0];
  const name = (symbol && companies[symbol]) || nameCase(award.recipient);
  return [symbol || award.agency, name, (symbol && industries[symbol]) || theme].filter(Boolean).join(' · ');
}

/** The source line's link, 44px to tap by padding with the margin taken back, so the line does not move. */
const HOW_IT_WORKS = (
  <Link href="/account/how-it-works" className="inline-block -my-[calc((44px-1lh)/2)] py-[calc((44px-1lh)/2)] text-blue-info underline underline-offset-2 hover:text-ink">How it works</Link>
);

function AwardDetail({ award, title, theme, who, described, readAt, close }: { award: GovAward; title: string; theme: string; who: string; described: string; readAt: string; close: () => void }) {
  const url = safeSourceUrl(award.source.url);
  const date = started(award);
  return (
    <div className="grid min-w-0 grid-cols-1 gap-[12px]">
      {/* explore-awards.html "An award opened": its own view under its own title, with the arrow back to the list. */}
      <PageHeader title={title} sub={who} onBack={close} />
      <div className="terminal-panel rounded-card p-[16px]">
        <HeadlineFigure label="Award" value={amountWithCode(award)}
          note={`${award.kind === 'grant' ? 'Grant' : 'Contract'} · ${date ? `Work from ${date}` : 'Start date unavailable'}`} />
      </div>
      <dl className="terminal-panel divide-y divide-line rounded-card px-[16px]">
        {[['From', award.agency], ['Theme', theme], ['Described as', described]].map(([key, value]) => (
          <div key={key} className="grid gap-1 py-[12px]">
            <dt className="text-xs font-semibold text-ink-3">{key}</dt>
            <dd className="break-words text-body text-ink">{value}</dd>
          </div>
        ))}
      </dl>
      {url ? (
        <a href={url} target="_blank" rel="noopener noreferrer" data-source-link="link"
          className="flex min-h-[52px] flex-col items-center justify-center rounded-control bg-[image:var(--lyra-brand-gradient)] p-2 text-center text-body font-semibold text-[color:var(--lyra-on-brand)]">
          <span className="inline-flex items-center gap-1">Open on {award.source.name} <ArrowUpRight aria-hidden size={16} /></span>
          {/* Keep the date in the link name for people navigating by links. The visible source line follows. */}
          {readAt && <span className="sr-only">, read <LocalTime iso={readAt} /></span>}
        </a>
      ) : <p className="text-sub text-ink-3">No source link was recorded.</p>}
      <p className="text-xs leading-relaxed text-ink-3"><span aria-hidden={url && readAt ? true : undefined}>{award.source.name}{readAt && <>, read <LocalTime iso={readAt} /></>}</span> ·{' '}
        {HOW_IT_WORKS}
      </p>
    </div>
  );
}

/** The chips' short names, as explore-awards.html draws them. A theme not listed keeps its own name. */
const CHIP_NAME: Record<string, string> = { 'Defence & Drones': 'Defence', 'Space Economy': 'Space' };

type ReadStatus = 'complete' | 'partial' | 'failed';

/** The opened award, kept on its history entry so the device's own Back returns to the list. */
function awardIn(state: unknown): string | null {
  const id = (state as { lyraAward?: unknown } | null)?.lyraAward;
  return typeof id === 'string' ? id : null;
}

/** A test DOM without scrolling skips it. */
const scrollPage = (top: number) => document.documentElement.scrollTo?.({ top, behavior: 'instant' });

export function GovAwardsView({
  title = 'Government contracts', awards, companies = {}, industries = {}, themes = {}, fetchedAt = '', readStatus, recipientsSucceeded = 0, recipientsQueried = 0, sourceSilent = false, stillReading = false,
}: {
  /** The name the menu opens the page by. The view draws the header, since an opened award takes its place. */
  title?: string;
  awards?: GovAward[];
  companies?: Record<string, string>;
  /** Industry by ticker, from the scan list, for the row's third part. */
  industries?: Record<string, string>;
  themes?: Record<string, string>;
  source?: GovAwardsProvenance;
  fetchedAt?: string;
  liveAwardCount?: number;
  readStatus?: ReadStatus;
  recipientsSucceeded?: number;
  recipientsQueried?: number;
  /** USAspending did not answer the last try, so these are the last good answers. */
  sourceSilent?: boolean;
  /** Companies are still being read behind this page. */
  stillReading?: boolean;
}) {
  const [order, setOrder] = useState<'largest' | 'newest'>('largest');
  const [filter, setFilter] = useState('');
  const [all, setAll] = useState(false);
  const [opened, setOpened] = useState<GovAward | null>(null);
  const view = useRef<HTMLDivElement>(null);
  /** The row an award was opened from and how far the page was scrolled, to put both back. */
  const from = useRef<{ id: string; top: number } | null>(null);
  // The device's own Back and Forward move between the list and the opened award, and a reload keeps
  // the award that was open: the screen always shows what its history entry names.
  useEffect(() => {
    const show = (state: unknown) => {
      const id = awardIn(state);
      const award = id ? (awards ?? []).find((row) => row.id === id && isLiveAward(row)) : undefined;
      setOpened(award ?? null);
    };
    show(window.history.state);
    const moved = (event: PopStateEvent) => show(event.state);
    window.addEventListener('popstate', moved);
    return () => window.removeEventListener('popstate', moved);
  }, [awards]);
  useEffect(() => {
    if (opened) {
      scrollPage(0);
      view.current?.focus({ preventScroll: true });
      return;
    }
    const place = from.current;
    if (!place) return;
    from.current = null;
    scrollPage(place.top);
    [...document.querySelectorAll<HTMLElement>('button[data-award]')].find((row) => row.dataset.award === place.id)?.focus({ preventScroll: true });
  }, [opened]);
  const open = (award: GovAward) => {
    from.current = { id: award.id, top: document.documentElement.scrollTop };
    window.history.pushState({ lyraAward: award.id }, '');
    setOpened(award);
  };
  const close = () => {
    setOpened(null);
    if (awardIn(window.history.state)) window.history.back();
  };
  const live = readStatus === 'failed' ? [] : (awards ?? []).filter(isLiveAward);
  const coverage = `${recipientsSucceeded} of ${recipientsQueried} company searches succeeded`;
  const part = readStatus === 'partial';
  const soFar = `${recipientsSucceeded} of ${recipientsQueried} companies read so far`;
  if (readStatus === 'failed') {
    // explore-awards.html "Could not load": one red notice, Try again, and nothing stale.
    return (
      <div data-testid="awards-empty" className="grid gap-[12px]">
        <PageHeader title={title} sub="Could not load" backHref="/" />
        <Notice kind="trouble" headline="This page did not load." lines={['USAspending did not answer.', 'Nothing is shown rather than something out of date.']} />
        <Action quiet wide onClick={() => window.location.reload()}>Try again</Action>
        <p className="text-xs leading-relaxed text-ink-3">USAspending could not be read{fetchedAt && <>, last tried <LocalTime iso={fetchedAt} /></>} ·{' '}
          {HOW_IT_WORKS}
        </p>
      </div>
    );
  }
  if (!live.length) {
    const outcome = readStatus === 'complete' ? ['The search finished and nothing matched.']
      : !part ? ['No award records are available.']
      : stillReading ? [`${soFar}.`, 'None of those has a matching award.'] : [`${coverage}, with no matches in those results.`, 'The rest did not answer.'];
    // A part of the answer never says there are none.
    const headline = !part ? 'No live awards yet' : stillReading ? 'Still reading USAspending' : 'Not every company could be read';
    return (
      <div data-testid="awards-empty" className="grid gap-[12px]">
        <PageHeader title={title} sub={AWARDS_SUB} backHref="/" />
        <Notice headline={headline} lines={outcome} />
        <p className="text-sub text-ink-2">US contracts come from USAspending.gov.<br />AusTender and GrantConnect are not connected yet.</p>
        {fetchedAt && <p className="text-xs text-ink-3">{readStatus === 'complete' ? 'Last checked' : 'Last attempted'} <LocalTime iso={fetchedAt} /></p>}
        {readStatus !== 'complete' && <Action quiet wide onClick={() => window.location.reload()}>Try again</Action>}
      </div>
    );
  }
  const groups = [...new Set(live.map((award) => award.theme))];
  const ordered = live.filter((award) => !filter || award.theme === filter).sort((a, b) =>
    (order === 'largest' ? dollars(b) - dollars(a) : 0) || b.date.localeCompare(a.date));
  const first = 4;
  if (opened) {
    const theme = themes[opened.theme] ?? opened.theme;
    const name = awardTitle(opened, companies);
    return (
      <div ref={view} tabIndex={-1} role="group" aria-label={name} className="outline-none">
        <AwardDetail award={opened} title={name} theme={theme} who={whoLine(opened, companies, industries, theme)}
          described={sentenceCase(opened.summary, namesFor(opened, companies))} readAt={opened.readAt ?? fetchedAt} close={close} />
      </div>
    );
  }
  return (
    <section className="grid min-w-0 grid-cols-1 gap-[12px]">
      <PageHeader title={title} sub={AWARDS_SUB} backHref="/" />
      <div className="terminal-panel rounded-card p-[16px]">
        <HeadlineFigure label="Awards on record" value={String(live.length)} note="United States, active in the last two years" />
      </div>
      {sourceSilent && (
        <p role="status" className="rounded-card bg-accent-tint px-[16px] py-[12px] text-sub text-ink">
          USAspending did not answer just now.<br />
          These awards were read <LocalTime iso={fetchedAt} />.
        </p>
      )}
      {part && <p role="status" className="rounded-card bg-accent-tint px-[16px] py-[12px] text-sub text-ink">{stillReading ? `${soFar}, so more awards may follow.` : `${coverage}, so some awards may be missing.`}</p>}
      <div className="no-scrollbar flex min-w-0 items-center gap-[6px] overflow-x-auto pb-1 [&>div]:shrink-0 [&>div]:flex-nowrap">
        <Chips<'largest' | 'newest'> label="Order awards" options={[{ value: 'largest', label: 'Largest' }, { value: 'newest', label: 'Newest' }]}
          value={order} onChange={(next) => { setOrder(next); setAll(false); }} />
        {groups.map((group) => (
          <button type="button" key={group} aria-pressed={filter === group}
            onClick={() => { setFilter(filter === group ? '' : group); setAll(false); }}
            className={`min-h-11 shrink-0 rounded-full border px-[12px] text-sub ${filter === group ? 'border-transparent bg-blue-tint font-semibold text-blue-info' : 'border-line-strong bg-panel text-ink-2'}`}>
            {CHIP_NAME[themes[group] ?? ''] ?? themes[group] ?? nameCase(group.replaceAll('-', ' '))}
          </button>
        ))}
      </div>
      <ListCard label="US government awards">
        {ordered.slice(0, all ? undefined : first).map((award) => {
          const symbol = award.tickers[0];
          const name = (symbol && companies[symbol]) || nameCase(award.recipient);
          const theme = themes[award.theme] ?? award.theme;
          return (
            <li key={award.id} className="border-b border-line last:border-0">
              <button type="button" data-award={award.id} onClick={() => open(award)}
                className="flex min-h-11 w-full items-center gap-[10px] py-[12px] text-left hover:bg-well">
                {symbol ? <TickerLogo symbol={symbol} companyName={name} size={36} drawn /> : <IconTile icon={Landmark} group="discover" row />}
                <span className="min-w-0 flex-1 break-words">
                  <span className="line-clamp-2 text-body font-semibold leading-tight text-ink">{readable(award, companies)}</span>
                  <span className="mt-1 block text-xs text-ink-3">
                    {whoLine(award, companies, industries, theme)}
                  </span>
                </span>
                <span className="max-w-[36%] break-words text-right">
                  <span className="block font-mono text-body font-semibold text-ink">{amountWithCode(award)}</span>
                  <span className="block text-xs text-ink-3">{started(award) ? `Work from ${started(award)}` : 'Start date unavailable'}</span>
                </span>
              </button>
            </li>
          );
        })}
      </ListCard>
      {ordered.length > first && <Action quiet wide onClick={() => setAll(!all)}>{all ? 'Show fewer' : `Show all ${ordered.length}`}</Action>}
      {/* The kit's source line: its link reaches 44px by padding, with the margin taken back so the line does not move. */}
      <p className="text-xs leading-relaxed text-ink-3">Awards: USAspending{fetchedAt && <>, read <LocalTime iso={fetchedAt} /></>} ·{' '}
        {HOW_IT_WORKS}
      </p>
    </section>
  );
}
