'use client';

import { useEffect, useState } from 'react';
import { Landmark } from 'lucide-react';
import { GOV_AWARDS, type GovAward } from '@/lib/gov-awards';
import type { GovAwardsProvenance } from '@/lib/ingestion/usaspending';
import { relativeTime } from '@/lib/format';
import { DataLabel } from '@/components/phone/DataLabel';
import { SimpleSection, SimpleEmpty } from '@/components/simple/SimpleSection';
import { awardAmount, awardDate, nameCase, sentenceCase } from '@/components/simple/award-text';

const SAMPLE_AWARD_IDS = new Set(GOV_AWARDS.map(({ id }) => id));

interface AwardRead {
  awards: GovAward[];
  awardsSource: GovAwardsProvenance;
  awardsFetchedAt?: string;
}

/** Don't hold Home behind the multi-batch USAspending read. Only an enabled card asks for it. */
export function HomeAwards() {
  const [read, setRead] = useState<AwardRead | 'failed' | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      controller.abort();
      setRead('failed');
    }, 8_000);
    async function load() {
      try {
        const response = await fetch('/api/ingestion/gov-awards', { signal: controller.signal });
        if (!response.ok) throw new Error('Awards unavailable');
        const result = await response.json();
        if (!result.ok || !Array.isArray(result.awards) || !['live', 'none'].includes(result.source)) {
          throw new Error('Invalid awards response');
        }
        if (!controller.signal.aborted) {
          setRead({ awards: result.awards, awardsSource: result.source, awardsFetchedAt: result.fetchedAt });
        }
      } catch {
        if (!controller.signal.aborted) setRead('failed');
      } finally {
        window.clearTimeout(timer);
      }
    }
    void load();
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, []);

  if (read && read !== 'failed') return <SimpleAwards {...read} />;
  return (
    <SimpleSection
      title="Where government money went"
      icon={Landmark}
      group="discover"
      href="/awards"
      linkLabel="All awards"
      sub={read === 'failed' ? 'Awards did not load.' : 'Checking USAspending'}
    />
  );
}

export function SimpleAwards({ awards, awardsSource, awardsFetchedAt }: AwardRead) {
  const awardCheckDate = awardsFetchedAt && (awardsSource === 'live' || awardsSource === 'none')
    ? awardDate(awardsFetchedAt)
    : null;
  const latestAwards = [...awards]
    .sort((a, b) => (Date.parse(b.date) || 0) - (Date.parse(a.date) || 0))
    .slice(0, 3);

  return (
    <SimpleSection
      title="Where government money went"
      icon={Landmark}
      group="discover"
      sub="K thousand, M million, B billion"
      href="/awards"
      linkLabel="All awards"
      label={
        awardsSource === 'live' || awardsSource === 'none' ? null : (
          <DataLabel kind="sample" phrase={awardsSource === 'mixed' ? 'Some of this is example data' : 'Example data'} />
        )
      }
    >
      {awardCheckDate && (
        <p className="mb-1 text-xs text-ink-2">USAspending check <time dateTime={awardsFetchedAt}>{awardCheckDate}</time></p>
      )}
      {latestAwards.length === 0 ? (
        <SimpleEmpty>No award records available.</SimpleEmpty>
      ) : (
        <ul className="divide-y divide-line/70">
          {latestAwards.map((award) => {
            const dateLabel = awardDate(award.date);
            const sample = awardsSource === 'sample' || (awardsSource === 'mixed' && SAMPLE_AWARD_IDS.has(award.id));
            return (
              <li key={award.id} className="py-2.5">
                <div className="flex items-baseline justify-between gap-3">
                  <span className="min-w-0 text-base font-medium leading-snug text-ink-title">
                    {nameCase(award.recipient)}
                  </span>
                  <span className="shrink-0 whitespace-nowrap font-mono text-base font-semibold tabular-nums text-accent">
                    {awardAmount(award)}
                  </span>
                </div>
                {/* The award's OWN description - what the money is actually for. The `why`
                    field is a templated sentence that reads identically on every row, so
                    five of them stacked up is noise, not information. */}
                <p className="mt-0.5 break-words text-sm leading-snug text-ink-2">{sentenceCase(award.summary)}</p>
                <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-ink-2">
                  <span>{award.agency}</span>
                  {sample ? <span>Example award</span> : <span>{award.source.name}</span>}
                  {dateLabel ? (
                    <>
                      <time dateTime={award.date}>{dateLabel}</time>
                      <span suppressHydrationWarning>{relativeTime(award.date)}</span>
                    </>
                  ) : <span>Award date unavailable</span>}
                  {award.tickers.length > 0 && (
                    <span className="font-mono font-semibold text-ink">{award.tickers.join(' ')}</span>
                  )}
                </p>
              </li>
            );
          })}
        </ul>
      )}
    </SimpleSection>
  );
}
