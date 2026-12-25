import { ArrowUpRight } from 'lucide-react';
import { ICON, NOTICE_LINK } from '@/components/ScreenKit';
import type { CompanyFacts } from '@/lib/ingestion/company-facts';
import { writtenDay } from '@/lib/local-day';
import { CompanyCard, CompanyUnread } from './CompanyCard';
import { readCompany } from './read-company';

const TITLE = 'What it does';

/** What the card's place shows while the facts are read (ticker-v3.html, frame 5). */
export function WhatItDoesLoading() {
  return (
    <CompanyCard title={TITLE} busy>
      <span aria-hidden className="block h-[14px] w-full rounded-control bg-well" />
      <span aria-hidden className="block h-[8px] w-full rounded-control bg-well" />
    </CompanyCard>
  );
}

type Does = NonNullable<CompanyFacts['does']>;

const sourceWords = ({ filed, yearEnded }: Does) =>
  !filed ? 'From Wikipedia' : yearEnded ? `Written from its annual report for the year to ${writtenDay(yearEnded)}` : `Written from its annual report, filed ${writtenDay(filed)}`;

/** One sentence on what the company does, and where it came from: its annual report at SEC (an AI model wrote it and a second one checked it), or Wikipedia. */
export function WhatItDoesCard({ does }: { does: Does }) {
  return (
    <CompanyCard title={TITLE}>
      <p className="break-words text-body text-ink">{does.text}</p>
      <p className="text-small text-ink-3">
        <a href={does.sourceUrl} target="_blank" rel="noopener noreferrer" className={NOTICE_LINK}>
          {sourceWords(does)}
          <ArrowUpRight aria-hidden size={12} strokeWidth={ICON.stroke} className="ml-[2px] inline align-[-1px]" />
        </a>
      </p>
    </CompanyCard>
  );
}

/**
 * "What it does" on the stock page (mockups/ticker-v3.html, frames 1, 3 and 4). A company with no sentence certain
 * enough to show has no card, wherever it is listed. A read that did not come back says so.
 */
export async function WhatItDoes({ symbol }: { symbol: string }) {
  const { facts, unread } = await readCompany(symbol);
  if (unread === 'all') return <CompanyUnread title={TITLE} message="What this company does did not load." />;
  return facts.does ? <WhatItDoesCard does={facts.does} /> : null;
}
