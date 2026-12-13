'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { ChevronDown, Megaphone, Pin, Search, SlidersHorizontal, Sparkles, type LucideIcon } from 'lucide-react';

/**
 * The Explore menu (founder yes on the mockup, 13 Dec): a search box, Your desk as large rows, then
 * every other page under four groups. A phone folds the groups, closed, with a count; a wider
 * screen shows them open in two columns. Every row carries its icon on a tile tinted by group.
 */
export type ExploreBucketId = 'desk' | 'discover' | 'research' | 'practice' | 'learn';
export type ExploreItem = {
  href: string;
  label: string;
  short: string;
  icon: LucideIcon;
  bucket: ExploreBucketId;
  /** One line on what the page is for, shown on the Your desk rows. */
  gloss?: string;
  /** The name this page had before the plain one, so a search for it still finds the page. */
  was?: string;
};
export type ExploreBucket = { id: ExploreBucketId; label: string; icon: LucideIcon };

/** One tint per group, from the theme tokens, so the eye learns the group by its colour. */
const TILE: Record<ExploreBucketId, string> = {
  desk: 'bg-blue-tint text-blue-deep',
  discover: 'bg-positive-tint text-positive',
  research: 'bg-pending/10 text-pending',
  practice: 'bg-accent-tint text-accent',
  learn: 'bg-well text-ink-2',
};

const PHONE = '(max-width: 639px)';

function usePhone(): boolean {
  // No matchMedia (an old webview, a test without one) reads as a wide screen: every group open.
  const [phone, setPhone] = useState(() => typeof window !== 'undefined' && Boolean(window.matchMedia?.(PHONE).matches));
  useEffect(() => {
    const query = window.matchMedia?.(PHONE);
    if (!query) return;
    const sync = () => setPhone(query.matches);
    sync();
    query.addEventListener('change', sync);
    return () => query.removeEventListener('change', sync);
  }, []);
  return phone;
}

function Tile({ icon: Icon, bucket, small = false }: { icon: LucideIcon; bucket: ExploreBucketId; small?: boolean }) {
  return (
    <span aria-hidden className={`grid shrink-0 place-items-center ${small ? 'h-7 w-7 rounded-lg' : 'h-9 w-9 rounded-xl'} ${TILE[bucket]}`}>
      <Icon size={small ? 15 : 18} strokeWidth={1.75} />
    </span>
  );
}

/** Does this page answer the search? Its plain name, its old name, its bar name or its one-line note. */
export function matchesPage(item: ExploreItem, query: string): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return false;
  return [item.label, item.was, item.short, item.gloss].some((text) => text?.toLowerCase().includes(q));
}

type Props = {
  items: ExploreItem[];
  buckets: ExploreBucket[];
  isActive: (href: string) => boolean;
  /** Pages on the reader's own bar get a pin. Empty where the bar is not theirs to arrange. */
  pinned: string[];
  onNavigate: () => void;
  onFeedback: () => void;
};

export function ExploreMenu({ items, buckets, isActive, pinned, onNavigate, onFeedback }: Props) {
  const phone = usePhone();
  const [query, setQuery] = useState('');
  const [opened, setOpened] = useState<ExploreBucketId[]>([]);
  const searching = query.trim().length > 0;
  const hits = searching ? items.filter((item) => matchesPage(item, query)) : [];

  const row = (item: ExploreItem, showWas = false) => {
    const active = isActive(item.href);
    return (
      <Link
        key={item.href}
        href={item.href}
        onClick={onNavigate}
        aria-current={active ? 'page' : undefined}
        className={`flex min-h-11 items-center gap-2.5 rounded-cell px-1.5 py-1 text-sm transition ${
          active ? 'bg-blue-tint font-semibold text-ink-title' : 'text-ink hover:bg-panel-deep'
        }`}
      >
        <Tile icon={item.icon} bucket={item.bucket} small />
        <span className="min-w-0">
          <span className="block leading-tight">{item.label}</span>
          {showWas && item.was && <span className="block truncate text-xs text-ink-2">was {item.was}</span>}
        </span>
        {pinned.includes(item.href) && !active && <Pin size={11} aria-label="On your bar" className="ml-auto shrink-0 text-accent" />}
      </Link>
    );
  };

  return (
    <div>
      <label className="flex min-h-12 items-center gap-2.5 rounded-panel border border-line-strong bg-panel px-3.5 text-ink-2 focus-within:border-blue-focus">
        <Search size={18} aria-hidden className="shrink-0" />
        <input
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Search pages"
          aria-label="Search pages"
          className="min-w-0 flex-1 bg-transparent text-base text-ink outline-none placeholder:text-ink-dim"
        />
      </label>

      {searching ? (
        <div className="mt-4" role="region" aria-label="Search results" aria-live="polite">
          <p className="text-xs font-semibold uppercase tracking-[0.08em] text-ink-3">
            {hits.length === 0 ? 'No page matches' : hits.length === 1 ? '1 page' : `${hits.length} pages`}
          </p>
          {hits.length > 0 && <div className="mt-2 grid gap-0.5 rounded-panel border border-line bg-panel p-1.5">{hits.map((item) => row(item, true))}</div>}
        </div>
      ) : (
        <div className="mt-5 space-y-5">
          {buckets.map((bucket) => {
            const pages = items.filter((item) => item.bucket === bucket.id);
            if (pages.length === 0) return null;
            if (bucket.id === 'desk') {
              return (
                <section key={bucket.id} aria-label={bucket.label}>
                  <p className="text-xs font-semibold uppercase tracking-[0.08em] text-ink-3">{bucket.label}</p>
                  <div className="mt-2 grid gap-2 sm:grid-cols-2">
                    {pages.map((item) => {
                      const active = isActive(item.href);
                      return (
                        <Link
                          key={item.href}
                          href={item.href}
                          onClick={onNavigate}
                          aria-current={active ? 'page' : undefined}
                          className={`flex min-h-[60px] items-center gap-3 rounded-panel border bg-panel px-3 py-2.5 transition ${
                            active ? 'border-blue ring-2 ring-blue/15' : 'border-line hover:border-line-strong'
                          }`}
                        >
                          <Tile icon={item.icon} bucket={item.bucket} />
                          <span className="min-w-0">
                            <span className="block text-base font-semibold leading-tight text-ink-title">{item.label}</span>
                            {item.gloss && <span className="block text-xs leading-snug text-ink-2">{item.gloss}</span>}
                          </span>
                          {pinned.includes(item.href) && !active && <Pin size={11} aria-label="On your bar" className="ml-auto shrink-0 text-accent" />}
                        </Link>
                      );
                    })}
                  </div>
                </section>
              );
            }
            // A phone folds each group; the group holding the page you are on is never folded away.
            const holdsCurrent = pages.some((item) => isActive(item.href));
            const open = !phone || holdsCurrent || opened.includes(bucket.id);
            if (!phone) {
              return (
                <section key={bucket.id} aria-label={bucket.label}>
                  <p className="text-xs font-semibold uppercase tracking-[0.08em] text-ink-3">{bucket.label}</p>
                  <div className="mt-1.5 grid grid-cols-2 gap-x-3 gap-y-0.5">{pages.map((item) => row(item))}</div>
                </section>
              );
            }
            return (
              <section key={bucket.id} aria-label={bucket.label} className="overflow-hidden rounded-panel border border-line bg-panel">
                <button
                  type="button"
                  aria-expanded={open}
                  onClick={() => setOpened((now) => (now.includes(bucket.id) ? now.filter((id) => id !== bucket.id) : [...now, bucket.id]))}
                  className="flex min-h-14 w-full items-center gap-3 px-3 text-left"
                >
                  <Tile icon={bucket.icon} bucket={bucket.id} />
                  <span className="text-base font-semibold text-ink-title">{bucket.label}</span>
                  <span className="rounded-full bg-well px-2 py-0.5 font-mono text-xs text-ink-2">{pages.length}</span>
                  <ChevronDown size={18} aria-hidden className={`ml-auto shrink-0 text-ink-3 transition ${open ? 'rotate-180' : ''}`} />
                </button>
                {open && <div className="grid gap-0.5 px-2 pb-2">{pages.map((item) => row(item))}</div>}
              </section>
            );
          })}
        </div>
      )}

      <div className="mt-5 flex flex-wrap gap-x-5 gap-y-1 border-t border-line pt-3 text-sm">
        <Link href="/settings" onClick={onNavigate} className="inline-flex min-h-11 items-center gap-1.5 text-blue-info hover:underline">
          <SlidersHorizontal size={15} aria-hidden /> Settings
        </Link>
        <Link href="/whats-new" onClick={onNavigate} className="inline-flex min-h-11 items-center gap-1.5 text-blue-info hover:underline">
          <Sparkles size={15} aria-hidden /> What&apos;s new
        </Link>
        <button type="button" onClick={onFeedback} className="inline-flex min-h-11 items-center gap-1.5 text-blue-info hover:underline">
          <Megaphone size={15} aria-hidden /> Send feedback
        </button>
      </div>
    </div>
  );
}
