'use client';

import { LocalDay } from '@/components/LocalTime';
import { useEffect, useMemo, useState } from 'react';
import { ChevronDown, ChevronUp, ExternalLink, Loader2, Sparkles } from 'lucide-react';
import { Action, ICON, kitLabelClass, Notice, Tag } from '@/components/ScreenKit';
import { CommunityCard, LINK_BUTTON, PlainTag, StatusPicker, StatusTag, VoteButton } from '@/components/community/CommunityKit';
import { loadAi } from '@/lib/account';
import { communityApiBase, communityParticipantKey, communityStoredKey, forgetCommunityKey } from '@/lib/community';

/**
 * The AI scout's proposal cards - external build signals promoted from recurring unmapped
 * news drumbeats. These used to share the Ideas board; they live HERE now because they are
 * perception, not community wishes: the Ideas tab is purely what people want built inside
 * Lyra, this list is what the world is signalling Lyra could become. Same community_ideas
 * table underneath (origin='scout'), same voting, same maintainer promotion flow
 * (accept -> planned -> /draft-vertical).
 */

interface IdeaEvidence {
  itemId?: string;
  title: string;
  url: string | null;
  sourceId?: string;
  /** Human source name, enriched at filing time (falls back to sourceId for old cards). */
  sourceName?: string;
  publishedAt?: string | null;
}

interface ScoutIdea {
  id: string;
  title: string;
  description: string;
  status: string;
  voteCount: number;
  createdAt: string;
  voted: boolean;
  origin: string;
  kind: string;
  evidence: IdeaEvidence[];
  confidence: number | null;
}

interface IdeasResponse {
  ok: boolean;
  ideas?: ScoutIdea[];
  maintainer?: boolean;
  /** True when the serving deployment answered with the bundled demo scout proposal. */
  demo?: boolean;
  error?: string;
}

/** Non-default idea kinds get a chip so scout cards say what they propose. */
const KIND_LABEL: Record<string, string> = {
  vertical: 'New vertical',
  'content-gap': 'Content gap',
  frontend: 'Frontend',
  backend: 'Backend',
};

export function ScoutProposals() {
  const [ideas, setIdeas] = useState<ScoutIdea[]>([]);
  const [maintainer, setMaintainer] = useState(false);
  // Badge demo payloads like IdeasBoard/ScoutFeed do - the flag used to be dropped, so a
  // fabricated demo proposal could render as a real filed one (2026-08-14 audit).
  const [demo, setDemo] = useState(false);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [note, setNote] = useState<string[] | null>(null);
  const [expandedEvidence, setExpandedEvidence] = useState<Set<string>>(new Set());
  // AI reads per scout card: undefined = not asked, 'loading', or the grounded text.
  // The AI read is offered on every card with evidence: the route answers from the reader's own key or
  // the free pool of open models, whichever provider they picked, and a tap it cannot answer keeps
  // the card's deterministic text with a note saying so.
  const [briefs, setBriefs] = useState<Record<string, 'loading' | string>>({});

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        // Peek only - a visitor who never votes should never cost a key issuance.
        const vk = communityStoredKey();
        const res = await fetch(`${communityApiBase()}/api/community/ideas?origin=scout${vk ? `&vk=${encodeURIComponent(vk)}` : ''}`, { cache: 'no-store' });
        const data = (await res.json()) as IdeasResponse;
        if (cancelled) return;
        setIdeas(data.ideas ?? []);
        setMaintainer(Boolean(data.maintainer));
        setDemo(Boolean(data.demo));
        setFailed(!data.ok);
      } catch {
        // The feed still renders; this card says it could not read the proposals.
        if (!cancelled) setFailed(true);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const sorted = useMemo(
    () => [...ideas].sort((a, b) => b.voteCount - a.voteCount || +new Date(b.createdAt) - +new Date(a.createdAt)),
    [ideas],
  );

  function flashNote(...lines: string[]) {
    setNote(lines);
    setTimeout(() => setNote(null), 2600);
  }

  async function loadBrief(idea: ScoutIdea) {
    if (briefs[idea.id] !== undefined) return;
    setBriefs((prev) => ({ ...prev, [idea.id]: 'loading' }));
    try {
      // The brief grounds on the card's server-side evidence row, so it must ask the origin
      // that HAS the row - on Lyra Solo that is the canonical board, not this deployment.
      const res = await fetch(`${communityApiBase()}/api/community/ideas/brief`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ideaId: idea.id, ai: loadAi() }),
      });
      const data = (await res.json()) as { ok?: boolean; text?: string };
      setBriefs((prev) => {
        const next = { ...prev };
        if (data.ok && data.text) next[idea.id] = data.text;
        else delete next[idea.id]; // fall back to the template description silently
        return next;
      });
      if (!data.ok || !data.text) {
        flashNote('AI read unavailable right now.', 'The card keeps its own text.');
      }
    } catch {
      setBriefs((prev) => {
        const next = { ...prev };
        delete next[idea.id];
        return next;
      });
    }
  }

  async function toggleVote(idea: ScoutIdea) {
    const nextVoted = !idea.voted;
    setIdeas((prev) =>
      prev.map((i) => (i.id === idea.id ? { ...i, voted: nextVoted, voteCount: i.voteCount + (nextVoted ? 1 : -1) } : i)),
    );
    try {
      const vk = await communityParticipantKey();
      if (!vk) {
        setIdeas((prev) => prev.map((i) => (i.id === idea.id ? idea : i)));
        flashNote('Could not reach the board - check your connection and try again.');
        return;
      }
      const res = await fetch(`${communityApiBase()}/api/community/vote`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ideaId: idea.id, vk }),
      });
      const data = (await res.json()) as { ok?: boolean; voted?: boolean; voteCount?: number; error?: string; badKey?: boolean };
      if (!res.ok || !data.ok) {
        if (data.badKey) forgetCommunityKey(); // stale key (e.g. secret rotation) - next tap re-issues
        setIdeas((prev) => prev.map((i) => (i.id === idea.id ? idea : i)));
        flashNote(data.error ?? 'Could not save your vote.');
        return;
      }
      setIdeas((prev) => prev.map((i) => (i.id === idea.id ? { ...i, voted: Boolean(data.voted), voteCount: Number(data.voteCount ?? i.voteCount) } : i)));
    } catch {
      setIdeas((prev) => prev.map((i) => (i.id === idea.id ? idea : i)));
      flashNote('Could not reach the server.');
    }
  }

  async function setStatus(idea: ScoutIdea, status: string) {
    const prev = idea.status;
    setIdeas((list) => list.map((i) => (i.id === idea.id ? { ...i, status } : i)));
    try {
      const res = await fetch('/api/community/ideas/status', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ideaId: idea.id, status }),
      });
      const data = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok || !data.ok) {
        setIdeas((list) => list.map((i) => (i.id === idea.id ? { ...i, status: prev } : i)));
        flashNote(data.error ?? 'Could not update status.');
      }
    } catch {
      setIdeas((list) => list.map((i) => (i.id === idea.id ? { ...i, status: prev } : i)));
      flashNote('Could not reach the server.');
    }
  }

  const demoTag = demo ? <Tag kind="caution">Demo preview</Tag> : undefined;
  const sub = loading ? undefined : failed && sorted.length === 0 ? 'Could not be read' : sorted.length > 0 ? `${sorted.length} to review` : 'None right now';

  return (
    <CommunityCard icon={Sparkles} group="research" title="Scout proposals" sub={sub} aside={demoTag}>
      {note && <Notice kind="caution" headline={note[0]} lines={note.slice(1)} />}

      {loading ? (
        <p role="status" className="flex items-center gap-2 py-4 text-sub text-ink-3"><Loader2 size={16} aria-hidden className="animate-spin" /> Loading proposals...</p>
      ) : failed && sorted.length === 0 ? (
        <div className="pb-2"><Notice kind="trouble" headline="Could not read the scout proposals." lines={['None are shown because they could not be read.']} /></div>
      ) : sorted.length === 0 ? (
        <p className="py-2 text-sub text-ink-3">No proposals right now.</p>
      ) : (
        <ul className="divide-y divide-line">
          {sorted.map((idea) => (
            <li key={idea.id} className="flex items-start gap-3 py-3">
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-x-1.5 gap-y-1">
                  <Tag kind="info">{`Scout${typeof idea.confidence === 'number' ? ` ${idea.confidence}` : ''}`}</Tag>
                  {KIND_LABEL[idea.kind] && <PlainTag>{KIND_LABEL[idea.kind]}</PlainTag>}
                  <StatusTag status={idea.status} />
                  <span className="text-xs text-ink-3"><LocalDay iso={idea.createdAt} /></span>
                </div>
                <p className="mt-1.5 text-[15px] font-[650] leading-snug text-ink">{idea.title}</p>
                {idea.description && <p className="mt-0.5 text-sub leading-relaxed text-ink-2">{idea.description}</p>}
                {idea.kind === 'vertical' && idea.status === 'planned' && (
                  <div className="mt-1 text-xs leading-snug text-blue-info">
                    <p>Planned.</p>
                    <p>It will be drafted for review.</p>
                  </div>
                )}
                {idea.kind === 'vertical' && idea.status === 'in_progress' && (
                  <p className="mt-1 text-xs leading-snug text-blue-info">Being drafted for review.</p>
                )}
                {idea.evidence.length > 0 && (
                  <ul className="mt-1.5">
                    {(expandedEvidence.has(idea.id) ? idea.evidence : idea.evidence.slice(0, 4)).map((ev, i) => (
                      <li key={`${idea.id}-ev-${i}`} className="flex items-start gap-1.5 py-0.5 text-sub leading-snug text-ink-2">
                        <ExternalLink size={ICON.small} strokeWidth={ICON.stroke} aria-hidden className="mt-0.5 shrink-0 text-ink-3" />
                        <span className="min-w-0">
                          {ev.url ? (
                            <a href={ev.url} target="_blank" rel="noopener noreferrer" className="underline decoration-line underline-offset-2 hover:text-blue-info">
                              {ev.title}
                            </a>
                          ) : (
                            <span>{ev.title}</span>
                          )}
                          {(ev.sourceName || ev.sourceId || ev.publishedAt) && (
                            <span className="text-ink-3">
                              {' '}- {ev.sourceName || ev.sourceId}
                              {ev.publishedAt && <> · <LocalDay iso={ev.publishedAt} /></>}
                            </span>
                          )}
                        </span>
                      </li>
                    ))}
                    {idea.evidence.length > 4 && (
                      <li>
                        <button
                          type="button"
                          onClick={() =>
                            setExpandedEvidence((prev) => {
                              const next = new Set(prev);
                              if (next.has(idea.id)) next.delete(idea.id);
                              else next.add(idea.id);
                              return next;
                            })
                          }
                          className={`${LINK_BUTTON} gap-1`}
                        >
                          {expandedEvidence.has(idea.id) ? <ChevronUp size={ICON.small} aria-hidden /> : <ChevronDown size={ICON.small} aria-hidden />}
                          {expandedEvidence.has(idea.id) ? 'Show fewer evidence links' : `+ ${idea.evidence.length - 4} more evidence links`}
                        </button>
                      </li>
                    )}
                  </ul>
                )}
                {idea.evidence.length > 0 && briefs[idea.id] === undefined && (
                  <div className="mt-1"><Action quiet onClick={() => loadBrief(idea)}><Sparkles size={ICON.small} aria-hidden /> AI read of this signal</Action></div>
                )}
                {briefs[idea.id] === 'loading' && (
                  <p role="status" className="mt-1.5 flex items-center gap-1.5 text-sub text-ink-3"><Loader2 size={16} aria-hidden className="animate-spin" /> Reading the evidence...</p>
                )}
                {typeof briefs[idea.id] === 'string' && briefs[idea.id] !== 'loading' && (
                  <div className="mt-2 rounded-r-card border-l-[3px] border-blue-focus/40 bg-blue-tint py-2 pl-3 pr-2">
                    <p className={`${kitLabelClass} normal-case tracking-normal text-blue-info`}>Lyra&apos;s read, grounded in the evidence</p>
                    <p className="mt-0.5 text-sub leading-relaxed text-ink">{briefs[idea.id]}</p>
                  </div>
                )}
                {maintainer && <StatusPicker status={idea.status} onPick={(next) => setStatus(idea, next)} />}
              </div>
              <VoteButton voted={idea.voted} count={idea.voteCount} onClick={() => toggleVote(idea)} />
            </li>
          ))}
        </ul>
      )}
      {!loading && (
        <div className="border-t border-line py-2 text-xs text-ink-3">
          <p>Signals strong enough to file.</p>
          <p>Nothing changes unless a person accepts one.</p>
        </div>
      )}
    </CommunityCard>
  );
}
