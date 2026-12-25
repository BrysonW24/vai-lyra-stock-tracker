'use client';

import { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Coins, LineChart, Search, Shield, X, type LucideIcon } from 'lucide-react';
import { dayLabel } from '@/lib/local-day';
import type { SignalRow } from '@/types/scanner';
import { Action, ListCard, PlainRow, SourceLine, Tag, TickerRow } from '@/components/ScreenKit';
import { Chips, OpeningRow, PageHeader } from '@/components/ScreenKitForms';
import { CandleCloseVisuals } from '@/components/education/CandleCloseVisuals';
import { RsiReading } from '@/components/education/RsiReading';
import { rowMove } from '@/components/radar/words';
import { priceText } from '@/lib/ticker-screen';
import { EDUCATION_MODULES, firstSentence, getCategories, getModuleHref, hasLiveExample, topicNames, type EducationCategory, type EducationModule } from '@/lib/education';

/** A topic's kind, told apart by its icon without reading (learn-topic-v3.html, the list). */
const KIND_ICON: Record<EducationCategory, LucideIcon> = { Technical: LineChart, Risk: Shield, Fundamental: Coins };

/** The sample's reading where no scanned name fits: the drawing's made-up 38. */
const SAMPLE_RSI = 38;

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
            <PlainRow key={module.id} icon={KIND_ICON[module.category]} group="learn" name={topicNames(module.title).short} second={module.category} href={getModuleHref(module.id)} chevron />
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
 * One topic (learn-topic-v3.html, one topic): its idea as the headline, then the idea on a live name where the
 * scan holds one that fits, the rows that open to the longer words, and the way to the Radar as the main button.
 * RSI draws its reading on the 0 to 100 line (`RsiReading`); with no name that fits, a made-up one, said to be so.
 */
export function TopicView({ module, example, sample = false }: { module: EducationModule; example: SignalRow | null; /** The scan is the built-in sample (Solo with no data yet): the example says so. */ sample?: boolean }) {
  const back = useTopicBack();
  const { short, long } = topicNames(module.title);
  // Only the demo tour shows invented figures. A single sample row in a real scan never reaches here: the page leaves
  // it out before choosing (`topicExample`).
  const made = sample;
  const mode = made ? 'demo' : 'supabase';
  const move = example ? rowMove(example, mode) : null;
  const isRsi = module.id === 'rsi';
  const isDay = (day: string | null | undefined): day is string => typeof day === 'string' && /^\d{4}-\d\d-\d\d$/.test(day);
  // A real reading is shown only with the close it was read at: with no day to name, the figure comes out.
  const rsiDay = example && !made && isDay(example.scoredDay) ? dayLabel(example.scoredDay) : null;
  const rsi = example && Number.isFinite(example.rsi) && (made || rsiDay) ? example.rsi : null;
  // The price is the latest bar's, which can be newer than the scored one: it says its own time.
  const priceWhen = !example || made ? null : isDay(example.priceDay) ? (example.priceFinal ? `at the ${dayLabel(example.priceDay)} close` : `during the ${dayLabel(example.priceDay)} session`) : 'day not known';
  const foot = example && !made ? [...(isRsi && rsiDay ? [`RSI at the ${rsiDay} close.`] : []), `Price ${priceWhen}.`, 'Source: Yahoo Finance prices.'] : undefined;
  const turn = example && Number.isFinite(example.rsiDelta) && example.rsiDelta !== 0 ? (example.rsiDelta > 0 ? ' · strengthening' : ' · weakening') : '';
  return (
    <div className="space-y-3">
      <PageHeader title={short} sub={long ? `${module.category} · ${long}` : module.category} onBack={back} />
      <p className="text-title font-bold leading-tight text-ink">{module.plain}</p>

      {hasLiveExample(module.id) ? (
        <ListCard title="Live example" foot={foot}>
          {isRsi && (rsi !== null || !example) ? (
            <li>
              <RsiReading reading={rsi ?? SAMPLE_RSI} name={example ? `RSI of ${example.symbol}` : 'A made-up RSI reading'} />
              <p className="pb-[8px] text-small text-ink-2">{example ? (made ? `RSI of ${example.symbol}, a sample reading` : `RSI of ${example.symbol} at the ${rsiDay} close${turn}`) : 'RSI, a made-up reading'}</p>
            </li>
          ) : null}
          {example ? (
            <TickerRow
              symbol={example.symbol}
              company={isRsi && rsi !== null ? `${example.companyName} · RSI ${Math.round(rsi)}` : example.companyName}
              value={priceText(example, mode)}
              sub={move?.text}
              subTone={move?.tone}
              href={`/tickers/${example.symbol}`}
              note={made ? <Tag kind="caution">Sample</Tag> : undefined}
            />
          ) : (
            <PlainRow name="No live example right now" second={isRsi ? 'The reading above is a sample.' : 'No scanned name fits this topic in the latest scan.'} />
          )}
        </ListCard>
      ) : null}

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

      {/* As drawn in v3: the way to the Radar is the screen's one main button. Portfolio is a tab on every
          screen, so it needs no link of its own here. */}
      <Action wide href="/radar">Open the Radar</Action>
      <SourceLine />
    </div>
  );
}
