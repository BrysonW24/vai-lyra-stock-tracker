import { HeadlineFigure } from '@/components/ScreenKit';
import type { Finding } from '@/lib/findings/types';

/**
 * What leads What Lyra found (v3 review, money screens, 5): how many current findings are in the alerts the page
 * read, how many are about the reader's own names, and the day of the newest. The page reads only the reader's newest
 * alerts, so the card says so and never claims the count is every finding they have. A finding replaced by a later one is not the newest and is not
 * counted as current. Null when there is nothing to count.
 */
export function findingsLead(findings: Finding[], symbols: string[]): { count: number; mine: number | null; newest: string | null } | null {
  const current = findings.filter((finding) => !finding.replacedOn);
  if (current.length === 0) return null;
  const newest = current.map((finding) => finding.createdAt).filter(Boolean).sort().pop() ?? null;
  return { count: current.length, mine: symbols.length ? current.filter((finding) => finding.symbol && symbols.includes(finding.symbol)).length : null, newest };
}

/** "11 Dec" in the reader's Sydney day, as the rows under the card write it; the text as given when it is not a time. */
function day(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString('en-AU', { day: 'numeric', month: 'short', timeZone: 'Australia/Sydney' });
}

/**
 * The card above the chips. It is drawn for the reader's own findings only: the examples keep their notice first and
 * carry no count, since nothing in them was found.
 */
export function NewestFinding({ findings, symbols }: { findings: Finding[]; symbols: string[] }) {
  const lead = findingsLead(findings, symbols);
  if (!lead) return null;
  const parts = [lead.mine === null ? '' : `${lead.mine} about your names`, lead.newest ? `Newest ${day(lead.newest)}` : ''].filter(Boolean);
  return (
    <section data-findings-lead aria-label="Current findings" className="terminal-panel rounded-panel p-4">
      <HeadlineFigure label="In your newest alerts" value={String(lead.count)} unit={lead.count === 1 ? 'current finding' : 'current findings'} note={parts.length ? parts.join(' · ') : undefined} />
    </section>
  );
}
