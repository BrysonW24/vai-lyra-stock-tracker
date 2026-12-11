import { SourceLink } from '@/components/SourceLink';
import { Award, FileText, Landmark, type LucideIcon } from 'lucide-react';
import { TickerLogo } from '@/components/TickerLogo';
import { SourceFavicon } from '@/components/SourceFavicon';
import type { GovAward } from '@/lib/gov-awards';
import type { GovAwardsProvenance } from '@/lib/ingestion/usaspending';
import { relativeTime } from '@/lib/format';

/** A live USAspending row carries the `usa-` id the ingest gives it; every other row is a curated example. */
export function isLiveAward(award: Pick<GovAward, 'id'>): boolean {
  return award.id.startsWith('usa-');
}

const KIND_ICON: Record<GovAward['kind'], LucideIcon> = { contract: FileText, grant: Award };

/**
 * Audit V4-065: every amount names its currency. Australian amounts already read "A$"; a US amount
 * written "$3.1B" becomes "US$3.1B" so it is never read as Australian dollars beside them.
 */
export function amountWithCode(award: GovAward): string {
  const a = award.amount.trim();
  if (a.startsWith('$')) return `${award.region === 'AU' ? 'A' : 'US'}${a}`;
  return a;
}

function AwardCard({ award, readAt = null }: { award: GovAward; readAt?: string | null }) {
  const Icon = KIND_ICON[award.kind];
  return (
    <div className="rounded-cell border border-line bg-panel p-2.5">
      <div className="flex items-start gap-2">
        <span className="mt-0.5 grid h-6 w-6 shrink-0 place-items-center rounded-cell border border-line-strong bg-chrome text-blue-info">
          <Icon size={12} />
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[12px] font-semibold leading-snug text-ink">{award.agency}</span>
            <span className="rounded border border-line-strong bg-chrome px-1 py-0.5 font-mono text-[8px] uppercase tracking-[0.1em] text-ink-2">{award.kind}</span>
            <span className="font-mono text-[9px] text-ink-dim">{award.date}</span>
            {!isLiveAward(award) && (
              <span data-example-mark className="rounded border border-accent-border/60 bg-accent-tint px-1.5 py-0.5 font-mono text-[9px] font-medium uppercase tracking-[0.1em] text-accent">
                Example, made-up figures
              </span>
            )}
          </div>
          <p className="mt-0.5 text-[11px] leading-snug text-ink-2">{award.summary}</p>
        </div>
        <span className="shrink-0 font-mono text-sm font-semibold text-positive">{amountWithCode(award)}</span>
      </div>

      <p className="mt-1.5 text-[10px] leading-snug text-ink-2">
        <span className="font-semibold text-positive">Why: </span>{award.why}
      </p>

      <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
        <span className="rounded border border-line-strong bg-panel px-1.5 py-0.5 font-mono text-[9px] text-ink-2">{award.theme}</span>
        {award.tickers.map((t) => (
          <span key={t} className="inline-flex items-center gap-1 rounded border border-line-strong bg-panel px-1.5 py-0.5 font-mono text-[10px] text-ink-title">
            <TickerLogo symbol={t} size={12} /> {t}
          </span>
        ))}
        {isLiveAward(award) ? (
          // A live award is the record as read: its own source link and the time it was read (row 579).
          <SourceLink name={award.source.name} href={award.source.url} readAt={readAt} className="ml-auto" />
        ) : (
          <a
            href={award.source.url}
            target="_blank"
            rel="noreferrer"
            className="ml-auto inline-flex items-center gap-1 font-mono text-[9px] text-ink-3 transition hover:text-ink-title"
          >
            <SourceFavicon domain={award.source.domain} sourceName={award.source.name} /> {award.source.name}
          </a>
        )}
      </div>
    </div>
  );
}

function RegionSection({ title, flag, awards, readAt = null }: { title: string; flag: string; awards: GovAward[]; readAt?: string | null }) {
  return (
    <div>
      <p className="mb-1.5 flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.14em] text-ink-3">
        <span aria-hidden>{flag}</span> {title} <span className="font-mono text-ink-dim">· {awards.length}</span>
      </p>
      <div className="grid gap-2 lg:grid-cols-2">
        {awards.map((a) => (
          <AwardCard key={a.id} award={a} readAt={readAt} />
        ))}
      </div>
    </div>
  );
}

/** Provenance line under the live list. */
type ReadStatus = 'complete' | 'partial' | 'failed';

function ProvenanceBadge({ fetchedAt, liveAwardCount, readStatus, recipientsSucceeded, recipientsQueried }: {
  fetchedAt: string;
  liveAwardCount: number;
  readStatus?: ReadStatus;
  recipientsSucceeded: number;
  recipientsQueried: number;
}) {
  return (
    <p className="flex flex-wrap items-center gap-1.5 border-t border-line pt-1.5 font-mono text-[10px] leading-snug text-ink-3">
      <span className="inline-flex items-center gap-1 rounded border border-positive/40 bg-positive-tint px-1.5 py-0.5 text-positive">
        <span className="inline-flex h-1.5 w-1.5 rounded-full bg-positive" />
        Live · USAspending
      </span>
      {/* The age is worked out on the server and again in the browser, so the two can differ. */}
      <span suppressHydrationWarning>{liveAwardCount} live federal award{liveAwardCount === 1 ? '' : 's'} · synced {relativeTime(fetchedAt)}.</span>
      {readStatus === 'partial' && <span>{recipientsSucceeded} of {recipientsQueried} company searches succeeded; some awards may be missing.</span>}
      <span className="text-ink-dim">Research context, never advice.</span>
    </p>
  );
}

/** Audit V4-059: with no live awards the page says what will appear and where from, and shows no made-up rows. */
function NoLiveAwards({ fetchedAt, readStatus, recipientsSucceeded, recipientsQueried }: {
  fetchedAt: string;
  readStatus?: ReadStatus;
  recipientsSucceeded: number;
  recipientsQueried: number;
}) {
  return (
    <div data-testid="awards-empty" className="space-y-1.5 rounded-cell border border-line bg-panel p-3 text-xs leading-relaxed text-ink-3">
      <p className="font-semibold text-ink">{readStatus === 'failed' ? 'Awards could not be checked' : 'No live awards yet'}</p>
      <p>
        This page will list federal contract awards to companies on Lyra&apos;s watchlist, pulled from USAspending.gov, the
        US government&apos;s public spending record. Each row links to the award&apos;s own record there.
      </p>
      <p>Australian awards from AusTender and GrantConnect are not connected yet.</p>
      {fetchedAt && (
        <p suppressHydrationWarning className="font-mono text-[10px] text-ink-dim">
          {readStatus === 'complete' && <>Last checked {relativeTime(fetchedAt)}: nothing matched.</>}
          {readStatus === 'failed' && <>Last attempted {relativeTime(fetchedAt)}: USAspending could not be read. No award records are available.</>}
          {readStatus === 'partial' && <>Last attempted {relativeTime(fetchedAt)}: {recipientsSucceeded} of {recipientsQueried} company searches succeeded, with no matches in those results. Some searches failed.</>}
          {!readStatus && <>Last attempted {relativeTime(fetchedAt)}. No award records are available.</>}
        </p>
      )}
    </div>
  );
}

/**
 * Government awards - official contracts + grants tied to tickers and themes, Australian
 * sources first-class (AusTender / GrantConnect / ARENA / data.gov.au) alongside US
 * (USAspending / SAM.gov / Grants.gov). Official spend that can move the outlook before
 * consensus adjusts. Only live USAspending rows are shown; with none, an honest empty state
 * (audit V4-059). Research only.
 */
export function GovAwardsView({
  awards,
  fetchedAt = '',
  liveAwardCount = 0,
  readStatus,
  recipientsSucceeded = 0,
  recipientsQueried = 0,
}: {
  awards?: GovAward[];
  /** Kept for callers; only live rows are shown whatever it says. */
  source?: GovAwardsProvenance;
  fetchedAt?: string;
  liveAwardCount?: number;
  readStatus?: ReadStatus;
  recipientsSucceeded?: number;
  recipientsQueried?: number;
}) {
  // Only live USAspending rows are shown. The curated examples named real companies with made-up figures (V4-059).
  const live = (awards ?? []).filter(isLiveAward).sort((a, b) => b.date.localeCompare(a.date));

  return (
    <section className="terminal-panel space-y-3 rounded-panel p-3">
      <div className="flex items-center gap-2">
        <span className="grid h-7 w-7 shrink-0 place-items-center rounded-cell border border-line-strong bg-panel text-accent">
          <Landmark size={14} />
        </span>
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-ink-3">Government awards</p>
          <p className="mt-0.5 text-[11px] leading-snug text-ink-2">
            Official contracts + grants that move the outlook before consensus - tied to themes + tickers.
          </p>
        </div>
      </div>

      {live.length > 0 && <RegionSection title="Live: United States, from USAspending" flag="🇺🇸" awards={live} readAt={fetchedAt || null} />}

      {live.length > 0 ? (
        <ProvenanceBadge fetchedAt={fetchedAt} liveAwardCount={liveAwardCount || live.length} readStatus={readStatus} recipientsSucceeded={recipientsSucceeded} recipientsQueried={recipientsQueried} />
      ) : (
        <NoLiveAwards fetchedAt={fetchedAt} readStatus={readStatus} recipientsSucceeded={recipientsSucceeded} recipientsQueried={recipientsQueried} />
      )}
    </section>
  );
}
