import type { ReactNode } from 'react';
import { CardLoadFailure } from '@/components/CardErrorBoundary';

/** The white card the company's facts sit in, with its title as mockups/ticker-v3.html draws it. */
export function CompanyCard({ title, busy = false, children }: { title: string; busy?: boolean; children: ReactNode }) {
  return (
    <section aria-label={title} aria-busy={busy || undefined} className="terminal-panel grid gap-[8px] rounded-panel p-[16px]">
      <h2 className="text-body font-[650] text-ink">{title}</h2>
      {children}
    </section>
  );
}

/** What Lyra does not have, one sentence to a line, so the card is never blank. */
export function NotHeld({ lines }: { lines: string[] }) {
  return (
    <div className="grid gap-[4px] text-sub text-ink-2">
      {lines.map((line) => (
        <p key={line}>{line}</p>
      ))}
    </div>
  );
}

/** The stored facts could not be read just now, which is not the same as there being none. */
export function CompanyUnread({ title, message }: { title: string; message: string }) {
  return (
    <CompanyCard title={title}>
      <CardLoadFailure message={message} />
    </CompanyCard>
  );
}
