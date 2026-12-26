'use client';

import Link from 'next/link';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { ChevronDown, ChevronUp, ExternalLink, Newspaper } from 'lucide-react';
import { briefingAgeLabel, briefingDayLabel, briefingHasStopped, briefingSections, itemStyle, storyId, type Briefing, type BriefingItem } from '@/lib/briefing';
import { onDemoTour } from '@/lib/account-save';
import type { BriefingBook } from '@/lib/updates/book';
import { itemSymbols, personalise } from '@/lib/updates/personalise';
import { useCompanySizes } from '@/lib/updates/use-company-sizes';
import { loadDeviceProfile } from '@/lib/preferences/device';
import { normaliseProfile, type CapTier } from '@/lib/preferences/profile';
import { writtenBy } from '@/lib/updates/view';
import { Chips, OpeningRow, PageHeader } from '@/components/ScreenKitForms';
import { Action, GroupLabel, HeadlineFigure, IconTile, ListCard, Notice, SourceLine } from '@/components/ScreenKit';
import { Sentences } from '@/components/Sentences';
import { TickerLogo } from '@/components/TickerLogo';
import { panelClass, panelSoftClass, tagPillClass } from '@/lib/ui';
import { useBookSymbols } from '@/components/briefing/useDeviceSymbols';
import { STORY_TOP_ROOM } from './story-top-room';
import { holdInView } from '@/components/hold-in-view';
export { useBookSymbols } from '@/components/briefing/useDeviceSymbols';

/** A company Lyra follows, as the reader's list names it. */
export type BriefingCompany = { name: string; industry: string };

interface BriefingViewProps {
  briefings: Briefing[];
  source: 'live' | 'none';
  /** A source did not answer: what was found, if anything, may not be the newest. */
  failed?: boolean;
  /** The companies Lyra follows among the editions' names, by symbol. */
  companies?: Record<string, BriefingCompany>;
  book?: BriefingBook;
  /** The story a headline elsewhere asked for (storyId): it opens, wherever it is, and the page goes to it. */
  story?: string;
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

/** The model's name as a reader knows it, never its id: a Claude model without a name here is just Claude. */
const researcher = (model: string) => MODEL_NAMES[model] ?? (model.startsWith('claude') ? 'Claude' : '');

/** A small link is still a 44px target on a phone or under a finger, and 28px at the least with a mouse. */
const linkTarget = 'inline-flex min-h-7 items-center max-md:inline-flex max-md:min-h-11 max-md:min-w-11 max-md:items-center [@media(pointer:coarse)]:inline-flex [@media(pointer:coarse)]:min-h-11 [@media(pointer:coarse)]:min-w-11 [@media(pointer:coarse)]:items-center';

/** A name's page link. Not prefetched: the same card is listed under Your book, ordered by the reader's own names. */
function SymbolLinks({ symbols, className }: { symbols: string[]; className: string }) {
  return (
    <>
      {symbols.map((symbol) => (
        <Link prefetch={false} key={symbol} href={`/tickers/${symbol}`} className={className}>
          {symbol}
        </Link>
      ))}
    </>
  );
}

function ItemCard({ item }: { item: BriefingItem }) {
  const style = itemStyle(item);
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
        {item.catchUp && <span className={tagPillClass}>catch-up</span>}
        <SymbolLinks symbols={item.lyraSymbols} className={`${tagPillClass} font-mono ${linkTarget}`} />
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
    const writer = ` ${writtenBy(briefing.provider)}`;
    const pages = briefing.pagesOpened > 0 ? `, from ${briefing.pagesOpened} page${briefing.pagesOpened === 1 ? '' : 's'} Lyra opened itself` : '';
    return `${count}${removed}.${writer}${pages}.`;
  }
  const model = researcher(briefing.model);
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

const EARLIER_AT_FIRST = 3;
const EARLIER_STEP = 5;

type Group = { key: string; label: string; items: BriefingItem[] };

/** An edition's items in the order the reader's copy uses: Your book first, then a group per section that has items. */
function editionGroups(briefing: Briefing, symbols: string[], capTiers: CapTier[], sizeOf: ReturnType<typeof useCompanySizes>): Group[] {
  const personal = personalise(briefing.items, { holdings: symbols, topics: [], capTiers, sizeOf });
  const groups: Group[] = [];
  if (personal.holdingsItems.length) groups.push({ key: 'book', label: 'Your book', items: personal.holdingsItems });
  for (const section of briefingSections({ ...briefing, items: personal.topicItems })) {
    if (section.items.length) groups.push({ key: `${section.kind}:${section.id}`, label: section.label, items: section.items });
  }
  return groups;
}

/** A section's chip: a two-part name keeps its first part, as the render's "AI labs" and "IPOs" do. */
export const chipLabel = (label: string) => label.replace(/ and .+$/, '');

const symbolOf = (item: BriefingItem) => item.lyraSymbols[0] ?? item.ticker;

/** The headline's name without the listing its line already gives: "TTM Technologies (Nasdaq: TTMI)" is "TTM Technologies". */
const nameOf = (item: BriefingItem) =>
  item.headline.replace(/\s*\([^():]+:\s*([^()\s]+)\)/g, (listing: string, ticker: string) => (ticker === symbolOf(item) ? '' : listing)).trim() || item.headline;

/** A text's first word, small, without a possessive: "xAI's" is "xai". */
const firstWord = (text: string) => text.trim().split(/[\s'\u2019]/)[0].toLowerCase();

/**
 * A row's bold line. Both writers are told the headline is only the company or the subject and the lead is
 * the sentence, so the row leads with that takeaway; an item stored before there was one keeps its headline.
 * A takeaway that starts mid-sentence ("breaks ground on ...") gets the name in front, unless the small
 * letter is the name's own ("xAI raises ...").
 */
export function rowTitle(item: BriefingItem): string {
  if (!item.lead) return item.headline;
  const name = nameOf(item);
  return /^\p{Ll}/u.test(item.lead) && firstWord(item.lead) !== firstWord(name) ? `${name} ${item.lead}` : item.lead;
}

/**
 * The line under it, as the render's "NBIS · Nebius Group · AI cloud": the ticker, the company as the
 * reader's list names it, and what it does. A company Lyra does not follow keeps the headline's name, and
 * its theme or desk.
 */
export function rowLine(item: BriefingItem, companies: Record<string, BriefingCompany>): string {
  const symbol = symbolOf(item);
  const company = item.lyraSymbols[0] ? companies[item.lyraSymbols[0]] : undefined;
  const style = itemStyle(item);
  // The headline's name comes down here when the takeaway leads; without one the headline is the bold line.
  const name = item.lead && nameOf(item) !== symbol ? nameOf(item) : '';
  // Beside a company from the list it is said only when it is something else that the bold line does not name.
  const other = name && ![company?.name ?? '', rowTitle(item)].some((words) => words.toLowerCase().includes(firstWord(name))) ? name : '';
  const parts = company ? [symbol, company.name, other, company.industry || style.label] : [symbol, name, style.label];
  return [...parts, item.catchUp ? 'catch-up' : ''].filter(Boolean).join(' · ');
}

/**
 * One item as its own card, or a row of one when `nested` in an earlier edition's. The logo opens the
 * company's page; the rest of the row opens the item to what happened, why it matters and the risks, one
 * sentence to a line, then what was not disclosed and where it came from. The risks keep their name, as
 * what was not disclosed does: a bare "Heavy spending on data centres" would read as a plain fact.
 */
function ItemRow({ item, companies, nested, open, arrived, onToggle }: {
  item: BriefingItem;
  companies: Record<string, BriefingCompany>;
  nested: boolean;
  open: boolean;
  /** The reader followed this story's own link. */
  arrived: boolean;
  onToggle: () => void;
}) {
  const style = itemStyle(item);
  const [first, ...more] = item.lyraSymbols;
  const row = useRef<HTMLLIElement>(null);
  // Again if the row moves group as the reader's own names load, since that draws it anew. Held there meanwhile: the
  // edition's age is said above it a moment after the page is drawn.
  useEffect(() => {
    if (!arrived || !row.current) return;
    return holdInView(row.current);
  }, [arrived]);
  return (
    <li ref={row} className={`${STORY_TOP_ROOM} ${nested ? 'border-b border-line last:border-b-0' : 'terminal-panel rounded-panel px-4'}`}>
      <div className="flex items-center gap-3">
        {first ? (
          // A 44px tap round a 36px logo: the 8px over comes out of the gap, so its words line up with a tile's.
          <Link prefetch={false} href={`/tickers/${first}`} aria-label={`${first} page`} className="-mr-2 flex min-h-11 min-w-11 shrink-0 items-center">
            <TickerLogo symbol={first} companyName={companies[first]?.name} size={36} drawn />
          </Link>
        ) : (
          <IconTile icon={Newspaper} group="research" row />
        )}
        <button type="button" aria-expanded={open} onClick={onToggle} className="flex min-h-[52px] min-w-0 flex-1 items-center gap-3 py-2 text-left">
          <span className="min-w-0 flex-1">
            {/* Two lines closed, as drawn; the whole of it once open. */}
            <span className={`${open ? 'block' : 'line-clamp-2'} text-body font-semibold leading-[1.3] text-ink`}>{rowTitle(item)}</span>
            <span className="block break-words text-xs text-ink-3">{rowLine(item, companies)}</span>
          </span>
          {open ? <ChevronUp aria-hidden size={16} className="shrink-0 text-ink-3" /> : <ChevronDown aria-hidden size={16} className="shrink-0 text-ink-3" />}
        </button>
      </div>
      {open && (
        <div className="space-y-1 pb-3 text-sub leading-snug text-ink-2">
          <p><Sentences plain headline={item.whatHappened} lines={[item.whyItMatters, item.risks ? `Risks: ${item.risks}` : ''].filter(Boolean)} /></p>
          {item.notDisclosed && <p>Not disclosed: {item.notDisclosed}</p>}
          {(item.theme !== 'other' || more.length > 0) && (
            <p className="flex flex-wrap gap-x-3">
              {item.theme !== 'other' && (
                <Link href={`/themes/${item.theme}`} className={`text-blue-info underline underline-offset-2 ${linkTarget}`}>{style.label} theme</Link>
              )}
              <SymbolLinks symbols={more} className={`font-mono text-blue-info underline underline-offset-2 ${linkTarget}`} />
            </p>
          )}
          <p className="flex flex-wrap gap-x-3">
            {item.sources.map((source) => (
              <a key={source.url} href={source.url} target="_blank" rel="noopener noreferrer"
                className={`inline-flex items-center gap-1 text-blue-info underline underline-offset-2 ${linkTarget}`}>
                {source.label}
                <ExternalLink className="h-3 w-3" aria-hidden="true" />
              </a>
            ))}
          </p>
        </div>
      )}
    </li>
  );
}

/** Groups of item cards for one edition, filtered by the section chip; rows, not cards, when `nested` in the Earlier card. */
function EditionRows({ briefing, symbols, capTiers, companies, only, story, nested = false }: {
  briefing: Briefing;
  symbols: string[];
  capTiers: CapTier[];
  companies: Record<string, BriefingCompany>;
  only: string;
  story?: string;
  nested?: boolean;
}) {
  const sizeOf = useCompanySizes(useMemo(() => briefing.items.flatMap((item) => [...itemSymbols(item)]), [briefing]), capTiers.length > 0);
  const [openKey, setOpenKey] = useState<string | null>(story ?? null);
  const groups = editionGroups(briefing, symbols, capTiers, sizeOf).filter((group) => only === 'all' || group.key === only);
  const personal = personalise(briefing.items, { holdings: symbols, topics: [], capTiers, sizeOf });
  return (
    <>
      {(symbols.length > 0 || personal.sizeMatched > 0) && <p className="text-xs text-ink-soft">{personal.note}</p>}
      {groups.map((group) => (
        <section key={`${briefing.date}:${group.key}`} className="space-y-2" aria-label={group.label}>
          <GroupLabel>{group.label}</GroupLabel>
          <ul className={nested ? undefined : 'space-y-2'}>
            {group.items.map((item) => {
              const id = storyId(briefing.date, item);
              // Its place in the edition: two items can be on one company, under the same headline.
              return <ItemRow key={briefing.items.indexOf(item)} item={item} companies={companies} nested={nested} open={openKey === id} arrived={story === id} onToggle={() => setOpenKey(openKey === id ? null : id)} />;
            })}
          </ul>
        </section>
      ))}
    </>
  );
}

/**
 * The source line's words, as the render's "16 searches, 6 pages opened": who wrote the edition, then
 * what it read. The render's notes put the model and the search counts here, stored with the edition.
 */
export function researchLine(briefing: Briefing): string | undefined {
  const model = researcher(briefing.model);
  const writer = briefing.provider ? writtenBy(briefing.provider) : model ? `Researched by ${model}` : '';
  const searches = briefing.searches > 0 ? `${briefing.searches} ${briefing.searches === 1 ? 'search' : 'searches'}` : '';
  const pages = briefing.pagesOpened > 0 ? `${briefing.pagesOpened} ${briefing.pagesOpened === 1 ? 'page' : 'pages'} opened` : '';
  return [writer, [searches, pages].filter(Boolean).join(', ')].filter(Boolean).join(' · ') || undefined;
}

/**
 * BriefingView - explore-briefing.html: the edition's age first when it is not tonight's, the count,
 * a chip per section with items, each item its own card, earlier evenings a row each. With no edition,
 * a notice and Updates instead; when the read failed, a notice and Try again, never something stale.
 */
export function BriefingView({ briefings, source, failed = false, companies = {}, book, story }: BriefingViewProps) {
  // The evening whose story was asked for. The newest has no row of its own to open.
  const asked = story ? briefings.find((briefing) => briefing.items.some((item) => storyId(briefing.date, item) === story)) : undefined;
  // The page goes to the story once: the reader's own next tap ends it.
  const [going, setGoing] = useState(asked ? story : undefined);
  const [openDate, setOpenDate] = useState<string | null>(asked?.date ?? null);
  const [only, setOnly] = useState('all');
  const [earlierShown, setEarlierShown] = useState(Math.max(EARLIER_AT_FIRST, asked ? briefings.indexOf(asked) : 0));
  const symbols = useBookSymbols(book);
  const capTiers = useBriefingCapTiers(book?.mode ?? 'none');
  const [latest, ...earlier] = briefings;
  const [age, setAge] = useState<{ words: string; stopped: boolean } | null>(null);
  // Read after mount: the server and the reader can be on different sides of midnight.
  useEffect(() => {
    const now = Date.now();
    const words = latest ? briefingAgeLabel(latest.date, now) : null;
    setAge(latest && words ? { words: `${words.charAt(0).toUpperCase()}${words.slice(1)}.`, stopped: briefingHasStopped(latest.date, now) } : null);
  }, [latest]);
  const sizeOf = useCompanySizes(useMemo(() => (latest ? latest.items.flatMap((item) => [...itemSymbols(item)]) : []), [latest]), capTiers.length > 0);
  const chipGroups = latest ? editionGroups(latest, symbols, capTiers, sizeOf) : [];
  const chosen = chipGroups.some((group) => group.key === only) ? only : 'all';
  const none = source === 'none' || !latest;
  const sub = !none ? `${briefingDayLabel(latest.date)} · evening edition` : failed ? 'Could not load' : 'No edition yet';

  return (
    <section className="space-y-3">
      <PageHeader title="AI Briefing" sub={sub} />
      {none && failed ? (
        <>
          <Notice kind="trouble" headline="This page did not load." lines={['Nothing is shown rather than something out of date.']} />
          <Action quiet wide onClick={() => window.location.reload()}>Try again</Action>
          {/* The render's failed frame ends on this line and the way to How it works. */}
          <SourceLine words="If a last good read is kept, it shows here with its time" />
        </>
      ) : none ? (
        <>
          <Notice headline="No briefing yet." lines={['One appears when an item passes its source check.']} />
          <Action quiet wide href="/updates">Read Updates instead</Action>
          <SourceLine words="An edition needs at least one item checked against its page" />
        </>
      ) : (
        <>
          {/* The age of an edition that is not tonight's comes first, as drawn: amber once it has stopped, blue
              for the usual gap (it runs Tuesday to Saturday, in the evening). When a source did not answer, this
              may not be the last one at all, so its age is not given as if it were. */}
          {age && (failed ? (
            <>
              <Notice kind="caution" headline="A newer briefing may be missing." lines={['Part of this page did not load.', `The newest one that did is ${briefingDayLabel(latest.date)}.`]} />
              <Action quiet wide onClick={() => window.location.reload()}>Try again</Action>
            </>
          ) : (
            <Notice kind={age.stopped ? 'caution' : 'info'} headline={`Last briefing: ${briefingDayLabel(latest.date)}.`} lines={[age.words]} />
          ))}
          {story && !asked && <Notice headline="That story is not in these briefings." lines={['They are the newest ones Lyra holds.']} />}
          <section className="terminal-panel rounded-panel p-4" aria-label="Items in this edition">
            <HeadlineFigure
              label="Items, each checked against its source"
              value={String(latest.items.length)}
              note={latest.removed > 0 ? `From public pages, ${latest.removed} removed by those checks` : 'From public pages'}
            />
          </section>
          {chipGroups.length > 1 && (
            <Chips label="Sections" value={chosen} onChange={(next) => { setGoing(undefined); setOnly(next); }}
              options={[{ value: 'all', label: `All ${latest.items.length}` }, ...chipGroups.map((group) => ({ value: group.key, label: chipLabel(group.label) }))]} />
          )}
          <EditionRows briefing={latest} symbols={symbols} capTiers={capTiers} companies={companies} only={chosen} story={going} />

          {earlier.length > 0 && (
            <>
              <GroupLabel>Earlier</GroupLabel>
              <ListCard label="Earlier editions">
                {earlier.slice(0, earlierShown).map((briefing) => {
                  const open = openDate === briefing.date;
                  return (
                    <li key={briefing.date} className="border-b border-line last:border-b-0">
                      <button type="button" onClick={() => { setGoing(undefined); setOpenDate(open ? null : briefing.date); }} aria-expanded={open}
                        className="flex min-h-[52px] w-full items-center justify-between gap-3 py-2 text-left">
                        <span className="text-body font-semibold text-ink">{briefingDayLabel(briefing.date)}</span>
                        <span className="flex items-center gap-2 text-sub text-ink-2">
                          {briefing.items.length} item{briefing.items.length === 1 ? '' : 's'}
                          {open ? <ChevronUp aria-hidden size={16} className="text-ink-3" /> : <ChevronDown aria-hidden size={16} className="text-ink-3" />}
                        </span>
                      </button>
                      {open && (
                        <div className="space-y-2 pb-3">
                          <EditionRows briefing={briefing} symbols={symbols} capTiers={capTiers} companies={companies} only="all" story={going} nested />
                          <p className="text-xs leading-relaxed text-ink-3">{provenance(briefing)}</p>
                        </div>
                      )}
                    </li>
                  );
                })}
              </ListCard>
              {earlier.length > earlierShown && <Action quiet wide onClick={() => setEarlierShown((n) => n + EARLIER_STEP)}>Show older</Action>}
            </>
          )}
          {/* The render does not draw the evening's fact; it is one tap deeper here, the only page that has it. */}
          {latest.funFact && (
            <ListCard>
              <OpeningRow name="Fun fact">
                <p>{latest.funFact.text}</p>
                <a href={latest.funFact.url} target="_blank" rel="noopener noreferrer" className={`inline-flex items-center gap-1 text-blue-info underline underline-offset-2 ${linkTarget}`}>
                  {latest.funFact.source}
                  <ExternalLink className="h-3 w-3" aria-hidden="true" />
                </a>
              </OpeningRow>
            </ListCard>
          )}
          <SourceLine source={researchLine(latest)} />
        </>
      )}
    </section>
  );
}
