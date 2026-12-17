'use client';

import { SourceLink } from '@/components/SourceLink';
import { useEffect, useMemo, useState } from 'react';
import { ChevronDown, ChevronUp, ExternalLink, Loader2, Radar } from 'lucide-react';
import { ICON, kitLabelClass, Notice, Tag } from '@/components/ScreenKit';
import { agoWords, CommunityCard, LINK_BUTTON, PlainTag } from '@/components/community/CommunityKit';
import themesJson from '@/lib/generated/themes.json';

/**
 * "What the scout saw" - the stream behind the ideas board.
 *
 * The promotion bar (>=3 items from >=2 independent sources) is deliberately hard, so the
 * board can be empty for days while signal accumulates. This panel makes the accumulation
 * visible: last night's read counts per theme, the drumbeats still building toward
 * promotion, and the freshest items - all deterministic data the worker recorded, no AI.
 */

interface Drumbeat {
  entity: string;
  items: number;
  sources: number;
  needItems: number;
  needSources: number;
  latest: { title: string; url: string | null };
}

interface RunSummary {
  runAt: string;
  itemsFetched: number;
  itemsUnmapped: number;
  ideasFiled: number;
  sourcesActive: number;
  sourcesGated: number;
  windowSaturated: boolean;
  themeCounts: Record<string, number>;
  drumbeats: Drumbeat[];
}

interface FeedItem {
  id: string;
  title: string;
  url: string | null;
  sourceName: string;
  publishedAt: string | null;
  themes: string[];
  unmapped: boolean;
}

interface SourceScore {
  sourceName: string;
  accepted: number;
  declined: number;
}

interface FeedResponse {
  ok: boolean;
  demo?: boolean;
  pendingMigration?: boolean;
  run?: RunSummary | null;
  items?: FeedItem[];
  themeTotals?: Record<string, number>;
  sourceScores?: SourceScore[];
  stoplistCount?: number;
  error?: string;
}

const THEME_META: Record<string, { name: string; emoji: string }> = Object.fromEntries(
  (themesJson as { slug: string; name: string; emoji: string }[]).map((t) => [t.slug, { name: t.name, emoji: t.emoji }]),
);

/** Long enough that a weekend gap never counts as stopped. */
const STALE_RUN_DAYS = 4;

function daysAgo(iso: string): number {
  const ms = Date.now() - new Date(iso).getTime();
  return Number.isFinite(ms) ? Math.floor(ms / 86_400_000) : 0;
}

const VISIBLE_ITEMS = 6;

export function ScoutFeed() {
  const [run, setRun] = useState<RunSummary | null>(null);
  const [items, setItems] = useState<FeedItem[]>([]);
  const [themeTotals, setThemeTotals] = useState<Record<string, number>>({});
  const [sourceScores, setSourceScores] = useState<SourceScore[]>([]);
  const [stoplistCount, setStoplistCount] = useState(0);
  const [demo, setDemo] = useState(false);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [showAll, setShowAll] = useState(false);

  useEffect(() => {
    let cancelled = false;
    fetch('/api/scout/feed', { cache: 'no-store' })
      .then((res) => res.json())
      .then((data: FeedResponse) => {
        if (cancelled) return;
        setRun(data.run ?? null);
        setItems(data.items ?? []);
        setThemeTotals(data.themeTotals ?? {});
        setSourceScores(data.sourceScores ?? []);
        setStoplistCount(data.stoplistCount ?? 0);
        setDemo(Boolean(data.demo));
        setFailed(!data.ok);
      })
      .catch(() => {
        if (!cancelled) setFailed(true);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // The measurement chips: trailing-window attach totals when the ledger has history
  // (that IS the "did this theme attract news?" number), else tonight's counts.
  const totalsMode = Object.keys(themeTotals).length > 0;
  const themeChips = useMemo(() => {
    const counts = totalsMode ? themeTotals : run?.themeCounts ?? {};
    return Object.entries(counts)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 8)
      .map(([slug, count]) => ({ slug, count, meta: THEME_META[slug] }));
  }, [totalsMode, themeTotals, run]);

  const visible = showAll ? items : items.slice(0, VISIBLE_ITEMS);
  const demoTag = demo ? <Tag kind="caution">Demo preview</Tag> : undefined;

  // A read that failed says so: it is not an empty scout.
  if (failed && !loading) {
    return (
      <CommunityCard icon={Radar} group="discover" title="What the scout saw" sub="Could not be read" aside={demoTag}>
        <div className="pb-2"><Notice kind="trouble" headline="Could not read what the scout saw." lines={['Nothing is shown until it can be read.']} /></div>
      </CommunityCard>
    );
  }

  const stale = run && daysAgo(run.runAt) >= STALE_RUN_DAYS ? daysAgo(run.runAt) : null;

  return (
    <CommunityCard
      icon={Radar}
      group="discover"
      title="What the scout saw"
      sub={run ? `Last run ${agoWords(run.runAt)}`.trim() : undefined}
      aside={demoTag}
    >
      {loading ? (
        <p role="status" className="flex items-center gap-2 py-4 text-sub text-ink-3"><Loader2 size={16} aria-hidden className="animate-spin" /> Reading the scout ledger...</p>
      ) : !run && items.length === 0 ? (
        <p className="py-2 text-sub text-ink-3">The scout has not recorded a run yet.</p>
      ) : (
        <div className="space-y-3 pb-1">
          {stale !== null && run && (
            <Notice kind="caution" headline={`The scout has not run for ${stale} days.`} lines={['What is below is old.']} facts={[`Last run ${agoWords(run.runAt)}`]} />
          )}

          {run && (
            <>
              <p className="text-sub leading-relaxed text-ink-2">
                Last run read <b className="text-ink">{run.itemsFetched}</b> items from <b className="text-ink">{run.sourcesActive}</b> live sources
                {run.sourcesGated > 0 && <> ({run.sourcesGated} more registered, waiting on access keys)</>}
                {' '}- <b className="text-ink">{run.itemsUnmapped}</b> items matched no existing vertical and joined the drumbeat window.
              </p>

              {themeChips.length > 0 && (
                <div>
                  {totalsMode && <p className={`mb-1 ${kitLabelClass}`}>Attach volume - trailing 14 nights</p>}
                  <div className="flex flex-wrap gap-1.5">
                    {themeChips.map(({ slug, count, meta }) => (
                      <PlainTag key={slug}>{`${meta ? `${meta.emoji} ${meta.name}` : slug} ${count}`}</PlainTag>
                    ))}
                  </div>
                </div>
              )}

              {run.drumbeats.length > 0 && (
                <div>
                  <p className={`${kitLabelClass} text-accent`}>Building signals - not yet promoted</p>
                  <ul className="mt-1 space-y-1.5">
                    {run.drumbeats.slice(0, 5).map((d) => (
                      <li key={d.entity} className="text-sub leading-snug text-ink-2">
                        <span className="font-semibold text-ink">{d.entity}</span>
                        <span className="text-ink-3"> {d.items}/3 items · {d.sources}/2 sources</span>
                        <span className="text-ink-3">
                          {' '}- needs {d.needItems > 0 ? `${d.needItems} more item${d.needItems === 1 ? '' : 's'}` : ''}
                          {d.needItems > 0 && d.needSources > 0 ? ' and ' : ''}
                          {d.needSources > 0 ? `${d.needSources} more independent source${d.needSources === 1 ? '' : 's'}` : ''}
                          {d.needItems === 0 && d.needSources === 0 ? 'promotion next run' : ' to become an idea card'}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {sourceScores.length > 0 && (
                <div>
                  <p className={kitLabelClass}>Earned source scores - from your verdicts</p>
                  <ul className="mt-1 divide-y divide-line">
                    {sourceScores.map((s) => (
                      <li key={s.sourceName} className="flex items-center justify-between gap-2 py-1 text-sub">
                        <span className="min-w-0 truncate text-ink-2">{s.sourceName}</span>
                        <span className="shrink-0 text-xs font-semibold">
                          <span className="text-positive">+{s.accepted}</span>
                          <span className="text-ink-3"> · </span>
                          <span className="text-negative-soft">-{s.declined}</span>
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {stoplistCount > 0 && (
                <p className="text-xs text-ink-3">
                  {stoplistCount} entit{stoplistCount === 1 ? 'y' : 'ies'} stop-listed by your verdicts - declined signals never re-file.
                </p>
              )}

              {run.windowSaturated && (
                <Notice kind="caution" headline="The drumbeat window is saturated." lines={['The oldest unmapped signal is being dropped.', 'Clustering may be conservative until the window is widened.']} />
              )}
            </>
          )}

          {visible.length > 0 && (
            <div>
              <p className={kitLabelClass}>Freshest items</p>
              <ul className="mt-1 divide-y divide-line">
                {visible.map((it) => (
                  <li key={it.id} className="flex items-start gap-2 py-2 text-sub leading-snug">
                    <ExternalLink size={ICON.small} strokeWidth={ICON.stroke} aria-hidden className="mt-0.5 shrink-0 text-ink-3" />
                    <span className="min-w-0">
                      {it.url ? (
                        <a href={it.url} target="_blank" rel="noopener noreferrer" className="text-ink underline decoration-line underline-offset-2 hover:text-blue-info">
                          {it.title}
                        </a>
                      ) : (
                        <span className="text-ink">{it.title}</span>
                      )}
                      <span className="text-ink-3">
                        {' '}- {it.sourceName}
                        {it.publishedAt && agoWords(it.publishedAt) && <> · {agoWords(it.publishedAt)}</>}
                        {it.themes.length > 0 ? (
                          <> · {it.themes.map((t) => THEME_META[t]?.name ?? t).join(', ')}</>
                        ) : it.unmapped ? (
                          <> · <span className="text-blue-info">unmapped</span></>
                        ) : null}
                      </span>
                      <span className="block"><SourceLink name={it.sourceName} href={it.url} /></span>
                    </span>
                  </li>
                ))}
              </ul>
              {items.length > VISIBLE_ITEMS && (
                <button type="button" onClick={() => setShowAll((v) => !v)} className={`${LINK_BUTTON} gap-1`}>
                  {showAll ? <ChevronUp size={ICON.small} aria-hidden /> : <ChevronDown size={ICON.small} aria-hidden />}
                  {showAll ? 'Show fewer' : `Show all ${items.length}`}
                </button>
              )}
            </div>
          )}

          <div className="border-t border-line py-2 text-xs text-ink-3">
            <p>A signal that recurs across 3 or more items from 2 or more independent sources becomes a proposal.</p>
            <p>Nothing changes unless a person accepts it.</p>
          </div>
        </div>
      )}
    </CommunityCard>
  );
}
