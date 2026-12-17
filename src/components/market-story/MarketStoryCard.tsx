'use client';

import { Action, ListCard, Notice, Tag } from '@/components/ScreenKit';
import Link from 'next/link';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { ArrowUpRight, ChevronRight, RotateCw, Sparkles } from 'lucide-react';
import { composeStory, sourcesLine } from '@/lib/market-story/compose';
import { formatInZone } from '@/lib/market-story/zone';
import type { StoryPayload } from '@/lib/market-story/load';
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

/** A highlighted link back to the origin, as big as a thumb. In-app paths stay in the app. */
function SourceLink({ source }: { source: FactSource }) {
  const cls = 'inline-flex min-h-[44px] items-center gap-1 rounded px-1 text-xs font-semibold text-accent underline underline-offset-2 hover:bg-accent/10';
  if (!source.url) return <span className="inline-flex min-h-[44px] items-center px-1 text-xs text-ink-2">{source.name}</span>;
  if (isWeb(source.url)) {
    return (
      <a href={source.url} target="_blank" rel="noopener noreferrer" className={cls}>
        {source.name} <ArrowUpRight size={12} aria-hidden />
      </a>
    );
  }
  return (
    <Link href={source.url} className={cls}>
      {source.name} <ArrowUpRight size={12} aria-hidden />
    </Link>
  );
}

function FactLine({ fact, timeZone }: { fact: Fact & { authored?: boolean }; timeZone: string }) {
  const sources = [fact.source, ...(fact.moreSources ?? [])];
  return (
    <li className="border-t border-line py-2 first:border-t-0">
      <p className="text-sm leading-relaxed text-ink">{fact.text}</p>
      <p className="mt-0.5 flex flex-wrap items-center gap-x-1 text-xs text-ink-3">
        {fact.authored && <span>Checked model wording.</span>}
        <span>Source:</span>
        {sources.map((s) => (
          <span key={`${s.name}|${s.url ?? ''}`} className="inline-flex max-w-full flex-wrap items-center gap-x-1">
            <SourceLink source={s} />
            {s.publishedAt && <span>Published {formatInZone(s.publishedAt, timeZone)}</span>}
            {s.readAt && <span>Read {formatInZone(s.readAt, timeZone)}</span>}
          </span>
        ))}
        {!sources.some((s) => s.readAt) && <span>Read {formatInZone(fact.observedAt, timeZone)}</span>}
      </p>
    </li>
  );
}

function BeatBlock({ beat, story }: { beat: Story['beats'][number]; story: Story }) {
  return (
    <section aria-labelledby={`story-${beat.beat}`} className="rounded-cell border border-line px-3 py-2">
      <h3 id={`story-${beat.beat}`} className="text-xs font-semibold uppercase tracking-[0.12em] text-ink-2">
        {BEAT_TITLES[beat.beat]}
      </h3>
      {beat.facts.length === 0 ? (
        <p className="py-2 text-sm text-ink-3">{beat.beat === 'agree' ? beat.emptyNote : EMPTY_BY_BEAT[beat.beat]}</p>
      ) : (
        <ul>
          {beat.facts.map((fact) => (
            <FactLine key={fact.id} fact={fact} timeZone={story.timeZone} />
          ))}
        </ul>
      )}
    </section>
  );
}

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

  return (
    <section aria-labelledby="market-story-title" className="terminal-panel rounded-panel p-4">
      <h2 id="market-story-title" className="text-body font-semibold text-ink">
        Today in the market
      </h2>
      <p className="mt-0.5 text-xs text-ink-3">Every default line is a stored fact with its source. The optional explanation uses only checked facts.</p>

      {loaded.state === 'loading' && <p className="py-3 text-sm text-ink-3">Reading what Lyra has stored...</p>}
      {loaded.state === 'error' && (
        <div role="status">
          <p className="py-3 text-sm text-ink-3">The story could not be read just now. Nothing is shown rather than a guess.</p>
          <Action quiet wide onClick={() => { setLoaded({ state: 'loading' }); setAttempt((value) => value + 1); }}>Retry market story</Action>
        </div>
      )}

      {story && (
        <div className="mt-2 space-y-2">
          {!story.enough && <p className="text-sm text-ink-2">Not enough is stored yet to tell the day as a story. What is there, and what is missing:</p>}
          {story.beats.map((beat) => (
            <BeatBlock key={beat.beat} beat={beat} story={story} />
          ))}
          {story.notes.map((note) => (
            <p key={note} className="text-xs text-ink-2">{note}</p>
          ))}
          {story.sourceCount > 0 && <p className="text-xs text-ink-3">{sourcesLine(story)}</p>}
          <p className="text-xs text-ink-3">Times are in your time zone ({story.timeZone}).</p>
        </div>
      )}

      <Link href="/story" className="mt-2 inline-flex min-h-[44px] items-center gap-1 text-xs font-semibold text-accent underline underline-offset-2">
        Open the full story <ArrowUpRight size={12} aria-hidden />
      </Link>
    </section>
  );
}
