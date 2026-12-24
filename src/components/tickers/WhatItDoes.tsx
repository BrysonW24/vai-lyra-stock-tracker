import { ArrowUpRight } from 'lucide-react';
import { ICON, NOTICE_LINK } from '@/components/ScreenKit';
import { tradingCurrency } from '@/lib/fx';
import type { CompanyFacts } from '@/lib/ingestion/company-facts';
import { writtenDay } from '@/lib/local-day';
import { CompanyCard, CompanyUnread, NotHeld } from './CompanyCard';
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

/** One sentence an AI model wrote from the company's annual report and a second one checked, and the report, which opens at SEC. */
export function WhatItDoesCard({ does }: { does: NonNullable<CompanyFacts['does']> }) {
  return (
    <CompanyCard title={TITLE}>
      <p className="break-words text-body text-ink">{does.text}</p>
      <p className="text-small text-ink-3">
        <a href={does.sourceUrl} target="_blank" rel="noopener noreferrer" className={NOTICE_LINK}>
          {does.yearEnded ? `Written from its annual report for the year to ${writtenDay(does.yearEnded)}` : `Written from its annual report, filed ${writtenDay(does.filed)}`}
          <ArrowUpRight aria-hidden size={12} strokeWidth={ICON.stroke} className="ml-[2px] inline align-[-1px]" />
        </a>
      </p>
    </CompanyCard>
  );
}

/**
 * "What it does" on the stock page (mockups/ticker-v3.html, frames 1, 3 and 4). Annual reports are read for US
 * companies only, so an ASX name says what Lyra does not have. A US company with no sentence certain enough to
 * show has no card, and a read that did not come back says so.
 */
export async function WhatItDoes({ symbol }: { symbol: string }) {
  if (tradingCurrency(symbol) === 'AUD') {
    return (
      <CompanyCard title={TITLE}>
        <NotHeld lines={["Lyra can't say what this company does yet.", 'It reads annual reports filed in the US, and this company is listed on the ASX.']} />
      </CompanyCard>
    );
  }
  const { facts, unread } = await readCompany(symbol);
  if (unread === 'all') return <CompanyUnread title={TITLE} message="What this company does did not load." />;
  return facts.does ? <WhatItDoesCard does={facts.does} /> : null;
}
