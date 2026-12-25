'use client';

import { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Search, X } from 'lucide-react';
import { scoredAtWords } from '@/lib/score-words';
import type { SignalRow } from '@/types/scanner';
import { Action, ListCard, PlainRow, SourceLine, Tag, TickerRow } from '@/components/ScreenKit';
import { Chips, OpeningRow, PageHeader } from '@/components/ScreenKitForms';
import { CandleCloseVisuals } from '@/components/education/CandleCloseVisuals';
import { EDUCATION_MODULES, firstSentence, getCategories, getModuleHref, hasLiveExample, topicNames, type EducationModule } from '@/lib/education';
import { ScoreLabel } from '@/components/track-record/ScoreLabel';

/** Topics shown before "Show all". */
const TOP = 8;

/**
 * All topics (learn-topic.html, the list): a search, the category chips, and one row per topic that
 * opens its own page. Eight first, then "Show all".
 */
export function EducationHub() {
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [showAll, setShowAll] = useState(false);
  const categories = getCategories();

  const filteredModules = useMemo(() => {
    let modules = [...EDUCATION_MODULES];
    if (categoryFilter !== 'all') modules = modules.filter((m) => m.category === categoryFilter);
    if (searchQuery.trim()) {
      const query = searchQuery.toLowerCase();
      modules = modules.filter(
        (m) =>
          m.title.toLowerCase().includes(query) ||
          m.definition.toLowerCase().includes(query) ||
          m.whyItMatters.toLowerCase().includes(query),
      );
    }
    return modules;
  }, [searchQuery, categoryFilter]);

  const narrowed = searchQuery.trim() !== '' || categoryFilter !== 'all';
  const visibleModules = showAll || narrowed ? filteredModules : filteredModules.slice(0, TOP);

  return (
    <div className="space-y-3">
      <div className="flex min-h-11 items-center gap-2 rounded-cell border border-line-strong bg-panel px-3">
        <Search aria-hidden size={16} className="shrink-0 text-ink-3" />
        <input
          type="text"
          placeholder="Search topics..."
          aria-label="Search topics"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          className="min-h-11 min-w-0 flex-1 bg-transparent text-body text-ink placeholder-ink-3 outline-none"
        />
        {searchQuery && (
          <button type="button" onClick={() => setSearchQuery('')} aria-label="Clear search" className="-mr-2 grid h-11 w-11 shrink-0 place-items-center rounded-full">
            <X aria-hidden size={16} className="text-ink-3" />
          </button>
        )}
      </div>

      <Chips
        label="Filter by category"
        value={categoryFilter}
        onChange={setCategoryFilter}
        options={[{ value: 'all', label: `All ${EDUCATION_MODULES.length}` }, ...categories.map((cat) => ({ value: cat, label: cat }))]}
      />

      {filteredModules.length === 0 ? (
        <p className="px-1 py-4 text-center text-sub text-ink-3">No topics found matching &ldquo;{searchQuery}&rdquo;.</p>
      ) : (
        <ListCard label="Topics">
          {visibleModules.map((module) => (
            <PlainRow key={module.id} name={topicNames(module.title).short} second={module.category} href={getModuleHref(module.id)} chevron />
          ))}
          {/* As drawn: "Show all 21" is the last row of the list, with its arrow, not a button under the card. */}
          {!showAll && !narrowed && filteredModules.length > TOP ? (
            <PlainRow name={`Show all ${filteredModules.length}`} onClick={() => setShowAll(true)} chevron />
          ) : null}
        </ListCard>
      )}
    </div>
  );
}

/** Back from a topic: to where the reader came from in Lyra, or to All topics when they arrived from outside. */
function useTopicBack() {
  const router = useRouter();
  return () => {
    const fromLyra = typeof document !== 'undefined' && document.referrer.startsWith(window.location.origin) && window.history.length > 1;
    if (fromLyra) router.back();
    else router.push('/education/topics');
  };
}

/**
 * One topic (learn-topic.html, one topic): its idea as the headline, the three blocks as rows that
 * open to their full text, a live example when the scan holds one that fits, and the way to the Radar.
 */
export function TopicView({ module, example, sample = false }: { module: EducationModule; example: SignalRow | null; /** The scan is the built-in sample (Solo with no data yet): the example says so. */ sample?: boolean }) {
  const back = useTopicBack();
  const { short, long } = topicNames(module.title);
  return (
    <div className="space-y-3">
      <PageHeader title={short} sub={long ? `${module.category} · ${long}` : module.category} onBack={back} />
      <p className="text-body font-semibold leading-snug text-ink">{module.plain}</p>

      <ListCard label="About this topic">
        <OpeningRow name="Definition" second={firstSentence(module.definition)}>
          <p className="text-sub leading-relaxed text-ink">{module.definition}</p>
        </OpeningRow>
        <OpeningRow name="Why it matters" second={firstSentence(module.whyItMatters)}>
          <p className="text-sub leading-relaxed text-ink">{module.whyItMatters}</p>
        </OpeningRow>
        <OpeningRow name="How Lyra uses it" second={firstSentence(module.howConsoleUsesIt)}>
          <p className="text-sub leading-relaxed text-ink">{module.howConsoleUsesIt}</p>
        </OpeningRow>
        {module.liveExampleHint ? (
          <OpeningRow name="Where to see it" second={firstSentence(module.liveExampleHint)}>
            <p className="text-sub leading-relaxed text-ink">{module.liveExampleHint}</p>
          </OpeningRow>
        ) : null}
      </ListCard>

      {module.id === 'candle-closes' && <CandleCloseVisuals />}

      {hasLiveExample(module.id) ? (
        <>
        <ListCard title="Live example" foot={example && !sample && example.scoredDay ? [`${scoredAtWords(example.scoredDay)}, on Yahoo Finance prices.`] : undefined}>
          {example ? (
            <TickerRow symbol={example.symbol} company={example.companyName} score={example.score} word href={`/tickers/${example.symbol}`} note={sample ? <Tag kind="caution">Sample</Tag> : undefined} />
          ) : (
            <PlainRow name="No live example right now" second="No scanned name fits this topic in the latest scan." />
          )}
        </ListCard>
        {example ? <ScoreLabel /> : null}
        </>
      ) : null}

      {/* As drawn: one quiet button. The topic is for reading, so nothing on it is the coloured button, and
          Portfolio is a tab on every screen, so it needs no button of its own here. */}
      <Action quiet wide href="/radar">Open the Radar</Action>
      <SourceLine />
    </div>
  );
}
