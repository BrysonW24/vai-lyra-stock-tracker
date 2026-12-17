import Link from 'next/link';
import type { LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import { BrandLogo } from '@/components/BrandLogo';

/**
 * The system states as system-states.html draws them: the page's bar at the top, then one card in
 * the middle with a tile, one bold line, one muted line, one button and at most one quiet link.
 * Nothing red, nothing that blames the reader.
 *
 * Kept free of data reads, because an error boundary draws it and must not be able to crash itself.
 */

const BUTTON =
  'inline-flex min-h-11 items-center justify-center gap-[6px] rounded-control bg-[image:var(--lyra-brand-gradient)] px-[16px] text-body font-semibold text-[color:var(--lyra-on-brand)] transition hover:brightness-105';

export type SystemAction = { label: string; icon: LucideIcon } & ({ href: string; onClick?: never } | { onClick: () => void; href?: never });

/** The bar above the card. `search` is the page's own ticker search; with none, the mark stands alone with the word Lyra. */
export function SystemBar({ search }: { search?: ReactNode }) {
  return (
    <header className="flex h-14 items-center gap-3 border-b border-line bg-panel/80 px-4">
      <Link href="/" aria-label="Lyra home" className="inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center">
        <BrandLogo size={32} />
      </Link>
      {search ?? <span className="text-body font-semibold text-ink">Lyra</span>}
    </header>
  );
}

export function SystemMessage({
  icon: Icon,
  title,
  line,
  action,
  link,
  reference,
  bar,
}: {
  icon: LucideIcon;
  title: string;
  line: string;
  action: SystemAction;
  /** The quiet link under the button. */
  link?: { label: string; href: string };
  /** A reference shown under the card, only when there is one. */
  reference?: string;
  bar?: ReactNode;
}) {
  const ActionIcon = action.icon;
  const inner = (
    <>
      <ActionIcon aria-hidden size={16} strokeWidth={1.75} />
      {action.label}
    </>
  );
  return (
    <div className="flex min-h-screen flex-col bg-ground text-ink">
      {bar ?? <SystemBar />}
      <main id="main" className="grid flex-1 place-items-center px-4 py-8">
        <div className="w-full max-w-md">
          <div className="terminal-panel rounded-panel">
            <div className="grid justify-items-center gap-3 px-4 py-8 text-center">
              <span aria-hidden className="grid h-9 w-9 place-items-center rounded-cell bg-blue-tint text-blue-info">
                <Icon size={20} strokeWidth={1.75} />
              </span>
              <h1 className="text-body font-semibold">{title}</h1>
              <p className="max-w-[26ch] text-xs text-ink-3">{line}</p>
              {action.href ? (
                <Link href={action.href} className={BUTTON}>
                  {inner}
                </Link>
              ) : (
                <button type="button" onClick={action.onClick} className={BUTTON}>
                  {inner}
                </button>
              )}
              {link ? (
                <Link href={link.href} className="inline-flex min-h-11 items-center text-sub font-medium text-blue-info hover:underline">
                  {link.label}
                </Link>
              ) : null}
            </div>
          </div>
          {reference ? <p className="mt-3 text-center text-xs text-ink-3">Reference {reference}</p> : null}
        </div>
      </main>
    </div>
  );
}
