'use client';

import { useMemo } from 'react';
import Link from 'next/link';
import { ChevronRight, Sparkles } from 'lucide-react';
import type { DashboardData } from '@/types/scanner';
import type { MarketContextSnapshot } from '@/lib/market-context';
import { buildDailyBrief, type BriefLine } from '@/lib/daily-brief';
import { BriefAiNarration } from '@/components/BriefAiNarration';
import { useDirectCalls } from '@/components/DirectCalls';
import { ICON } from '@/components/ScreenKit';
import { SimpleSection } from '@/components/simple/SimpleSection';

interface DailyBriefCardProps {
  data: DashboardData;
  market: MarketContextSnapshot;
}

/** One line of the brief: what it is about, then the sentence. A line about a name opens its setup. */
function BriefRow({ line }: { line: BriefLine }) {
  const text = (
    <span className="flex min-w-0 flex-1 flex-col">
      <span className="text-xs text-ink-3">{line.label}</span>
      <span className="break-words text-sm leading-snug text-ink">{line.text}</span>
    </span>
  );
  const look = 'flex min-h-11 items-center gap-3 py-2';
  return (
    <li className="border-b border-line last:border-b-0">
      {line.symbol ? (
        // These lines name the reader's own holdings and watchlist, so the link is never prefetched.
        <Link prefetch={false} href={`/tickers/${line.symbol}/more?view=setup`} className={`${look} transition hover:bg-panel`}>
          {text}
          <ChevronRight aria-hidden size={ICON.small} strokeWidth={ICON.stroke} className="shrink-0 text-ink-3" />
        </Link>
      ) : (
        <div className={look}>{text}</div>
      )}
    </li>
  );
}

/**
 * Daily brief - the deterministic morning read from the latest scan: one headline, then every line
 * of the brief as a row. All of it comes from the scan; nothing here is AI-invented. The optional AI
 * narration says it sends "the lines of this brief, as shown here", so every line stays on screen.
 */
export function DailyBriefCard({ data, market }: DailyBriefCardProps) {
  const direct = useDirectCalls();
  const brief = useMemo(() => buildDailyBrief(data, market, direct), [data, market, direct]);
  // The same brief with nobody's book in it: what a free model is shown for a no-account reader
  // who has not switched on "Include my book".
  const marketBrief = useMemo(() => buildDailyBrief({ ...data, portfolio: [], watchlist: [] }, market), [data, market]);

  return (
    <SimpleSection
      title="Daily brief"
      icon={Sparkles}
      group="desk"
      // The backdrop is named only from a live market read; a sample one is said in the Market line.
      sub={market.source === 'live' ? `${brief.regimeLabel} backdrop` : undefined}
      href="/portfolio"
      linkLabel="Open your portfolio"
      rows
    >
      <p className="py-2.5 text-base leading-snug text-ink-title">{brief.headline}</p>
      {/* AI narration appears here when enabled in Account; otherwise nothing renders. */}
      <div className="-mx-[16px] border-t border-line empty:hidden [&>div]:border-b-0">
        <BriefAiNarration brief={brief} marketBrief={marketBrief} />
      </div>
      <ul className="border-t border-line">
        {brief.lines.map((line) => (
          <BriefRow key={`${line.label}-${line.text}`} line={line} />
        ))}
      </ul>
      <p className="-mx-[16px] border-t border-line px-[16px] py-2 text-xs text-ink-3">
        Auto-generated from the latest scan. Enable AI in Account to have it written for you.
      </p>
    </SimpleSection>
  );
}
