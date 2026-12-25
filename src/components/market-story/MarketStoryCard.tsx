'use client';

import { Action, ListCard, Notice, Tag, TextAction } from '@/components/ScreenKit';
import { SimpleSection } from '@/components/simple/SimpleSection';
import Link from 'next/link';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { ChevronRight, Newspaper, RotateCw, Sparkles } from 'lucide-react';
import { ScoreLabel } from '@/components/track-record/ScoreLabel';
import { composeStory, noteText } from '@/lib/market-story/compose';
import { formatInZone } from '@/lib/market-story/zone';
import { figuresSession } from '@/lib/market-story/figure-day';
import { sessionLine, type StoryPayload } from '@/lib/market-story/load';
import type { Beat, Fact, FactSource, Story } from '@/lib/market-story/types';
import { loadLocalHoldings } from '@/lib/local-portfolio';
import { loadLocalWatchlist } from '@/lib/local-watchlist';

const BEAT_TITLES: Record<Beat, string> = {
  moved: 'What moved',
  why: 'Why',
  agree: 'Where sources agree',
  yours: 'Your names',
  next: 'What is next',
};

/** What a beat says when the source behind it has nothing: plain, never a guess. */
const EMPTY_BY_BEAT: Record<Beat, string> = {
  moved: 'No market snapshot read yet.',
  why: 'No company events read yet.',
  agree: 'No names or themes where several independent sources agree yet.',
  yours: 'Nothing on your names yet - add holdings or a watchlist to see them here.',
  next: 'Nothing dated in the next two weeks for your names.',
};

const isWeb = (url: string): boolean => /^https?:\/\//i.test(url);

/* ---------------------------------------------------------------------------
 * The full page, as market-story.html draws it: one card per part, one row per fact, the fact first
 * and "source · read time" as the muted second line. A row with one source is a link as a whole.
 * ------------------------------------------------------------------------- */

const ROW = 'flex min-h-[44px] items-center gap-3 border-t border-line py-[10px] first:border-t-0';

/** "Yahoo Finance · Read Thu, 17 Dec, 3:21 pm" for one source. */
function sourceWords(source: FactSource, fact: Fact, timeZone: string): string {
  const at = source.readAt ?? fact.observedAt;
  const parts = [source.name];
  if (source.publishedAt) parts.push(`Published ${formatInZone(source.publishedAt, timeZone)}`);
  if (at) parts.push(`Read ${formatInZone(at, timeZone)}`);
  return parts.join(' \u00b7 ');
}

function RowWords({ text, second }: { text: string; second: ReactNode }) {
  return (
    <span className="min-w-0 flex-1">
      <span className="block text-body font-semibold leading-snug text-ink">{text}</span>
      <span className="mt-[2px] block text-xs text-ink-3">{second}</span>
    </span>
  );
}

const CHEVRON = <ChevronRight aria-hidden size={16} strokeWidth={1.75} className="shrink-0 text-ink-3" />;

function FactRow({ fact, timeZone }: { fact: Fact; timeZone: string }) {
  const sources = [fact.source, ...(fact.moreSources ?? [])];
  const [only] = sources;
  // One source with a page: the whole row opens it.
  if (sources.length === 1 && only?.url) {
    const words = <RowWords text={fact.text} second={sourceWords(only, fact, timeZone)} />;
    return (
      <li>
        {isWeb(only.url) ? (
          <a href={only.url} target="_blank" rel="noopener noreferrer" className={`${ROW} min-h-[44px]`}>
            {words}
            {CHEVRON}
          </a>
        ) : (
          <Link href={only.url} className={`${ROW} min-h-[44px]`}>
            {words}
            {CHEVRON}
          </Link>
        )}
      </li>
    );
  }
  // Several sources (a crossover) or none with a page: each source is its own link on the second line.
  return (
    <li className={ROW}>
      <RowWords
        text={fact.text}
        second={sources.map((source) => (
          <span key={`${source.name}|${source.url ?? ''}`} className="block">
            {source.url ? (
              <a
                href={source.url}
                {...(isWeb(source.url) ? { target: '_blank', rel: 'noopener noreferrer' } : {})}
                className="inline-flex min-h-[44px] items-center text-blue-info underline underline-offset-2"
              >
                {sourceWords(source, fact, timeZone)}
              </a>
            ) : (
              sourceWords(source, fact, timeZone)
            )}
          </span>
        ))}
      />
    </li>
  );
}

function BeatCard({ beat, story }: { beat: Story['beats'][number]; story: Story }) {
  const title = BEAT_TITLES[beat.beat];
  return (
    <ListCard title={title}>
      {beat.facts.length === 0 ? (
        <li className="py-[10px] text-sub text-ink-3">{beat.beat === 'agree' ? beat.emptyNote : EMPTY_BY_BEAT[beat.beat]}</li>
      ) : (
        beat.facts.map((fact) => <FactRow key={fact.id} fact={fact} timeZone={story.timeZone} />)
      )}
    </ListCard>
  );
}

/** Lines of the story on Home: the first in the story's own order, the rest on /story. */
export const STORY_LINES_ON_HOME = 2;

/** The session the story's figures are from: its date once it has closed, and that it is still open until then. */
function toldDay(snapshot: StoryPayload['snapshot']): string | undefined {
  const session = figuresSession(snapshot);
  return session ? sessionLine(session.closed ? { date: session.date } : session) : undefined;
}

type Loaded = { state: 'loading' } | { state: 'error' } | { state: 'ready'; payload: StoryPayload; timeZone: string; held: string[]; watched: string[] };
type Explained = { lines: Array<Fact & { authored: boolean }>; timeZone: string };

/**
 * The market story, drawn from stored facts only (row 527): no model, no secret. Each line names its
 * source with a link back to the origin and the time it was read, in the reader's own day and zone.
 * A beat with nothing behind it says so. `full` is the /story page; otherwise the Today card.
 */
export function MarketStoryCard({ full = false }: { full?: boolean }) {
  const [attempt, setAttempt] = useState(0);
  const [loaded, setLoaded] = useState<Loaded>({ state: 'loading' });
  const [explained, setExplained] = useState<Explained | null>(null);
  const [explaining, setExplaining] = useState(false);
  const [explainFailed, setExplainFailed] = useState(false);

  useEffect(() => {
    let live = true;
    (async () => {
      try {
        const res = await fetch('/api/market-story', { cache: 'no-store' });
        if (!res.ok) throw new Error(String(res.status));
        const payload = (await res.json()) as StoryPayload;
        const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'Australia/Sydney';
        // Solo keeps the book on the device: it is read here and never sent anywhere.
        const solo = payload.mode === 'solo';
        const held = solo ? loadLocalHoldings().map((h) => h.symbol.toUpperCase()) : payload.held;
        const watched = solo ? loadLocalWatchlist().map((w) => w.symbol.toUpperCase()) : payload.watched;
        if (live) setLoaded({ state: 'ready', payload, timeZone, held, watched });
      } catch {
        if (live) setLoaded({ state: 'error' });
      }
    })();
    return () => {
      live = false;
    };
  }, [attempt]);

  const story = useMemo<Story | null>(() => {
    if (loaded.state !== 'ready') return null;
    const { payload, timeZone, held, watched } = loaded;
    return composeStory({ ...payload, solo: payload.mode === 'solo', now: new Date(payload.now), timeZone, held, watched });
  }, [loaded]);

  const explain = async () => {
    if (loaded.state !== 'ready' || explaining) return;
    setExplaining(true);
    setExplainFailed(false);
    try {
      const response = await fetch('/api/ai/market-story', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ asked: true, timeZone: loaded.timeZone }),
      });
      const result = await response.json() as { ok?: boolean; lines?: Array<Fact & { authored: boolean }>; timeZone?: string };
      if (!result.ok || !Array.isArray(result.lines) || !result.timeZone) throw new Error('unavailable');
      setExplained({ lines: result.lines, timeZone: result.timeZone });
    } catch {
      setExplainFailed(true);
    } finally {
      setExplaining(false);
    }
  };

  if (full) {
    const retry = () => {
      setLoaded({ state: 'loading' });
      setAttempt((value) => value + 1);
    };
    return (
      <div className="space-y-3">
        <h2 id="market-story-title" className="sr-only">Today in the market</h2>
        {loaded.state === 'loading' && <p role="status" className="py-3 text-sub text-ink-3">Reading what Lyra has stored...</p>}
        {loaded.state === 'error' && (
          <div className="terminal-panel grid justify-items-center gap-3 rounded-panel px-4 py-8 text-center" role="status">
            <p className="text-sub text-ink-2">
              <b className="block text-body font-semibold text-ink">The story could not be read just now.</b>{' '}
              <span className="block">Nothing is shown rather than a guess.</span>
            </p>
            <Action onClick={retry}>
              <RotateCw aria-hidden size={16} strokeWidth={1.75} />
              Try again
            </Action>
          </div>
        )}
        {story && (
          <>
            {explained && (
              <section aria-label="Checked model explanation" className="terminal-panel rounded-panel px-4 py-3">
                <Tag>Checked explanation</Tag>
                <ul className="mt-2">
                  {explained.lines.map((fact) => (
                    <li key={fact.id} className="py-[6px]">
                      <p className="text-body leading-snug text-ink">{fact.text}</p>
                      {fact.source.url ? (
                        <Link href={fact.source.url} className="inline-flex min-h-[44px] items-center text-xs text-ink-3 underline underline-offset-2">
                          {fact.source.name}
                        </Link>
                      ) : (
                        <p className="text-xs text-ink-3">{fact.source.name}</p>
                      )}
                    </li>
                  ))}
                </ul>
                <p className="mt-1 text-xs text-ink-3">Your holdings and watchlist were not sent</p>
              </section>
            )}
            {explainFailed && <Notice headline="No checked explanation right now." lines={['The sourced story is still here.']} />}
            {!story.enough && <Notice headline="Not enough is stored yet to tell the day." lines={['Here is what there is.']} />}
            {story.beats.map((beat) => (
              <BeatCard key={beat.beat} beat={beat} story={story} />
            ))}
            {/* Your names are told by their score. On Home the line is in the page's foot. */}
            {story.beats.some((beat) => beat.facts.some((fact) => fact.kind === 'name_read' && typeof fact.values.score === 'number')) && <ScoreLabel />}
            {story.notes.map((note) => (
              <p key={note} className="text-xs text-ink-2">{note}</p>
            ))}
            {story.enough && !explained && (
              // After the facts, so the facts read first. Said before the tap: the reader's book is never sent.
              <div className="space-y-1">
                <Action block onClick={explain} disabled={explaining}>
                  <Sparkles aria-hidden size={16} strokeWidth={1.75} />
                  {explaining ? 'Checking the explanation...' : 'Explain these facts'}
                </Action>
                <p className="text-center text-xs text-ink-3">Your holdings and watchlist are not sent to the model.</p>
              </div>
            )}
            {/* The kit's source line, with the link at the 44px floor every link on this page keeps. */}
            <p className="text-xs leading-relaxed text-ink-3">
              Every line is a stored fact with its source, times in {story.timeZone} · {'Research,\u00a0not\u00a0advice'} ·{' '}
              <Link href="/account/how-it-works" className="inline-flex min-h-[44px] items-center text-blue-info underline underline-offset-2 hover:text-ink">
                How it works
              </Link>
            </p>
          </>
        )}
      </div>
    );
  }

  // Home, as home-widgets-markets.html draws it: the session's date, two sentences and the arrow to the full
  // story. Each line's source and read time, every beat, how many headlines were read and the explanation are
  // on /story. News that could not be read stays said here: without it two lines would pass as the whole day.
  const retry = () => {
    setLoaded({ state: 'loading' });
    setAttempt((value) => value + 1);
  };
  const lines = story && story.enough ? story.beats.flatMap((beat) => beat.facts).slice(0, STORY_LINES_ON_HOME) : [];
  const gaps = loaded.state === 'ready' ? (loaded.payload.newsNotes ?? []).filter((note) => note.kind !== 'cut').map((note) => noteText(note, loaded.timeZone)) : [];
  const sub =
    loaded.state === 'loading'
      ? 'Reading what Lyra has stored'
      : loaded.state === 'error'
        ? 'The story could not be read just now'
        : story && !story.enough
          ? 'No story yet today'
          : loaded.state === 'ready'
            ? toldDay(loaded.payload.snapshot)
            : undefined;
  return (
    <SimpleSection title="Today's market story" icon={Newspaper} group="discover" sub={sub} href="/story" linkLabel="Open the full story">
      {loaded.state === 'error' ? (
        <div role="status">
          <TextAction label="Try again" onClick={retry} />
        </div>
      ) : lines.length > 0 || gaps.length > 0 ? (
        <>
          {lines.map((fact) => (
            <p key={fact.id} data-story-line className="text-body leading-snug text-ink">{fact.text}</p>
          ))}
          {[...new Set(gaps)].map((note) => (
            <p key={note} className="mt-[4px] text-xs text-ink-2">{note}</p>
          ))}
        </>
      ) : null}
    </SimpleSection>
  );
}
