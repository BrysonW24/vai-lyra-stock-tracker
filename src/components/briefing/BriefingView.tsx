'use client';

import Link from 'next/link';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { ChevronDown, ChevronUp, ExternalLink } from 'lucide-react';
import { BRIEFING_THEME_STYLE, briefingAgeLabel, briefingDayLabel, briefingHasStopped, briefingSections, type Briefing, type BriefingItem } from '@/lib/briefing';
import { onDemoTour } from '@/lib/account-save';
import { Sentences } from '@/components/Sentences';
import type { BriefingBook } from '@/lib/updates/book';
import { itemSymbols, personalise } from '@/lib/updates/personalise';
import { useCompanySizes } from '@/lib/updates/use-company-sizes';
import { loadDeviceProfile } from '@/lib/preferences/device';
import { normaliseProfile, type CapTier } from '@/lib/preferences/profile';
import { writtenBy } from '@/lib/updates/view';
import { pageTitleClass, panelClass, panelSoftClass, tagPillClass } from '@/lib/ui';
import { useDeviceSymbols } from '@/components/briefing/useDeviceSymbols';

interface BriefingViewProps {
  briefings: Briefing[];
  source: 'live' | 'none';
  book?: BriefingBook;
}

/** The symbols to order by for this reader. Empty when there is no book. */
export function useBookSymbols(book: BriefingBook = { mode: 'none' }): string[] {
  const device = useDeviceSymbols(book.mode === 'device');
  if (book.mode === 'account') return book.symbols;
  return book.mode === 'device' ? device : [];
}

/** Account choices belong to the account, even on a fresh device with no local profile. */
export function useBriefingCapTiers(mode: BriefingBook['mode']): CapTier[] {
  const [capTiers, setCapTiers] = useState<CapTier[]>([]);
  useEffect(() => {
    if (mode === 'device') {
      setCapTiers(loadDeviceProfile().capTiers);
      return;
    }
    setCapTiers([]);
    // The read-only demo has no session: asking would only be refused.
    if (mode !== 'account' || onDemoTour()) return;
    let active = true;
    fetch('/api/preferences', { cache: 'no-store' })
      .then(async (response) => response.ok ? response.json() : null)
      .then((body: { ok?: boolean; profile?: unknown } | null) => {
        if (active && body?.ok) setCapTiers(normaliseProfile(body.profile).capTiers);
      })
      .catch(() => undefined);
    return () => { active = false; };
  }, [mode]);
  return capTiers;
}

const MODEL_NAMES: Record<string, string> = {
  'claude-opus-5-5': 'Claude Opus 5.5',
  'claude-sonnet-5-5': 'Claude Sonnet 5.5',
  'claude-fable-5-1': 'Claude Fable 5.1',
};

/** A small link is still a 44px target on a phone or under a finger. */
const linkTarget = 'max-md:inline-flex max-md:min-h-11 max-md:min-w-11 max-md:items-center [@media(pointer:coarse)]:inline-flex [@media(pointer:coarse)]:min-h-11 [@media(pointer:coarse)]:min-w-11 [@media(pointer:coarse)]:items-center';

/** The same 44px for a link inside a sentence: the height comes from padding, so the line does not move. */
const inSentenceTarget =
  'max-md:inline-block max-md:min-w-11 max-md:py-[calc((44px-1lh)/2)] max-md:-my-[calc((44px-1lh)/2)] [@media(pointer:coarse)]:inline-block [@media(pointer:coarse)]:min-w-11 [@media(pointer:coarse)]:py-[calc((44px-1lh)/2)] [@media(pointer:coarse)]:-my-[calc((44px-1lh)/2)]';

function ItemCard({ item }: { item: BriefingItem }) {
  const style = BRIEFING_THEME_STYLE[item.theme];
  return (
    <article className={`${panelClass} space-y-2 p-3`}>
      <header className="flex flex-wrap items-center gap-2">
        <span className="text-base leading-none" aria-hidden="true">
          {style.emoji}
        </span>
        <h4 className="text-sm font-semibold text-ink">{item.headline}</h4>
        {/* The theme pill opens the theme's own page - the briefing's spine is the app's. */}
        {item.theme === 'other' ? (
          <span className={tagPillClass}>{style.label}</span>
        ) : (
          <Link href={`/themes/${item.theme}`} className={`${tagPillClass} ${linkTarget}`}>
            {style.label}
          </Link>
        )}
        {!item.listed && <span className={tagPillClass}>private</span>}
        {item.catchUp && <span className={tagPillClass}>catch-up</span>}
        {item.lyraSymbols.map((symbol) => (
          // Not prefetched: the same card is listed under Your book, ordered by the reader's own names.
          <Link prefetch={false} key={symbol} href={`/tickers/${symbol}`} className={`${tagPillClass} font-mono ${linkTarget}`}>
            {symbol}
          </Link>
        ))}
      </header>
      {item.lead && <p className="text-sm font-semibold text-ink">{item.lead}</p>}
      <p className="text-sm text-ink">{item.whatHappened}</p>
      <dl className="space-y-1 text-xs text-ink-muted">
        <div>
          <dt className="inline font-semibold text-ink-soft">Why it matters: </dt>
          <dd className="inline">{item.whyItMatters}</dd>
        </div>
        <div>
          <dt className="inline font-semibold text-ink-soft">Risks: </dt>
          <dd className="inline">{item.risks}</dd>
        </div>
        {item.notDisclosed && (
          <div>
            <dt className="inline font-semibold text-ink-soft">Not disclosed: </dt>
            <dd className="inline">{item.notDisclosed}</dd>
          </div>
        )}
      </dl>
      <p className="flex flex-wrap gap-x-3 gap-y-1 text-xs">
        {item.sources.map((source) => (
          <a
            key={source.url}
            href={source.url}
            target="_blank"
            rel="noopener noreferrer"
            className={`inline-flex items-center gap-1 text-accent underline-offset-2 hover:underline ${linkTarget}`}
          >
            {source.label}
            <ExternalLink className="h-3 w-3" aria-hidden="true" />
          </a>
        ))}
      </p>
    </article>
  );
}

/** Who wrote a briefing and from what, in a reader's words. */
function provenance(briefing: Briefing): string {
  const count = `${briefing.items.length} item${briefing.items.length === 1 ? '' : 's'}, each checked against the source it was taken from`;
  const removed = briefing.removed > 0 ? ` (${briefing.removed} removed by those checks)` : '';
  if (briefing.provider) {
    // The free briefing: an open model wrote each item from one page Lyra's own job opened.
    const writer = ` ${writtenBy(briefing.model ?? '', briefing.provider ?? '')}`;
    const pages = briefing.pagesOpened > 0 ? `, from ${briefing.pagesOpened} page${briefing.pagesOpened === 1 ? '' : 's'} Lyra opened itself` : '';
    return `${count}${removed}.${writer}${pages}.`;
  }
  const model = MODEL_NAMES[briefing.model] ?? briefing.model;
  const research = model ? ` Researched by ${model}${briefing.searches > 0 ? ` with ${briefing.searches} searches and ${briefing.pagesOpened} pages opened` : ''}.` : '';
  return `${count}${removed}.${research}`;
}

/**
 * One evening's briefing. With a book, the items that touch it come first under "Your book" - the
 * same order the reader's Telegram or email copy uses (src/lib/updates/personalise.ts mirrors the
 * worker's) - and the rest follow in their sections.
 */
export function BriefingBody({ briefing, symbols = [], capTiers = [] }: { briefing: Briefing; symbols?: string[]; capTiers?: CapTier[] }) {
  // The account choice, or the Solo device choice, orders items inside each group.
  const itemSymbolList = useMemo(() => briefing.items.flatMap((item) => [...itemSymbols(item)]), [briefing]);
  const sizeOf = useCompanySizes(itemSymbolList, capTiers.length > 0);
  const personal = personalise(briefing.items, { holdings: symbols, topics: [], capTiers, sizeOf });
  const book = symbols.length > 0 || personal.sizeMatched > 0 ? personal : null;
  const mine = personal.holdingsItems;
  const rest = { ...briefing, items: personal.topicItems };
  // A desk whose only items moved up to "Your book" says so, rather than "nothing new tonight".
  const sections = briefingSections(rest).map((section) =>
    section.kind === 'desk' && section.items.length === 0 && mine.some((item) => item.desk === section.id) ? { ...section, note: 'Covered under Your book above.' } : section,
  );
  return (
    <div className="space-y-2">
      <p className="text-xs text-ink-muted">{provenance(briefing)}</p>
      {book && <p className="text-xs text-ink-soft">{book.note}</p>}
      {mine.length > 0 && (
        <section className="space-y-2">
          <h3 className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.14em] text-ink-soft">
            <span aria-hidden="true">📌</span>
            Your book
          </h3>
          {mine.map((item) => (
            <ItemCard key={`${briefing.date}:mine:${item.headline}`} item={item} />
          ))}
        </section>
      )}
      {/* A section per theme with items, in the briefing's order, then every standing desk - its
          items or its one-line note - the same grouping every subscriber's copy uses. */}
      {sections.map((section) => (
        <section key={`${briefing.date}:${section.kind}:${section.id}`} className="space-y-2">
          <h3 className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.14em] text-ink-soft">
            <span aria-hidden="true">{section.emoji}</span>
            {section.kind === 'theme' && section.id !== 'other' ? (
              <Link href={`/themes/${section.id}`} className={`hover:underline ${linkTarget}`}>
                {section.label}
              </Link>
            ) : (
              section.label
            )}
          </h3>
          {section.items.map((item) => (
            <ItemCard key={`${briefing.date}:${item.headline}`} item={item} />
          ))}
          {section.items.length === 0 && <p className={`${panelSoftClass} p-3 text-xs text-ink-muted`}>{section.note}</p>}
        </section>
      ))}
      {/* The evening's fact, from Lyra's own facts library - each entry carries the page it was
          checked against (content/finance-facts.jsonl). */}
      {briefing.funFact && (
        <p className={`${panelSoftClass} p-3 text-xs text-ink-muted`}>
          <span aria-hidden="true">💡 </span>
          <span className="font-semibold text-ink-soft">Fun fact: </span>
          {briefing.funFact.text}{' '}
          <a href={briefing.funFact.url} target="_blank" rel="noopener noreferrer" className={`inline-flex items-center gap-1 text-accent underline-offset-2 hover:underline ${linkTarget}`}>
            {briefing.funFact.source}
            <ExternalLink className="h-3 w-3" aria-hidden="true" />
          </a>
        </p>
      )}
    </div>
  );
}

/**
 * Said when there is no briefing, or the newest is so old that none is coming: what it is, that it is
 * not running, and what there is to read instead. `instead` is the second half, which depends on the
 * screen.
 */
export function BriefingNotRunning({ lastDate, instead }: { lastDate?: string; instead: ReactNode }) {
  const [stopped, setStopped] = useState(!lastDate);
  useEffect(() => setStopped(!lastDate || briefingHasStopped(lastDate, Date.now())), [lastDate]);
  if (!stopped) return null;
  return (
    <div className={`${panelClass} space-y-1 p-4 text-sm text-ink-muted`}>
      <p>The evening briefing is a short round-up of AI news for investors, each item linked to the page it came from.</p>
      <p className="font-semibold text-ink">
        {lastDate ? `No newer checked briefing is available - the last one is from ${briefingDayLabel(lastDate)}.` : 'No checked briefing has been published yet.'}
      </p>
      <p>An edition appears only when at least one source-backed item passes Lyra&apos;s checks.</p>
      <p>{instead}</p>
    </div>
  );
}

/** "3 days old" beside a briefing's date, so an old one never reads as this evening's. */
export function BriefingAge({ date }: { date: string }) {
  // Read after mount: the server and the reader can be on different sides of midnight.
  const [label, setLabel] = useState<string | null>(null);
  useEffect(() => setLabel(briefingAgeLabel(date, Date.now())), [date]);
  return label ? <span className="text-xs font-normal text-pending"> · {label}</span> : null;
}

/**
 * BriefingView - tonight's briefing in full, earlier evenings folded behind their dates.
 */
export function BriefingView({ briefings, source, book }: BriefingViewProps) {
  const [openDate, setOpenDate] = useState<string | null>(null);
  const symbols = useBookSymbols(book);
  const capTiers = useBriefingCapTiers(book?.mode ?? 'none');
  const [latest, ...earlier] = briefings;

  return (
    <section className="space-y-3">
      <header className="space-y-1">
        <h1 className={pageTitleClass}>AI Briefing</h1>
        <p className="text-xs text-ink-muted">
          <Sentences
            plain
            headline="What moved in AI for investors - model releases, AI-related deals and listings, infrastructure, emerging companies - from public news pages, checked against them."
            lines={['Research, not advice.']}
          />
        </p>
      </header>

      <BriefingNotRunning
        lastDate={latest?.date}
        instead={
          <>
            Instead,{' '}
            <a href="/updates" className={`text-blue-info hover:underline ${inSentenceTarget}`}>
              Updates
            </a>{' '}
            has the market read and how markets stand.
          </>
        }
      />

      {source === 'none' || !latest ? null : (
        <>
          <div className="space-y-2">
            <h2 className="text-sm font-semibold text-ink">
              {briefingDayLabel(latest.date)}
              <BriefingAge date={latest.date} />
            </h2>
            <BriefingBody briefing={latest} symbols={symbols} capTiers={capTiers} />
          </div>

          {earlier.length > 0 && (
            <div className="space-y-2">
              <h2 className="text-xs font-semibold uppercase tracking-wide text-ink-muted">Earlier</h2>
              {earlier.map((briefing) => {
                const open = openDate === briefing.date;
                return (
                  <div key={briefing.date} className={`${panelSoftClass} p-3`}>
                    <button
                      type="button"
                      onClick={() => setOpenDate(open ? null : briefing.date)}
                      className="flex w-full items-center justify-between text-left text-sm text-ink"
                      aria-expanded={open}
                    >
                      <span>
                        {briefingDayLabel(briefing.date)} · {briefing.items.length} item{briefing.items.length === 1 ? '' : 's'}
                      </span>
                      {open ? <ChevronUp className="h-4 w-4" aria-hidden="true" /> : <ChevronDown className="h-4 w-4" aria-hidden="true" />}
                    </button>
                    {open && (
                      <div className="pt-2">
                        <BriefingBody briefing={briefing} symbols={symbols} capTiers={capTiers} />
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </>
      )}
    </section>
  );
}
