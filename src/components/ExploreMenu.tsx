'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { GitHubMark } from '@/components/GitHubMark';
import { ICON, IconTile, Notice } from '@/components/ScreenKit';
import { panelClass } from '@/lib/ui';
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

/** A group's name as the menu's design draws it: 12px, letter spacing .08em. GroupLabel is 12px too, with wider spacing. */
const GROUP_NAME = 'text-xs font-semibold uppercase tracking-[0.08em] text-ink-3';

/** The menu's foot. A search finds these too, so hiding the foot while searching loses nothing. */
// `was` is the name an entry had before, kept so a search for it still finds the entry.
type FootEntry = { label: string; was?: string; icon: LucideIcon; href?: string; /** Opens Ask, not feedback. */ ask?: boolean };
const FOOT: FootEntry[] = [
  // Named as the page it opens is titled (ruled 21 Dec): the name you tap is the name you land on.
  { label: 'Scan list', was: 'Settings', icon: SlidersHorizontal, href: '/settings' },
  { label: "What's new", icon: Sparkles, href: '/whats-new' },
  { label: 'Send feedback', icon: Megaphone },
];
/** Found by a search only: Ask has its own button on the bar, so the menu's foot does not repeat it. */
const ASK: FootEntry = { label: 'Ask Lyra', was: 'AI chat', icon: Sparkles, ask: true };
/** Only where feedback becomes a GitHub issue: anywhere else there is nothing to list. */
const YOUR_FEEDBACK: FootEntry = { label: 'Your feedback', icon: GitHubMark, href: '/feedback' };

/** "4 pages", or "2 results" once Ask Lyra or Send feedback, which are not pages, is among them. */
function countLine(total: number, allPages: boolean): string {
  const word = allPages ? 'page' : 'result';
  return `${total} ${word}${total === 1 ? '' : 's'}`;
}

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
  /** Opens Ask. Left out, a search does not offer it. */
  onAsk?: () => void;
  yourFeedback?: boolean;
};

export function ExploreMenu({ items, buckets, isActive, pinned, onNavigate, onFeedback, onAsk, yourFeedback = false }: Props) {
  const foot = yourFeedback ? [...FOOT, YOUR_FEEDBACK] : FOOT;
  const phone = usePhone();
  const [query, setQuery] = useState('');
  // A tap flips a group from how it opened: the group holding the page you are on opens by itself.
  const [flipped, setFlipped] = useState<ExploreBucketId[]>([]);
  const searching = query.trim().length > 0;
  const hits = searching ? items.filter((item) => matchesPage(item, query)) : [];
  const footHits = searching ? [...(onAsk ? [ASK] : []), ...foot].filter((entry) => [entry.label, entry.was].some((name) => name?.toLowerCase().includes(query.trim().toLowerCase()))) : [];
  const total = hits.length + footHits.length;

  const rowClass = (active: boolean) =>
    `flex min-h-11 items-center gap-3 rounded-cell px-1.5 py-1 text-sm transition ${
      active ? 'bg-blue-tint font-semibold text-ink-title' : 'text-ink hover:bg-panel-deep'
    }`;

  const row = (item: ExploreItem, showWas = false) => {
    const active = isActive(item.href);
    return (
      <Link key={item.href} href={item.href} onClick={onNavigate} aria-current={active ? 'page' : undefined} className={rowClass(active)}>
        <IconTile icon={item.icon} group={item.bucket} small />
        <span className="min-w-0">
          <span className="block leading-tight">{item.label}</span>
          {showWas && item.was && <span className="block truncate text-xs text-ink-2">was {item.was}</span>}
        </span>
        {pinned.includes(item.href) && !active && <Pin size={11} aria-label="On your bar" className="ml-auto shrink-0 text-accent" />}
      </Link>
    );
  };

  /** A foot entry found by a search, drawn as a row like the pages around it. */
  const footRow = ({ label, icon, href, ask }: FootEntry) => {
    const inner = (
      <>
        <IconTile icon={icon} small />
        <span className="min-w-0 leading-tight">{label}</span>
      </>
    );
    if (!href) {
      return (
        <button key={label} type="button" onClick={ask ? onAsk : onFeedback} className={`${rowClass(false)} w-full text-left`}>
          {inner}
        </button>
      );
    }
    const active = isActive(href);
    return (
      <Link key={label} href={href} onClick={onNavigate} aria-current={active ? 'page' : undefined} className={rowClass(active)}>
        {inner}
      </Link>
    );
  };

  return (
    <div>
      <label className="flex h-[44px] items-center gap-[8px] rounded-control border border-line-strong bg-panel px-3 text-ink-3 focus-within:border-blue-focus">
        <Search size={ICON.small} aria-hidden className="shrink-0" />
        <input
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Search pages"
          aria-label="Search pages"
          className="min-w-0 flex-1 bg-transparent text-body text-ink outline-none placeholder:text-ink-3"
        />
      </label>

      {searching ? (
        <div className="mt-3" role="region" aria-label="Search results" aria-live="polite">
          {total === 0 ? (
            <Notice headline={`No page matches "${query.trim()}"`} lines={["Try a shorter word, or the page's old name."]} />
          ) : (
            <>
              <h3 className={GROUP_NAME}>{countLine(total, footHits.every((entry) => entry.href))}</h3>
              <div className={`${panelClass} mt-3 grid px-1.5 pb-2 pt-2`}>
                {hits.map((item) => row(item, true))}
                {footHits.map(footRow)}
              </div>
            </>
          )}
        </div>
      ) : (
        <div className="mt-[12px] space-y-[12px]">
          {buckets.map((bucket) => {
            const pages = items.filter((item) => item.bucket === bucket.id);
            if (pages.length === 0) return null;
            if (bucket.id === 'desk') {
              return (
                <section key={bucket.id} aria-label={bucket.label}>
                  <h3 className={GROUP_NAME}>{bucket.label}</h3>
                  <div className="mt-[12px] grid gap-[8px] sm:grid-cols-2">
                    {pages.map((item) => {
                      const active = isActive(item.href);
                      return (
                        <Link
                          key={item.href}
                          href={item.href}
                          onClick={onNavigate}
                          aria-current={active ? 'page' : undefined}
                          className={`flex min-h-[60px] items-center gap-[12px] rounded-panel border bg-panel px-[12px] py-[8px] transition ${
                            active ? 'border-blue ring-[3px] ring-blue-tint' : 'border-line hover:border-line-strong'
                          }`}
                        >
                          <IconTile icon={item.icon} group={item.bucket} />
                          <span className="min-w-0">
                            <span className="block text-body font-semibold leading-tight text-ink-title">{item.label}</span>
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
            // A phone folds each group. The group holding the page you are on opens by itself, and
            // a tap opens or closes any group, that one included.
            const holdsCurrent = pages.some((item) => isActive(item.href));
            const open = !phone || holdsCurrent !== flipped.includes(bucket.id);
            if (!phone) {
              return (
                <section key={bucket.id} aria-label={bucket.label}>
                  <h3 className={GROUP_NAME}>{bucket.label}</h3>
                  <div className="-mx-1.5 mt-3 grid grid-cols-2 gap-x-3">{pages.map((item) => row(item))}</div>
                </section>
              );
            }
            return (
              <section key={bucket.id} aria-label={bucket.label} className={`${panelClass} overflow-hidden`}>
                <button
                  type="button"
                  aria-expanded={open}
                  onClick={() => setFlipped((now) => (now.includes(bucket.id) ? now.filter((id) => id !== bucket.id) : [...now, bucket.id]))}
                  className="flex min-h-[56px] w-full items-center gap-[12px] px-[12px] text-left"
                >
                  <IconTile icon={bucket.icon} group={bucket.id} />
                  <span className="text-body font-semibold text-ink-title">{bucket.label}</span>
                  <span className="rounded-full bg-well px-2.5 py-0.5 text-xs font-semibold text-ink-2">{pages.length}</span>
                  <ChevronDown size={ICON.body} aria-hidden className={`ml-auto shrink-0 text-ink-3 transition ${open ? 'rotate-180' : ''}`} />
                </button>
                {open && <div className="grid px-1.5 pb-2">{pages.map((item) => row(item))}</div>}
              </section>
            );
          })}
        </div>
      )}

      {/* The foot is not drawn while searching: the search finds its entries instead. */}
      {!searching && (
        <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 border-t border-line pt-2 text-sm">
          {foot.map(({ label, icon: Icon, href }) =>
            href ? (
              <Link key={label} href={href} onClick={onNavigate} className="inline-flex min-h-11 items-center gap-1.5 text-blue-info hover:underline">
                <Icon size={ICON.small} aria-hidden /> {label}
              </Link>
            ) : (
              <button key={label} type="button" onClick={onFeedback} className="inline-flex min-h-11 items-center gap-1.5 text-blue-info hover:underline">
                <Icon size={ICON.small} aria-hidden /> {label}
              </button>
            ),
          )}
        </div>
      )}
    </div>
  );
}
