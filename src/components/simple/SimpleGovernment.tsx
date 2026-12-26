'use client';

import { useEffect, useState } from 'react';
import { Layers } from 'lucide-react';
import { PlainRow } from '@/components/ScreenKit';
import { RESEARCH_AS_OF } from '@/lib/research-as-of';
import { SimpleSection } from '@/components/simple/SimpleSection';
import { readLine, useReaderZone } from '@/components/useReadClock';

/** How many awards the feed holds and when it was read, or how the read stands. */
type AwardRead = { count: number; readAt: string | null; part: boolean } | 'reading' | 'failed';

/** Don't hold Home behind the multi-batch USAspending read. Only an enabled card asks for it. */
function useAwardCount(): AwardRead {
  const [read, setRead] = useState<AwardRead>('reading');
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
        if (!controller.signal.aborted) setRead({ count: result.awards.length, readAt: typeof result.fetchedAt === 'string' ? result.fetchedAt : null, part: result.readStatus === 'partial' });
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
  return read;
}

/**
 * The feed keeps each company's three largest contracts of the last two years, dated by when the work
 * starts, so it cannot say how many came this week. This is the figure /awards opens with.
 */
function awardWords(read: AwardRead, zone: string): string {
  if (read === 'reading') return 'Checking USAspending';
  if (read === 'failed') return 'Awards did not load';
  const source = readLine('USAspending', read.readAt, zone) ?? 'USAspending';
  // Some companies have no answer yet, so this is neither the count nor a "none".
  if (read.part) return read.count === 0 ? 'Not every company read yet' : [`At least ${read.count} ${read.count === 1 ? 'award' : 'awards'} on record`, source].join(' · ');
  if (read.count === 0) return 'No award records available';
  return [`${read.count} ${read.count === 1 ? 'award' : 'awards'} on record`, source].join(' · ');
}

/** "Power Grid leads", or both names when two share the top score: a tie is never drawn as one leader. */
export function leadWords(names: readonly string[]): string {
  if (names.length === 0) return 'No themes on file';
  if (names.length === 1) return `${names[0]} leads`;
  if (names.length === 2) return `${names[0]} and ${names[1]} lead`;
  return `${names.length} themes lead together`;
}

/**
 * "Government money and themes" on Home (home-widgets-markets.html): one card, three rows, each opening
 * its own page. The awards themselves, each company's backing note and the theme scores are on those
 * pages. With nothing in any of the three, the header says all there is to say.
 */
export function SimpleGovernment({
  backed,
  leaders,
}: {
  /** Small companies with a government backer on record (`governmentBackedCount`). */
  backed: number;
  /** The themes with the highest research score: one, or more when they tie. */
  leaders: readonly string[];
}) {
  const awards = useAwardCount();
  const zone = useReaderZone();
  const header = { title: 'Government money and themes', icon: Layers, group: 'discover', href: '/awards', linkLabel: 'All awards' } as const;
  if (typeof awards === 'object' && !awards.part && awards.count === 0 && backed === 0 && leaders.length === 0) return <SimpleSection {...header} sub="Nothing new this week" />;
  return (
    <SimpleSection {...header} rows>
      <ul>
        <PlainRow name="Where government money went" second={awardWords(awards, zone)} href="/awards" chevron tall />
        <PlainRow name="Small companies with backing" second={backed === 0 ? 'None in the research' : `${backed} ${backed === 1 ? 'name' : 'names'} in Lyra's ${RESEARCH_AS_OF} research`} href="/small-caps" chevron tall />
        <PlainRow name="Themes running now" second={leaders.length === 0 ? leadWords(leaders) : `${leadWords(leaders)} in Lyra's ${RESEARCH_AS_OF} research`} href="/themes" chevron tall />
      </ul>
    </SimpleSection>
  );
}
