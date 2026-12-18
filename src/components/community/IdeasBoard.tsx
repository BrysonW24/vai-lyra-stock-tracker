'use client';

import { LocalDay } from '@/components/LocalTime';
import { useEffect, useId, useMemo, useState } from 'react';
import { Lightbulb, Loader2 } from 'lucide-react';
import { Action, Notice, Tag } from '@/components/ScreenKit';
import { compactFieldClass, TextField } from '@/components/ScreenKitForms';
import { CommunityCard, StatusPicker, StatusTag, VoteButton } from '@/components/community/CommunityKit';
import { communityApiBase, communityParticipantKey, communityStoredKey, forgetCommunityKey } from '@/lib/community';

/**
 * The community Ideas board - purely what people want built INSIDE Lyra. External build
 * signals (news, funding rounds, world events) never appear here: those are the AI scout's
 * business and live on the Scout tab. One global board for every surface: deployments
 * without their own Supabase (Lyra Solo) read and write the canonical prod board
 * cross-origin, and nobody needs an account to post or vote - a per-device key keeps
 * votes honest.
 */

interface Idea {
  id: string;
  title: string;
  description: string;
  status: string;
  voteCount: number;
  createdAt: string;
  voted: boolean;
}

interface IdeasResponse {
  ok: boolean;
  ideas?: Idea[];
  signedIn?: boolean;
  maintainer?: boolean;
  demo?: boolean;
  pendingMigration?: boolean;
  error?: string;
}

export function IdeasBoard() {
  const descriptionId = useId();
  const [ideas, setIdeas] = useState<Idea[]>([]);
  const [signedIn, setSignedIn] = useState(false);
  const [maintainer, setMaintainer] = useState(false);
  // Unconfigured deployments serve bundled demo ideas - badge them like ScoutFeed does,
  // instead of declaring the flag in the response type and never reading it.
  const [demo, setDemo] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [showForm, setShowForm] = useState(false);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [formNote, setFormNote] = useState<string | null>(null);
  const [voteNote, setVoteNote] = useState<string | null>(null);

  async function load() {
    setLoading(true);
    try {
      const base = communityApiBase();
      // Peek only - a visitor who never votes should never cost a key issuance.
      const vk = communityStoredKey();
      const res = await fetch(`${base}/api/community/ideas${vk ? `?vk=${encodeURIComponent(vk)}` : ''}`, { cache: 'no-store' });
      const data = (await res.json()) as IdeasResponse;
      setIdeas(data.ideas ?? []);
      setSignedIn(Boolean(data.signedIn));
      setMaintainer(Boolean(data.maintainer));
      setDemo(Boolean(data.demo));
      if (!data.ok) setError(data.error ?? 'Could not load ideas.');
    } catch {
      setError('Could not reach the ideas board.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load();
  }, []);

  const sorted = useMemo(
    () => [...ideas].sort((a, b) => b.voteCount - a.voteCount || +new Date(b.createdAt) - +new Date(a.createdAt)),
    [ideas],
  );

  async function toggleVote(idea: Idea) {
    // Optimistic flip; revert on failure.
    const nextVoted = !idea.voted;
    setIdeas((prev) =>
      prev.map((i) => (i.id === idea.id ? { ...i, voted: nextVoted, voteCount: i.voteCount + (nextVoted ? 1 : -1) } : i)),
    );
    try {
      const vk = await communityParticipantKey();
      if (!vk) {
        setIdeas((prev) => prev.map((i) => (i.id === idea.id ? idea : i)));
        setVoteNote('Could not reach the board - check your connection and try again.');
        setTimeout(() => setVoteNote(null), 2600);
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
        setIdeas((prev) => prev.map((i) => (i.id === idea.id ? idea : i))); // revert
        setVoteNote(data.error ?? 'Could not save your vote.');
        setTimeout(() => setVoteNote(null), 2600);
        return;
      }
      // Reconcile with the server's authoritative tally.
      setIdeas((prev) => prev.map((i) => (i.id === idea.id ? { ...i, voted: Boolean(data.voted), voteCount: Number(data.voteCount ?? i.voteCount) } : i)));
    } catch {
      setIdeas((prev) => prev.map((i) => (i.id === idea.id ? idea : i)));
      setVoteNote('Could not reach the server.');
      setTimeout(() => setVoteNote(null), 2600);
    }
  }

  async function setStatus(idea: Idea, status: string) {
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
        setVoteNote(data.error ?? 'Could not update status.');
        setTimeout(() => setVoteNote(null), 2600);
      }
    } catch {
      setIdeas((list) => list.map((i) => (i.id === idea.id ? { ...i, status: prev } : i)));
      setVoteNote('Could not reach the server.');
      setTimeout(() => setVoteNote(null), 2600);
    }
  }

  async function submitIdea() {
    setFormNote(null);
    const t = title.trim();
    if (t.length < 3) {
      setFormNote('Give your idea a short title (at least 3 characters).');
      return;
    }
    setSubmitting(true);
    try {
      const vk = await communityParticipantKey();
      if (!vk) {
        setFormNote('Could not reach the board - check your connection and try again.');
        return;
      }
      const res = await fetch(`${communityApiBase()}/api/community/ideas`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title: t, description: description.trim(), vk }),
      });
      const data = (await res.json()) as { ok?: boolean; idea?: Idea; error?: string; badKey?: boolean };
      if (!res.ok || !data.ok || !data.idea) {
        if (data.badKey) forgetCommunityKey();
        setFormNote(data.error ?? 'Could not post your idea.');
        return;
      }
      setIdeas((prev) => [data.idea!, ...prev]);
      setTitle('');
      setDescription('');
      setShowForm(false);
    } catch {
      setFormNote('Could not reach the server.');
    } finally {
      setSubmitting(false);
    }
  }

  // Nothing was read: say so, never "No ideas yet". With no ideas and a good read, the form is open.
  const readFailed = !loading && error !== null && sorted.length === 0;
  const empty = !loading && !readFailed && sorted.length === 0;
  const formOpen = showForm || empty;
  const sub = loading ? undefined : readFailed ? 'Could not be read' : sorted.length > 0 ? `${sorted.length} ${sorted.length === 1 ? 'idea' : 'ideas'} · most wanted first` : 'No ideas yet';

  return (
    <CommunityCard
      icon={Lightbulb}
      group="learn"
      title="Ideas"
      sub={sub}
      aside={demo ? <Tag kind="caution">Demo preview</Tag> : undefined}
    >
      {!empty && !readFailed && !loading && (
        <Action quiet onClick={() => { setShowForm((s) => !s); setFormNote(null); }}>
          {showForm ? 'Close' : 'Add an idea'}
        </Action>
      )}

      {formOpen && !readFailed && (
        <div className="space-y-2 py-2">
          <TextField
            label="Title"
            hideLabel
            compact
            value={title}
            onChange={setTitle}
            placeholder="A short title for your idea"
            input={{ maxLength: 120 }}
          />
          <label htmlFor={descriptionId} className="sr-only">Description (optional)</label>
          <textarea
            id={descriptionId}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            maxLength={2000}
            rows={3}
            placeholder="What would it do, and why would it help? (optional)"
            className={`${compactFieldClass} !h-auto min-h-[88px] resize-y py-3 !font-normal`}
          />
          <Action onClick={submitIdea} disabled={submitting}>
            {submitting ? <Loader2 size={16} aria-hidden className="animate-spin" /> : null} Post idea
          </Action>
          {formNote && <Notice kind="caution" headline={formNote} />}
        </div>
      )}

      {voteNote && <Notice kind="caution" headline={voteNote} />}

      {loading ? (
        <p role="status" className="flex items-center gap-2 py-4 text-sub text-ink-3"><Loader2 size={16} aria-hidden className="animate-spin" /> Loading ideas...</p>
      ) : readFailed ? (
        <div className="pb-2"><Notice kind="trouble" headline={error ?? 'Could not load ideas.'} lines={['The ideas are not shown because they could not be read.']} /></div>
      ) : empty ? (
        <p className="py-2 text-sub text-ink-3">No ideas yet - be the first to add one.</p>
      ) : (
        <ul className="divide-y divide-line">
          {sorted.map((idea) => (
            <li key={idea.id} className="flex items-start gap-3 py-3">
              <div className="min-w-0 flex-1">
                <p className="text-xs text-ink-3"><LocalDay iso={idea.createdAt} /></p>
                <p className="mt-0.5 text-[15px] font-[650] leading-snug text-ink">{idea.title}</p>
                {idea.description && <p className="mt-0.5 text-sub leading-relaxed text-ink-2">{idea.description}</p>}
                <div className="mt-1.5"><StatusTag status={idea.status} /></div>
                {maintainer && <StatusPicker status={idea.status} onPick={(next) => setStatus(idea, next)} />}
              </div>
              <VoteButton voted={idea.voted} count={idea.voteCount} onClick={() => toggleVote(idea)} />
            </li>
          ))}
        </ul>
      )}
      {error && !readFailed && !loading && <p role="alert" className="border-t border-line py-2 text-xs text-negative-soft">{error}</p>}
      {!loading && !readFailed && (
        <p className="border-t border-line py-2 text-xs text-ink-3">{signedIn ? 'Posts to the public board.' : 'Posts to the public board - no account needed.'}</p>
      )}
    </CommunityCard>
  );
}
