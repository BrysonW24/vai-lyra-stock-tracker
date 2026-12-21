'use client';

import { useEffect, useState } from 'react';
import { Layers } from 'lucide-react';
import { PlainRow } from '@/components/ScreenKit';
import { SimpleSection } from '@/components/simple/SimpleSection';

/** How many awards the feed holds, or how the read stands. */
type AwardRead = number | 'reading' | 'failed';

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
        if (!controller.signal.aborted) setRead(result.awards.length);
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
function awardWords(read: AwardRead): string {
  if (read === 'reading') return 'Checking USAspending';
  if (read === 'failed') return 'Awards did not load';
  if (read === 0) return 'No award records available';
  return `${read} ${read === 1 ? 'award' : 'awards'} on record`;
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
  /** Small companies with a government body named in a dated event of the written research. */
  backed: number;
  /** The themes with the highest research score: one, or more when they tie. */
  leaders: readonly string[];
}) {
  const awards = useAwardCount();
  const header = { title: 'Government money and themes', icon: Layers, group: 'discover', href: '/awards', linkLabel: 'All awards' } as const;
  if (awards === 0 && backed === 0 && leaders.length === 0) return <SimpleSection {...header} sub="Nothing new this week" />;
  return (
    <SimpleSection {...header} rows>
      <ul>
        <PlainRow name="Where government money went" second={awardWords(awards)} href="/awards" chevron tall />
        <PlainRow name="Small companies with backing" second={backed === 0 ? 'None in the research' : `${backed} ${backed === 1 ? 'name' : 'names'}`} href="/small-caps" chevron tall />
        <PlainRow name="Themes running now" second={leadWords(leaders)} href="/themes" chevron tall />
      </ul>
    </SimpleSection>
  );
}
