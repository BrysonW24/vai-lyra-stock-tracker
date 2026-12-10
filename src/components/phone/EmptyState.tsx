import Link from 'next/link';
import type { LucideIcon } from 'lucide-react';

/**
 * Phone empty state (phone standard section 8): one icon, one sentence that says what is missing
 * and what adding it does, one primary action, one learn-more link. Never an empty table.
 */
export function EmptyState({
  icon: Icon,
  message,
  action,
  learnMore,
}: {
  icon: LucideIcon;
  message: string;
  action: { label: string; href?: string; onClick?: () => void };
  learnMore?: { label: string; href: string };
}) {
  const button = 'inline-flex min-h-11 w-full items-center justify-center rounded-cell bg-[image:var(--lyra-cta-gradient)] px-4 text-sm font-semibold text-white';
  return (
    <section className="terminal-panel flex flex-col items-center gap-3 rounded-panel px-4 py-6 text-center">
      <Icon size={24} className="text-ink-3" aria-hidden />
      <p className="max-w-xs text-base text-ink">{message}</p>
      {action.href ? (
        <Link prefetch={false} href={action.href} className={button}>
          {action.label}
        </Link>
      ) : (
        <button type="button" onClick={action.onClick} className={button}>
          {action.label}
        </button>
      )}
      {learnMore && (
        <Link prefetch={false} href={learnMore.href} className="inline-flex min-h-11 min-w-11 items-center justify-center px-3 text-sm text-blue-info underline-offset-2 hover:underline">
          {learnMore.label}
        </Link>
      )}
    </section>
  );
}
