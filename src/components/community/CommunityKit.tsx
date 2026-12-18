'use client';

import { useId, type ReactNode } from 'react';
import { ChevronUp, type LucideIcon } from 'lucide-react';
import { ICON, IconTile, Tag, type TileGroup } from '@/components/ScreenKit';

/**
 * The pieces Ideas and Scout share, in the kit look (whats-new-ideas-scout-kit-look-v1): a card with a
 * tile and a title, the status tag, the 52px vote button, the maintainer's status buttons and the
 * plain-words "ago". Nothing here reads or writes anything.
 */

/** A card: a 36px tile, the title, one muted line, then the rows. A heading names the card. */
export function CommunityCard({
  icon,
  group,
  title,
  sub,
  aside,
  children,
}: {
  icon: LucideIcon;
  group: TileGroup;
  title: string;
  sub?: string;
  /** Something at the right of the title, such as the Demo preview tag. */
  aside?: ReactNode;
  children: ReactNode;
}) {
  const id = useId();
  return (
    <section aria-labelledby={id} className="terminal-panel rounded-panel px-4 pb-2">
      <div className="flex min-h-[52px] items-center gap-3 py-2">
        <IconTile icon={icon} group={group} row />
        <div className="min-w-0 flex-1">
          <h2 id={id} className="text-body font-[650] leading-tight text-ink">{title}</h2>
          {sub ? <p className="text-xs text-ink-3">{sub}</p> : null}
        </div>
        {aside}
      </div>
      {children}
    </section>
  );
}

/** A tag with no colour of its own: Open, Not planned, a kind. */
export function PlainTag({ children }: { children: string }) {
  return <span className="inline-block rounded-full border border-line bg-panel px-[10px] py-[2px] text-xs font-semibold text-ink-2">{children}</span>;
}

export const STATUS_LABEL: Record<string, string> = {
  open: 'Open',
  planned: 'Planned',
  in_progress: 'In progress',
  shipped: 'Shipped',
  declined: 'Not planned',
};

/** What the maintainer can set. Anything else reads as Open. */
export const ALL_STATUSES = ['open', 'planned', 'in_progress', 'shipped', 'declined'];

export function StatusTag({ status }: { status: string }) {
  if (status === 'planned') return <Tag kind="info">Planned</Tag>;
  if (status === 'in_progress') return <Tag kind="caution">In progress</Tag>;
  if (status === 'shipped') return <Tag kind="good">Shipped</Tag>;
  return <PlainTag>{STATUS_LABEL[status] ?? 'Open'}</PlainTag>;
}

/** The small buttons: 28px with a mouse, 44px on touch. */
export const SMALL_BUTTON =
  'inline-flex min-h-7 items-center justify-center rounded-control border px-3 text-xs font-semibold transition [@media(pointer:coarse)]:min-h-11 [@media(pointer:coarse)]:min-w-11';

/** A word-button in the link colour (Show all, more evidence links): 28px with a mouse, 44px on touch. */
export const LINK_BUTTON =
  'inline-flex min-h-7 items-center text-sub font-medium text-blue-info hover:underline [@media(pointer:coarse)]:min-h-11';

export function StatusPicker({ status, onPick }: { status: string; onPick: (next: string) => void }) {
  return (
    <div className="mt-2 flex flex-wrap items-center gap-2" role="group" aria-label="Set the status">
      {ALL_STATUSES.map((s) => (
        <button
          key={s}
          type="button"
          onClick={() => onPick(s)}
          disabled={status === s}
          aria-pressed={status === s}
          className={`${SMALL_BUTTON} ${status === s ? 'border-positive bg-positive-tint text-positive' : 'border-line-strong bg-panel text-ink-2 hover:text-ink'}`}
        >
          {STATUS_LABEL[s] ?? 'Open'}
        </button>
      ))}
    </div>
  );
}

/** The vote: 52px wide and tall, the count under the arrow. Green when you have voted. */
export function VoteButton({ voted, count, onClick }: { voted: boolean; count: number; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={voted}
      aria-label={voted ? `Remove your vote (${count})` : `Upvote (${count})`}
      className={`flex min-h-[52px] w-[52px] shrink-0 flex-col items-center justify-center gap-0.5 rounded-card border transition active:scale-[0.96] motion-reduce:active:scale-100 ${
        voted ? 'border-positive/50 bg-positive-tint text-positive' : 'border-line bg-panel text-ink-2 hover:text-ink'
      }`}
    >
      <ChevronUp size={ICON.small} strokeWidth={ICON.stroke} aria-hidden className={voted ? '' : 'text-ink-3'} />
      <span className="text-body font-bold tabular-nums leading-none">{count}</span>
    </button>
  );
}

/** "just now", "2 hours ago", "9 days ago". Empty when the time cannot be read or is ahead of now. */
export function agoWords(iso: string, now: number = Date.now()): string {
  const ms = now - new Date(iso).getTime();
  if (!Number.isFinite(ms) || ms < 0) return '';
  const minutes = Math.floor(ms / 60_000);
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes} ${minutes === 1 ? 'minute' : 'minutes'} ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 48) return `${hours} ${hours === 1 ? 'hour' : 'hours'} ago`;
  const days = Math.floor(hours / 24);
  return `${days} days ago`;
}
