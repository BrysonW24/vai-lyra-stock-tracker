'use client';

import { Action } from '@/components/ScreenKit';
import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { ArrowUpRight } from 'lucide-react';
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

  return (
    <section aria-labelledby="market-story-title" className="terminal-panel rounded-panel p-4">
      <h2 id="market-story-title" className={full ? 'sr-only' : 'text-body font-semibold text-ink'}>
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
          {full && story.enough && (
            <div className="space-y-2">
              <button type="button" onClick={explain} disabled={explaining} className="min-h-[44px] rounded-cell border border-line px-3 text-sm font-semibold text-accent disabled:opacity-60">
                {explaining ? 'Checking the explanation...' : 'Explain these facts with a free model'}
              </button>
              <p className="text-xs text-ink-3">This explanation uses public market facts only. Your holdings and watchlist are not sent to the model.</p>
              {explainFailed && <p className="text-xs text-ink-3">A checked model explanation is unavailable. The sourced story below is still here.</p>}
              {explained && (
                <section aria-label="Checked model explanation" className="rounded-cell border border-line p-3">
                  <h3 className="text-sm font-semibold text-ink">Checked explanation</h3>
                  <p className="text-xs text-ink-3">Model phrasing is kept only when it passes the fact check. Other lines use the stored wording.</p>
                  <ul>{explained.lines.map((fact) => <FactLine key={fact.id} fact={fact} timeZone={explained.timeZone} />)}</ul>
                </section>
              )}
            </div>
          )}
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

      {!full && (
        <Link href="/story" className="mt-2 inline-flex min-h-[44px] items-center gap-1 text-xs font-semibold text-accent underline underline-offset-2">
          Open the full story <ArrowUpRight size={12} aria-hidden />
        </Link>
      )}
    </section>
  );
}
