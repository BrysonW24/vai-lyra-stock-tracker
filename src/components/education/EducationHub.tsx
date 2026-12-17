'use client';

import { useState, useMemo, useEffect, useRef } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { ArrowUpRight, ChevronRight, Search, X } from 'lucide-react';
import type { SignalRow } from '@/types/scanner';
import { Action, ListCard } from '@/components/ScreenKit';
import { Chips, OpeningRow, Sheet } from '@/components/ScreenKitForms';
import { CandleCloseVisuals } from '@/components/education/CandleCloseVisuals';
import { EDUCATION_MODULES, getCategories, getModule } from '@/lib/education';

interface EducationHubProps {
  signals: SignalRow[];
}

/** Topics shown before "Show all". */
const TOP = 8;

/** "RSI (Relative Strength Index)" is the name "RSI" with its long form; a title with no brackets is its own name. */
function names(title: string): { short: string; long: string | null } {
  const m = /^(.*?)\s*\(([^)]+)\)\s*$/.exec(title);
  return m ? { short: m[1]!, long: m[2]! } : { short: title, long: null };
}

/** The first sentence of the definition is the topic's idea; the rest stays behind its row. */
function firstSentence(text: string): string {
  const m = /^.*?[.!?](?=\s|$)/.exec(text);
  return m ? m[0] : text;
}

export function EducationHub({ signals }: EducationHubProps) {
  const searchParams = useSearchParams();
  const router = useRouter();
  const moduleIdParam = searchParams.get('module');
  const detailRef = useRef<HTMLDivElement>(null);
  // Sent here by a tip's "Learn more" with a topic named: the topic opens at once, and a Back button
  // returns the reader to the screen they asked from (audit V4-120).
  const cameForATopic = Boolean(moduleIdParam && EDUCATION_MODULES.some((m) => m.id === moduleIdParam));

  const [openId, setOpenId] = useState<string | null>(cameForATopic ? moduleIdParam : null);
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [showAll, setShowAll] = useState(false);

  useEffect(() => {
    if (moduleIdParam && EDUCATION_MODULES.some((m) => m.id === moduleIdParam)) setOpenId(moduleIdParam);
  }, [moduleIdParam]);

  useEffect(() => {
    if (cameForATopic) detailRef.current?.scrollIntoView?.({ block: 'start' });
  }, [cameForATopic, moduleIdParam, openId]);

  const selectedModule = openId ? getModule(openId) : undefined;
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

  // Find a live example signal that matches the selected module
  const liveExampleSignal = useMemo(() => {
    if (!selectedModule) return null;
    const moduleId = selectedModule.id;
    if (moduleId === 'rsi') return signals.find((s) => s.rsi < 35);
    if (moduleId === 'macd' || moduleId === 'macd-histogram') return signals.find((s) => s.macdHistogram > 0 && s.histDelta > 0);
    if (moduleId === 'momentum-recovery') return signals.find((s) => s.status === 'strong_setup' && s.signalType === 'momentum_recovery');
    if (moduleId === 'overextension') return signals.find((s) => s.status === 'overextended');
    // For other modules, return the first strong setup as a generic example
    return signals.find((s) => s.status === 'strong_setup') || signals[0];
  }, [selectedModule, signals]);

  const picked = selectedModule ? names(selectedModule.title) : null;

  return (
    <div className="space-y-3 pb-20 md:pb-0">
      <p className="font-mono text-xs text-ink-2">
        {filteredModules.length} {filteredModules.length === 1 ? 'topic' : 'topics'}
      </p>

      <div className="flex min-h-11 items-center gap-2 rounded border border-line-strong bg-panel px-2">
        <Search size={14} className="text-ink-3" />
        <input
          type="text"
          placeholder="Search topics..."
          aria-label="Search topics"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          className="min-h-11 min-w-0 flex-1 bg-transparent text-sub text-ink placeholder-ink-3 outline-none"
        />
        {searchQuery && (
          <button onClick={() => setSearchQuery('')} aria-label="Clear search" className="-my-2 -mr-2 grid h-11 w-11 shrink-0 place-items-center rounded hover:bg-blue-tint" title="Clear search">
            <X size={14} className="text-ink-3" />
          </button>
        )}
      </div>

      <Chips
        label="Filter by category"
        value={categoryFilter}
        onChange={setCategoryFilter}
        options={[{ value: 'all', label: 'All' }, ...categories.map((cat) => ({ value: cat, label: cat }))]}
      />

      {filteredModules.length === 0 ? (
        <p className="px-1 py-4 text-center text-sub text-ink-3">No topics found matching &ldquo;{searchQuery}&rdquo;</p>
      ) : (
        <ListCard label="Topics">
          {visibleModules.map((module) => (
            <li className="border-b border-line last:border-b-0" key={module.id}>
              <button type="button" onClick={() => setOpenId(module.id)} className="flex min-h-[52px] w-full items-center gap-3 py-2 text-left transition hover:bg-panel">
                <span className="min-w-0 flex-1">
                  <span className="block text-body font-semibold text-ink">{names(module.title).short}</span>
                  <span className="block text-xs text-ink-3">{module.category}</span>
                </span>
                <ChevronRight aria-hidden size={18} className="shrink-0 text-ink-3" />
              </button>
            </li>
          ))}
        </ListCard>
      )}
      {!showAll && !narrowed && filteredModules.length > TOP && (
        <Action quiet wide onClick={() => setShowAll(true)}>
          Show all {filteredModules.length}
        </Action>
      )}

      <Sheet open={Boolean(selectedModule)} title={picked?.short ?? ''} onClose={() => setOpenId(null)}>
        {selectedModule && picked ? (
          <div ref={detailRef} className="space-y-3">
            {cameForATopic && (
              <button
                type="button"
                data-testid="education-back"
                onClick={() => router.back()}
                className="flex min-h-11 w-full items-center text-left text-sub text-blue-info hover:text-ink"
              >
                ← Back to where you were
              </button>
            )}
            <p className="text-sub text-ink-2">
              {selectedModule.category}
              {picked.long ? ` · ${picked.long}` : ''}
            </p>
            <p className="text-body font-semibold leading-snug text-ink">{firstSentence(selectedModule.definition)}</p>

            <ListCard label="About this topic">
              <OpeningRow name="Definition" chevron="down">
                <p className="pb-3 text-sub leading-relaxed text-ink">{selectedModule.definition}</p>
              </OpeningRow>
              <OpeningRow name="Why it matters">
                <p className="pb-3 text-sub leading-relaxed text-ink">{selectedModule.whyItMatters}</p>
              </OpeningRow>
              <OpeningRow name="How Lyra uses it">
                <p className="pb-3 text-sub leading-relaxed text-ink">{selectedModule.howConsoleUsesIt}</p>
              </OpeningRow>
              {selectedModule.liveExampleHint ? (
                <OpeningRow name="Finding live examples">
                  <p className="pb-3 text-sub leading-relaxed text-ink">{selectedModule.liveExampleHint}</p>
                </OpeningRow>
              ) : null}
            </ListCard>

            {selectedModule.id === 'candle-closes' && <CandleCloseVisuals />}

            {/* Live Example Callout */}
            {liveExampleSignal && (
              <div className="rounded border border-positive bg-positive-tint p-3">
                <p className="text-xs font-semibold uppercase tracking-[0.14em] text-positive">Live example on the radar</p>
                <div className="mt-2 flex items-center justify-between">
                  <div>
                    <p className="font-mono text-sm font-semibold text-ink-title">{liveExampleSignal.symbol}</p>
                    <p className="font-mono text-xs text-ink-2">
                      {liveExampleSignal.signalType.replaceAll('_', ' ')} •{' '}
                      {liveExampleSignal.status.replaceAll('_', ' ')}
                    </p>
                  </div>
                  <Link
                    href={`/tickers/${liveExampleSignal.symbol}`}
                    className="inline-flex min-h-11 items-center gap-1 rounded border border-positive bg-panel px-3 py-1 font-mono text-xs text-positive transition hover:bg-blue-tint"
                  >
                    View <ArrowUpRight size={12} />
                  </Link>
                </div>
              </div>
            )}

            <Action wide href="/radar">Go to Radar</Action>
            <Action quiet wide href="/portfolio">Portfolio</Action>
          </div>
        ) : null}
      </Sheet>
    </div>
  );
}
